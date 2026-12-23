import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import helpers from './helpers';

const { startApp, stopApp, createUser, loginAs, request } = helpers;

const CATEGORY = 'Special Events Category';
const SPORTS = 'Sports Events Category';

let app;
let admin;
let tab;
let pageantId;
let volleyballId;

beforeAll(async () => {
  app = await startApp();
  const tabulator = await createUser('al', 'tabulator');
  admin = await loginAs(app, await createUser('mark', 'admin'));
  tab = await loginAs(app, tabulator);
  const grievance = await loginAs(app, await createUser('kibra', 'grievance'));

  const addEvent = async (fields, names) => {
    const eventId = (await admin.post('/api/events').send({ tabulatorId: String(tabulator._id), ...fields })).body._id;
    const contestants = names.map((name, index) => ({ name, contestantNumber: index + 1 }));
    const added = await admin.post('/api/contestants/bulk').send({ eventId, contestants });
    return [eventId, added.body.contestants.map((item) => item._id)];
  };

  const [first, people] = await addEvent(
    { name: 'Pageant', category: CATEGORY, criteria: [{ label: 'Talent', weight: 100, maxScore: 10 }] },
    ['Ana', 'Bea']
  );
  pageantId = first;
  for (const [index, contestantId] of people.entries()) {
    await tab.post('/api/scores/record').send({
      eventId: pageantId,
      contestantId,
      physicalJudgeName: 'Judge Cruz',
      scores: [{ criteriaName: 'Talent', value: 9 - index }]
    });
  }
  await grievance.patch(`/api/contestants/${people[0]}/deduct`).send({ deductionPoints: 20, reason: 'Late entrance' });

  const [second, teams] = await addEvent({ name: 'Volleyball', category: SPORTS, scoringMode: 'sets', setCount: 1 }, [
    'Reds',
    'Blues'
  ]);
  volleyballId = second;
  await tab.post('/api/scores/record').send({
    eventId: volleyballId,
    physicalJudgeName: 'Referee Diaz',
    sportsStage: 'pregame',
    contestantScores: [
      { contestantId: teams[0], scores: [{ criteriaName: 'Set 1', value: 25 }] },
      { contestantId: teams[1], scores: [{ criteriaName: 'Set 1', value: 10 }] }
    ]
  });
}, 120000);

afterAll(stopApp);

// Every key at any depth of a response.
const keysOf = (value) => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
};
const PRIVATE_KEY = /score|deduct|grievance|judge|wins|losses|points(For|Against)|diff/i;

const expectNoScores = (res) => {
  expect(res.status).toBe(200);
  expect(keysOf(res.body).filter((key) => PRIVATE_KEY.test(key))).toEqual([]);
  expect(res.text).not.toMatch(/Late entrance|Judge Cruz|Referee Diaz/);
};
const get = (path) => request(app).get(path);
const leaderboard = (eventId) => get(`/api/public/leaderboard?eventId=${eventId}`);

describe('responses without a sign-in', () => {
  it('give ranks but no scores or deductions for a live event', async () => {
    const res = await leaderboard(pageantId);
    expectNoScores(res);
    // Bea leads because of Ana's deduction, which is not explained here.
    expect(res.body.leaderboard).toEqual([
      expect.objectContaining({ contestantName: 'Bea', contestantNumber: 2, liveRank: 1 }),
      expect.objectContaining({ contestantName: 'Ana', contestantNumber: 1, liveRank: 2 })
    ]);
  });

  it('give no match statistics for a sports event', async () => {
    const res = await leaderboard(volleyballId);
    expectNoScores(res);
    expect(res.body.leaderboard.map((row) => row.contestantName)).toEqual(['Reds', 'Blues']);
  });

  it.each([CATEGORY, SPORTS])('give only placement points in %s', async (category) => {
    const res = await get(`/api/public/rankings/category/${encodeURIComponent(category)}`);
    expectNoScores(res);
    expect(res.body.rankings.map((row) => row.categoryTotalPoints)).toEqual([10, 7]);
    expect(res.body.rankings[0].eventBreakdown[0]).toMatchObject({ eventRank: 1, weightedPoints: 10 });
  });

  it('give only placement points overall', async () => {
    const res = await get('/api/public/overall-leaderboard');
    expectNoScores(res);
    expect(res.body.rankings[0]).toMatchObject({ rank: 1, weightedTotal: 10 });
  });

  it('give no scores in the frozen results or winners of an ended event', async () => {
    expect((await admin.patch(`/api/events/${pageantId}/status`).send({ eventStatus: 'finalized' })).status).toBe(200);
    const res = await leaderboard(pageantId);
    expectNoScores(res);
    expect(res.body.winners.map((row) => row.contestantName)).toEqual(['Bea', 'Ana']);
    await admin.patch(`/api/events/${pageantId}/status`).send({ eventStatus: 'live' });
  });
});

describe('hidden events', () => {
  const setVisible = (eventId, communityVisible) =>
    admin.patch(`/api/admin/community-access/events/${eventId}`).send({ communityVisible });
  const namesIn = (res) => res.body.rankings.map((row) => row.contestantName).sort();

  it.each([
    ['criteria', () => pageantId, CATEGORY, ['Blues', 'Reds'], 'Pageant'],
    ['sports', () => volleyballId, SPORTS, ['Ana', 'Bea'], 'Volleyball']
  ])('leave the public standings, not the staff ones (%s)', async (_kind, id, category, left, eventName) => {
    const path = `category/${encodeURIComponent(category)}`;
    await setVisible(id(), false);

    const overall = await get('/api/public/overall-leaderboard');
    expect(namesIn(overall)).toEqual(left);
    expect(overall.text).not.toContain(eventName);
    expect((await get(`/api/public/rankings/${path}`)).body.rankings).toEqual([]);

    expect(namesIn(await tab.get('/api/rankings/overall'))).toEqual(['Ana', 'Bea', 'Blues', 'Reds']);
    expect((await tab.get(`/api/rankings/${path}`)).body.rankings).toHaveLength(2);

    await setVisible(id(), true);
    expect(namesIn(await get('/api/public/overall-leaderboard'))).toEqual(['Ana', 'Bea', 'Blues', 'Reds']);
  });
});

describe('signed-in staff', () => {
  it('still get scores and deductions', async () => {
    const live = await tab.get(`/api/scores/event/${pageantId}`);
    expect(live.body.rankings.find((row) => row.contestantName === 'Ana')).toMatchObject({
      rawAverageScore: 90,
      averageScore: 70,
      deductionPoints: 20
    });
    const report = await tab.get(`/api/scores/master/${pageantId}`);
    expect(report.body.rows.find((row) => row.contestantName === 'Ana').deductionNotes[0].reason).toBe('Late entrance');

    for (const path of [`category/${encodeURIComponent(CATEGORY)}`, 'overall']) {
      const res = await tab.get(`/api/rankings/${path}`);
      const ana = res.body.rankings.find((row) => row.contestantName === 'Ana');
      expect(ana.eventBreakdown[0]).toMatchObject({ averageScore: 90, deductionPoints: 20, finalEventScore: 70 });
    }
  });

  it('still get match scores', async () => {
    const res = await tab.get(`/api/scores/event/${volleyballId}`);
    expect(res.body.sports.bracket.pregameMatches[0]).toMatchObject({ teamAScore: 25, teamBScore: 10 });
  });
});
