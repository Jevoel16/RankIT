import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import helpers from './helpers';
import scoring from '../utils/scoring';

const { startApp, stopApp, createUser, loginAs, request } = helpers;
const { weightedTotal } = scoring;

let app;
let admin;
let tab;
let tabulator;

beforeAll(async () => {
  app = await startApp();
  tabulator = await createUser('al', 'tabulator');
  admin = await loginAs(app, await createUser('mark', 'admin'));
  tab = await loginAs(app, tabulator);
}, 120000);

afterAll(stopApp);

const createEvent = async (fields) => {
  const res = await admin.post('/api/events').send({
    category: 'Special Events Category',
    scoringMode: 'criteria',
    requiredTalliers: 1,
    tabulatorId: String(tabulator._id),
    ...fields
  });
  expect(res.status).toBe(201);
  return res.body._id;
};

const addContestant = async (eventId, name, contestantNumber) => {
  const res = await admin.post('/api/contestants').send({ name, eventId, contestantNumber });
  expect(res.status).toBe(201);
  return res.body._id;
};

const TWO_CRITERIA = [
  { label: 'Talent', weight: 70, maxScore: 10 },
  { label: 'Poise', weight: 30, maxScore: 50 }
];

describe('weightedTotal', () => {
  it('scales each criterion by its max score and weight', () => {
    const scores = [
      { criteriaName: 'Talent', value: 10 },
      { criteriaName: 'Poise', value: 25 }
    ];
    expect(weightedTotal(TWO_CRITERIA, scores)).toBe(85);
  });

  it('counts a missing criterion as zero', () => {
    expect(weightedTotal(TWO_CRITERIA, [{ criteriaName: 'Poise', value: 50 }])).toBe(30);
  });
});

