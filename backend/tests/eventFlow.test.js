import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import helpers from './helpers';

const { startApp, stopApp, createUser, loginAs, request } = helpers;

let app;
let admin;
let tab;
let grievance;
let tabulator;

beforeAll(async () => {
  app = await startApp();
  tabulator = await createUser('al', 'tabulator');
  admin = await loginAs(app, await createUser('mark', 'admin'));
  tab = await loginAs(app, tabulator);
  grievance = await loginAs(app, await createUser('kibra', 'grievance'));
}, 120000);

afterAll(stopApp);

const names = (rows) => rows.map((row) => row.contestantName);
const publicBoard = (eventId) => request(app).get(`/api/public/leaderboard?eventId=${eventId}`);

// One event from setup to deletion. The steps run in order and build on each other.
describe('criteria event, from setup to the tabulated result', () => {
  const CATEGORY = 'Special Events Category';
  const ids = {};
  let eventId;

  const record = (name, judge, talent, poise) =>
    tab.post('/api/scores/record').send({
      eventId,
      contestantId: ids[name],
      physicalJudgeName: judge,
      scores: [
        { criteriaName: 'Talent', value: talent },
        { criteriaName: 'Poise', value: poise }
      ]
    });

  it('creates an event, reads it back and updates it', async () => {
    const created = await admin.post('/api/events').send({
      name: 'Ms. Intrams',
      category: CATEGORY,
      requiredTalliers: 2,
      criteria: [
        { label: 'Talent', weight: 60, maxScore: 10 },
        { label: 'Poise', weight: 40, maxScore: 10 }
      ]
    });
    expect(created.status).toBe(201);
    eventId = created.body._id;

    const updated = await admin.put(`/api/events/${eventId}`).send({ name: 'Mr. and Ms. Intrams' });
    expect(updated.status).toBe(200);
    const read = await admin.get(`/api/events/${eventId}`);
    expect(read.body).toMatchObject({ name: 'Mr. and Ms. Intrams', eventStatus: 'scheduled', status: 'locked' });
    expect(read.body.criteria.map((item) => item.label)).toEqual(['Talent', 'Poise']);
  });

  it('shows the event to its tabulator only once assigned', async () => {
    expect((await tab.get('/api/events')).body).toEqual([]);
    expect((await tab.get(`/api/events/${eventId}`)).status).toBe(403);

    const res = await admin
      .put(`/api/assignments/events/${eventId}/tabulator`)
      .send({ tabulatorId: String(tabulator._id) });
    expect(res.status).toBe(200);
    expect((await tab.get('/api/events')).body.map((event) => event._id)).toEqual([eventId]);
  });

  it('adds contestants in bulk, renames one and refuses a taken number', async () => {
    const bulk = await admin.post('/api/contestants/bulk').send({
      eventId,
      contestants: ['Ana', 'Bea', 'Sy'].map((name, index) => ({ name, contestantNumber: index + 1 }))
    });
    expect(bulk.body.createdCount).toBe(3);

    const sy = bulk.body.contestants.find((item) => item.name === 'Sy');
    expect((await admin.patch(`/api/contestants/${sy._id}`).send({ name: 'Cy' })).status).toBe(200);
    expect((await admin.patch(`/api/contestants/${sy._id}`).send({ contestantNumber: 1 })).status).toBe(409);

    const list = await tab.get(`/api/contestants?eventId=${eventId}`);
    expect(list.body.map((item) => [item.contestantNumber, item.name])).toEqual([
      [1, 'Ana'],
      [2, 'Bea'],
      [3, 'Cy']
    ]);
    list.body.forEach((item) => (ids[item.name] = item._id));
  });

  it("won't end until every judge has scored", async () => {
    await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'live' });
    for (const [name, value] of [
      ['Ana', 9],
      ['Bea', 8],
      ['Cy', 7]
    ]) {
      expect((await record(name, 'Judge 1', value, value)).status).toBe(201);
    }

    const early = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(early.status).toBe(400);
    expect((await tab.get(`/api/events/${eventId}/unlock-status`)).body).toMatchObject({
      currentTallies: 1,
      unlocked: false
    });
  });

  it('takes one sheet per judge and contestant', async () => {
    for (const [name, value] of [
      ['Ana', 8],
      ['Bea', 8],
      ['Cy', 7]
    ]) {
      expect((await record(name, 'Judge 2', value, value)).status).toBe(201);
    }
    expect((await record('Ana', 'Judge 2', 10, 10)).status).toBe(409);
    expect((await tab.get(`/api/events/${eventId}/unlock-status`)).body.unlocked).toBe(true);
  });

  it('moves a contestant down when a deduction is filed', async () => {
    const before = await tab.get(`/api/scores/event/${eventId}`);
    expect(names(before.body.rankings)).toEqual(['Ana', 'Bea', 'Cy']);

    const res = await grievance
      .patch(`/api/contestants/${ids.Ana}/deduct`)
      .send({ deductionPoints: 10, reason: 'Late entrance' });
    expect(res.status).toBe(200);

    const after = await tab.get(`/api/scores/event/${eventId}`);
    expect(after.body.rankings.map((row) => [row.contestantName, row.liveRank, row.averageScore])).toEqual([
      ['Bea', 1, 80],
      ['Ana', 2, 75],
      ['Cy', 3, 70]
    ]);
  });

  it('freezes the result and refuses new scores and deductions once ended', async () => {
    const res = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(res.status).toBe(200);
    expect(res.body.event.finalResults[1]).toMatchObject({
      contestantName: 'Ana',
      rank: 2,
      averageScore: 85,
      totalDeductions: 10,
      finalScore: 75
    });

    expect((await record('Ana', 'Judge 3', 10, 10)).status).toBe(403);
    const deduct = await grievance
      .patch(`/api/contestants/${ids.Bea}/deduct`)
      .send({ deductionPoints: 50, reason: 'Too late' });
    expect(deduct.status).toBe(403);

    const board = await publicBoard(eventId);
    expect(board.body.event.displayStatus).toBe('Ended');
    expect(names(board.body.winners)).toEqual(['Bea', 'Ana', 'Cy']);
  });

  it('carries the placement points into the category and overall standings', async () => {
    const points = (rows, key) => rows.map((row) => [row.contestantName, row.rank, row[key]]);
    const expected = [
      ['Bea', 1, 10],
      ['Ana', 2, 7],
      ['Cy', 3, 5]
    ];
    const category = await tab.get(`/api/rankings/category/${encodeURIComponent(CATEGORY)}`);
    expect(points(category.body.rankings, 'categoryTotalPoints')).toEqual(expected);
    const overall = await request(app).get('/api/public/overall-leaderboard');
    expect(points(overall.body.rankings, 'weightedTotal')).toEqual(expected);
  });

  it('hides the event and the standings from the public when an admin says so', async () => {
    await admin.patch(`/api/admin/community-access/events/${eventId}`).send({ communityVisible: false });
    await admin
      .patch('/api/admin/community-access')
      .send({ categoryRankingsEnabled: false, overallRankingsEnabled: false });

    expect((await publicBoard(eventId)).body.noActiveEvent).toBe(true);
    expect((await request(app).get('/api/public/overall-leaderboard')).status).toBe(403);
    const category = await request(app).get(`/api/public/rankings/category/${encodeURIComponent(CATEGORY)}`);
    expect(category.status).toBe(403);
  });

  it('deletes the event and drops it from the standings', async () => {
    expect((await admin.delete(`/api/events/${eventId}`)).status).toBe(200);
    expect((await admin.get(`/api/events/${eventId}`)).status).toBe(404);
    expect((await admin.get('/api/events')).body).toEqual([]);
    expect((await admin.get('/api/rankings/overall')).body.rankings).toEqual([]);
  });
});

