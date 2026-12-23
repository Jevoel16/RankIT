import { afterAll, beforeAll, expect, it } from 'vitest';
import mongoose from 'mongoose';
import helpers from './helpers';

const { PASSWORD, startApp, stopApp, createUser, loginAs, request } = helpers;

// Collections restore in this order from the names used in the backup file.
const MODELS = {
  users: 'User',
  events: 'Event',
  contestants: 'Contestant',
  scores: 'ScoreSheet',
  sportsMatches: 'SportsMatch',
  communityAccess: 'CommunityAccess',
  audits: 'Audit'
};

// Short-lived counters that nobody would want back.
const NOT_BACKED_UP = ['LoginAttempt'];

let app;
let admin;
let backup;

// The app has no restore feature; this is the least a restore has to do with the file.
const restore = async (collections) => {
  for (const [key, name] of Object.entries(MODELS)) {
    const Model = mongoose.model(name);
    await Model.deleteMany({});
    // Files made before a collection was added to the backup don't have its key.
    await Model.insertMany(collections[key] || [], { timestamps: false });
  }
  // Password hashes are never in the file, so the admin needs a new one to sign in again.
  const bcrypt = require('bcryptjs');
  await mongoose
    .model('User')
    .updateOne({ username: 'mark' }, { $set: { password: await bcrypt.hash(PASSWORD, 4) } }, { timestamps: false });
};

// Skips __v, Mongoose's own edit counter, which starts again at 0 on insert.
const download = async () => {
  const { text } = await admin.get('/api/admin/backup');
  return JSON.parse(text, (key, value) => (key === '__v' ? undefined : value)).collections;
};
const leaderboard = async (eventId) =>
  (await request(app).get(`/api/public/leaderboard?eventId=${eventId}`)).body.leaderboard;

beforeAll(async () => {
  app = await startApp();
  const tabulator = await createUser('al', 'tabulator');
  admin = await loginAs(app, await createUser('mark', 'admin'));
  const tab = await loginAs(app, tabulator);
  const grievance = await loginAs(app, await createUser('kibra', 'grievance'));

  const addEvent = async (fields, teams) => {
    const event = await admin.post('/api/events').send({ tabulatorId: String(tabulator._id), ...fields });
    const eventId = event.body._id;
    const added = await admin.post('/api/contestants/bulk').send({
      eventId,
      contestants: teams.map((name, index) => ({ name, contestantNumber: index + 1 }))
    });
    return { eventId, ids: added.body.contestants.map((item) => item._id) };
  };

  const pageant = await addEvent(
    {
      name: 'Pageant',
      category: 'Special Events Category',
      criteria: [{ label: 'Talent', weight: 100, maxScore: 10 }]
    },
    ['Ana', 'Bea']
  );
  for (const [index, contestantId] of pageant.ids.entries()) {
    await tab.post('/api/scores/record').send({
      eventId: pageant.eventId,
      contestantId,
      physicalJudgeName: 'Judge 1',
      scores: [{ criteriaName: 'Talent', value: 9 - index }]
    });
  }
  await grievance.patch(`/api/contestants/${pageant.ids[0]}/deduct`).send({ deductionPoints: 20, reason: 'Late' });
  await admin.patch(`/api/events/${pageant.eventId}/status`).send({ eventStatus: 'finalized' });

  const volleyball = await addEvent(
    { name: 'Volleyball', category: 'Sports Events Category', scoringMode: 'sets', setCount: 1 },
    ['Reds', 'Blues']
  );
  await tab.post('/api/scores/record').send({
    eventId: volleyball.eventId,
    physicalJudgeName: 'Referee',
    sportsStage: 'pregame',
    contestantScores: [
      { contestantId: volleyball.ids[0], scores: [{ criteriaName: 'Set 1', value: 10 }] },
      { contestantId: volleyball.ids[1], scores: [{ criteriaName: 'Set 1', value: 25 }] }
    ]
  });
  await admin.patch('/api/admin/community-access').send({ overallRankingsEnabled: false });

  backup = await download();
}, 120000);

afterAll(stopApp);

it('covers every collection the app has', () => {
  expect([...Object.values(MODELS), ...NOT_BACKED_UP].sort()).toEqual(mongoose.modelNames().sort());
  for (const key of Object.keys(MODELS)) expect(backup[key]?.length, key).toBeGreaterThan(0);
});

it('gives back the same data after a restore', async () => {
  const volleyball = backup.events.find((event) => event.name === 'Volleyball');
  const before = await leaderboard(volleyball._id);
  expect(before[0]).toMatchObject({ contestantName: 'Blues', liveRank: 1 });

  await restore(backup);
  admin = await loginAs(app, { username: 'mark' });

  const after = await download();
  // Signing back in after the restore adds one audit entry.
  after.audits = after.audits.filter((log) => backup.audits.some((item) => item._id === log._id));
  expect(after).toEqual(backup);
  expect(await leaderboard(volleyball._id)).toEqual(before);
  expect((await request(app).get('/api/public/overall-leaderboard')).status).toBe(403);
});

it('still restores a file made before sports matches and settings were included', async () => {
  const { sportsMatches, communityAccess, ...older } = backup;
  expect([sportsMatches.length, communityAccess.length]).toEqual([1, 1]);

  await restore(older);
  admin = await loginAs(app, { username: 'mark' });

  const after = await download();
  expect(after.events).toEqual(backup.events);
  expect(after.scores).toEqual(backup.scores);
  expect(after.sportsMatches).toEqual([]);
  // The settings fall back to their defaults: everything visible.
  expect((await request(app).get('/api/public/overall-leaderboard')).status).toBe(200);
});