describe('score sheet totals', () => {
  let eventId;
  let contestantId;

  it('saves the weighted total, not the raw sum', async () => {
    eventId = await createEvent({ name: 'Weighted Pageant', criteria: TWO_CRITERIA });
    contestantId = await addContestant(eventId, 'Ana', 1);
    const res = await tab.post('/api/scores/record').send({
      eventId,
      contestantId,
      physicalJudgeName: 'Judge 1',
      scores: [
        { criteriaName: 'Talent', value: 10 },
        { criteriaName: 'Poise', value: 25 }
      ]
    });
    expect(res.status).toBe(201);
    expect(res.body.record.totalScore).toBe(85);
  });

  it.each([
    ['above the max', 11],
    ['negative', -1],
    ['not a number', 'abc']
  ])('rejects a score %s', async (_case, value) => {
    const res = await tab.post('/api/scores/record').send({
      eventId,
      contestantId,
      physicalJudgeName: 'Judge 2',
      scores: [
        { criteriaName: 'Talent', value },
        { criteriaName: 'Poise', value: 25 }
      ]
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Talent must be a number from 0 to 10.');
  });

  it('recomputes saved totals when the criteria change', async () => {
    const res = await admin.put(`/api/events/${eventId}`).send({
      criteria: [
        { label: 'Talent', weight: 50, maxScore: 10 },
        { label: 'Poise', weight: 50, maxScore: 50 }
      ]
    });
    expect(res.status).toBe(200);
    const scores = await tab.get(`/api/scores/event/${eventId}`);
    expect(scores.body.records[0].totalScore).toBe(75);
  });
});

describe('one ranking rule everywhere', () => {
  let eventId;
  const ids = {};
  const ranksByName = (rows, rankKey) => Object.fromEntries(rows.map((row) => [row.contestantName, row[rankKey]]));
  const EXPECTED = { Bea: 1, Ana: 2, Cy: 2 };

  beforeAll(async () => {
    eventId = await createEvent({ name: 'Ranked Pageant', criteria: TWO_CRITERIA, requiredTalliers: 2 });
    ids.Ana = await addContestant(eventId, 'Ana', 1);
    ids.Bea = await addContestant(eventId, 'Bea', 2);
    ids.Cy = await addContestant(eventId, 'Cy', 3);

    const sheet = (name, judge, talent, poise) =>
      tab.post('/api/scores/record').send({
        eventId,
        contestantId: ids[name],
        physicalJudgeName: judge,
        scores: [
          { criteriaName: 'Talent', value: talent },
          { criteriaName: 'Poise', value: poise }
        ]
      });

    // Ana and Cy average 80 over two judges; Bea has one sheet of 90.
    // By sum Ana and Cy would lead with 160, by average Bea leads.
    for (const res of [
      await sheet('Ana', 'Judge 1', 8, 40),
      await sheet('Ana', 'Judge 2', 8, 40),
      await sheet('Cy', 'Judge 1', 8, 40),
      await sheet('Cy', 'Judge 2', 8, 40),
      await sheet('Bea', 'Judge 1', 9, 45)
    ]) {
      expect(res.status).toBe(201);
    }
  });

  it('ranks the live board by average with shared ranks for ties', async () => {
    const res = await tab.get(`/api/scores/event/${eventId}`);
    expect(ranksByName(res.body.rankings, 'liveRank')).toEqual(EXPECTED);
  });

  it('ranks the public board the same way', async () => {
    const res = await request(app).get(`/api/public/leaderboard?eventId=${eventId}`);
    expect(ranksByName(res.body.leaderboard, 'liveRank')).toEqual(EXPECTED);
  });

  it('ranks the master report the same way and gives tied places the same points', async () => {
    const res = await tab.get(`/api/scores/master/${eventId}`);
    expect(ranksByName(res.body.rows, 'rank')).toEqual(EXPECTED);
    expect(ranksByName(res.body.rows, 'eventScore')).toEqual({ Bea: 10, Ana: 7, Cy: 7 });
    expect(res.body.rows.find((row) => row.contestantName === 'Ana')).toMatchObject({
      totalScore: 80,
      criterionScores: { Talent: 8, Poise: 40 }
    });
  });

  it('freezes the same ranks when the event ends', async () => {
    const res = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(res.status).toBe(200);
    expect(ranksByName(res.body.event.finalResults, 'rank')).toEqual(EXPECTED);
  });
});

describe('ending a sports event', () => {
  const sets = (values) => values.map((value, index) => ({ criteriaName: `Set ${index + 1}`, value }));

  const createSportsEvent = async (name, teams) => {
    const eventId = await createEvent({
      name,
      category: 'Sports Events Category',
      scoringMode: 'sets',
      setCount: 3
    });
    const teamIds = [];
    for (const [index, team] of teams.entries()) teamIds.push(await addContestant(eventId, team, index + 1));
    return { eventId, teamIds };
  };

  const recordPregame = (eventId, teamA, teamB) =>
    tab.post('/api/scores/record').send({
      eventId,
      physicalJudgeName: 'Referee',
      sportsStage: 'pregame',
      contestantScores: [
        { contestantId: teamA, scores: sets([25, 25, 0]) },
        { contestantId: teamB, scores: sets([20, 18, 0]) }
      ]
    });

  it('refuses to end before any match result is in', async () => {
    const { eventId } = await createSportsEvent('Volleyball', ['Reds', 'Blues']);
    const res = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/no match results/);
  });

  it('ends once results are in and freezes the bracket standings', async () => {
    const { eventId, teamIds } = await createSportsEvent('Basketball', ['Reds', 'Blues']);
    expect((await recordPregame(eventId, teamIds[0], teamIds[1])).status).toBe(201);

    const res = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(res.status).toBe(200);
    expect(res.body.event.finalResults.map((row) => [row.contestantName, row.rank])).toEqual([
      ['Reds', 1],
      ['Blues', 2]
    ]);
  });

  it('refuses to end while a bracket match has no result', async () => {
    const { eventId, teamIds } = await createSportsEvent('Sepak Takraw', ['Reds', 'Blues', 'Greens', 'Golds']);
    await recordPregame(eventId, teamIds[0], teamIds[1]);
    await recordPregame(eventId, teamIds[2], teamIds[3]);
    expect((await tab.post(`/api/scores/sports/${eventId}/top4-pairings`)).status).toBe(201);

    const res = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/2 bracket matches have no result/);
  });
});