describe('sports event, from pregame to the final placing', () => {
  const ids = {};
  let eventId;

  const play = (stage, matchNumber, winner, loser) =>
    tab.post('/api/scores/record').send({
      eventId,
      physicalJudgeName: 'Referee',
      sportsStage: stage,
      sportsMatchNumber: matchNumber,
      contestantScores: [
        { contestantId: ids[winner], scores: [{ criteriaName: 'Set 1', value: 25 }] },
        { contestantId: ids[loser], scores: [{ criteriaName: 'Set 1', value: 15 }] }
      ]
    });

  beforeAll(async () => {
    const created = await admin.post('/api/events').send({
      name: 'Volleyball',
      category: 'Sports Events Category',
      scoringMode: 'sets',
      setCount: 1,
      tabulatorId: String(tabulator._id)
    });
    eventId = created.body._id;
    for (const [index, name] of ['Reds', 'Blues', 'Greens', 'Golds'].entries()) {
      const res = await admin.post('/api/contestants').send({ name, eventId, contestantNumber: index + 1 });
      ids[name] = res.body._id;
    }
    await play('pregame', 1, 'Reds', 'Golds');
    await play('pregame', 2, 'Blues', 'Greens');
  });

  it('refuses a playoff result before the pairings exist', async () => {
    const res = await play('top4', 1, 'Reds', 'Blues');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Generate top-4 pairings first/);
  });

  it('pairs the top four once and keeps those pairings', async () => {
    // 0.99 makes the shuffle keep the seeding: Reds v Blues, Greens v Golds.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const first = await tab.post(`/api/scores/sports/${eventId}/top4-pairings`);
    random.mockRestore();
    expect(first.status).toBe(201);

    const pairs = (res) => res.body.sports.bracket.top4Matches.map((match) => [match.teamAName, match.teamBName]);
    expect(pairs(first)).toEqual([
      ['Reds', 'Blues'],
      ['Greens', 'Golds']
    ]);
    const again = await tab.post(`/api/scores/sports/${eventId}/top4-pairings`);
    expect(again.status).toBe(200);
    expect(pairs(again)).toEqual(pairs(first));
  });

  it('refuses teams that are not in that match', async () => {
    expect((await play('top4', 1, 'Reds', 'Golds')).status).toBe(400);
  });

  it('closes pregame once the pairings exist', async () => {
    const res = await play('pregame', 3, 'Reds', 'Blues');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Pregame is closed/);
  });

  it('moves a corrected semifinal winner into the final', async () => {
    await play('top4', 1, 'Reds', 'Blues');
    await play('top4', 2, 'Greens', 'Golds');
    expect((await play('top4', 1, 'Blues', 'Reds')).status).toBe(201);

    const { bracket } = (await tab.get(`/api/scores/event/${eventId}`)).body.sports;
    const teams = ([match]) => [match.teamAName, match.teamBName];
    expect(teams(bracket.top1Matches)).toEqual(['Blues', 'Greens']);
    expect(teams(bracket.top3Matches)).toEqual(['Reds', 'Golds']);
  });

  it("keeps a semifinal's winner once a match after it is played", async () => {
    expect((await play('top3', 1, 'Golds', 'Reds')).status).toBe(201);
    const res = await play('top4', 1, 'Reds', 'Blues');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Can't change who won this semifinal/);
    // The score can still be corrected while the winner stays the same.
    expect((await play('top4', 1, 'Blues', 'Reds')).status).toBe(201);
  });

  it('places the teams by the final and the third-place match', async () => {
    for (const match of [
      ['top3', 1, 'Golds', 'Reds'],
      ['top1', 1, 'Greens', 'Blues']
    ]) {
      expect((await play(...match)).status).toBe(201);
    }

    const res = await admin.patch(`/api/events/${eventId}/status`).send({ eventStatus: 'finalized' });
    expect(res.status).toBe(200);
    expect(res.body.event.finalResults.map((row) => [row.rank, row.contestantName])).toEqual([
      [1, 'Greens'],
      [2, 'Blues'],
      [3, 'Golds'],
      [4, 'Reds']
    ]);
    expect((await play('top1', 1, 'Blues', 'Greens')).status).toBe(403);
  });
});
