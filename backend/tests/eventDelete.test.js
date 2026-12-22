import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import helpers from './helpers';

const { startApp, stopApp, createUser, loginAs } = helpers;

let app;
let tabulator;
let agents;
let pageant;
let volleyball;

beforeAll(async () => {
  app = await startApp();
  tabulator = await createUser('al', 'tabulator');
  agents = {
    admin: await loginAs(app, await createUser('mark', 'admin')),
    tabulator: await loginAs(app, tabulator),
    grievance: await loginAs(app, await createUser('kibra', 'grievance')),
    superadmin: await loginAs(app, await createUser('root', 'superadmin'))
  };
}, 120000);

afterAll(stopApp);
afterEach(() => vi.restoreAllMocks());

const addEvent = async (fields, teams) => {
  const event = await agents.admin.post('/api/events').send({ tabulatorId: String(tabulator._id), ...fields });
  const eventId = event.body._id;
  const added = await agents.admin.post('/api/contestants/bulk').send({
    eventId,
    contestants: teams.map((name, index) => ({ name, contestantNumber: index + 1 }))
  });
  return { eventId, ids: added.body.contestants.map((item) => item._id) };
};

// A criteria event with 2 contestants, 2 sheets and a deduction, and a sports event with 2 teams and a match.
beforeEach(async () => {
  pageant = await addEvent(
    {
      name: 'Pageant',
      category: 'Special Events Category',
      criteria: [{ label: 'Talent', weight: 100, maxScore: 10 }]
    },
    ['Ana', 'Bea']
  );
  for (const contestantId of pageant.ids) {
    await agents.tabulator.post('/api/scores/record').send({
      eventId: pageant.eventId,
      contestantId,
      physicalJudgeName: 'Judge 1',
      scores: [{ criteriaName: 'Talent', value: 9 }]
    });
  }
  await agents.grievance
    .patch(`/api/contestants/${pageant.ids[0]}/deduct`)
    .send({ deductionPoints: 1, reason: 'Late entrance' });

  volleyball = await addEvent(
    { name: 'Volleyball', category: 'Sports Events Category', scoringMode: 'sets', setCount: 1 },
    ['Reds', 'Blues']
  );
  await agents.tabulator.post('/api/scores/record').send({
    eventId: volleyball.eventId,
    physicalJudgeName: 'Referee',
    sportsStage: 'pregame',
    contestantScores: [
      { contestantId: volleyball.ids[0], scores: [{ criteriaName: 'Set 1', value: 25 }] },
      { contestantId: volleyball.ids[1], scores: [{ criteriaName: 'Set 1', value: 10 }] }
    ]
  });
});

// Counts an event's rows in every collection that points at an event, so a new one can't be forgotten.
const recordsOf = async (eventId) => {
  const counts = { Event: await mongoose.model('Event').countDocuments({ _id: eventId }) };
  for (const name of mongoose.modelNames()) {
    const Model = mongoose.model(name);
    if (Model.schema.path('eventId')) counts[name] = await Model.countDocuments({ eventId });
  }
  return counts;
};

const PAGEANT_ROWS = { Event: 1, Contestant: 2, ScoreSheet: 2, SportsMatch: 0 };
const NO_ROWS = { Event: 0, Contestant: 0, ScoreSheet: 0, SportsMatch: 0 };
const auditsOf = (eventId, action) => mongoose.model('Audit').find({ eventId, action }).lean();

it('deletes everything that belongs to the event and nothing from another one', async () => {
  const other = await recordsOf(volleyball.eventId);
  expect(await recordsOf(pageant.eventId)).toMatchObject(PAGEANT_ROWS);

  const res = await agents.admin.delete(`/api/events/${pageant.eventId}`);
  expect(res.status).toBe(200);
  expect(res.body.deleted).toEqual({ scoreSheets: 2, sportsMatches: 0, contestants: 2 });
  expect(await recordsOf(pageant.eventId)).toMatchObject(NO_ROWS);
  expect(await recordsOf(volleyball.eventId)).toEqual(other);
});

it('deletes the matches of a sports event', async () => {
  expect((await recordsOf(volleyball.eventId)).SportsMatch).toBe(1);
  const res = await agents.admin.delete(`/api/events/${volleyball.eventId}`);
  expect(res.body.deleted).toEqual({ scoreSheets: 0, sportsMatches: 1, contestants: 2 });
  expect(await recordsOf(volleyball.eventId)).toMatchObject(NO_ROWS);
});

it('keeps the audit trail and records what was deleted', async () => {
  const before = (await recordsOf(pageant.eventId)).Audit;
  await agents.admin.delete(`/api/events/${pageant.eventId}`);

  expect((await recordsOf(pageant.eventId)).Audit).toBe(before + 1);
  const [log] = await auditsOf(pageant.eventId, 'ADMIN_DELETED_EVENT');
  expect(log.metadata).toMatchObject({
    name: 'Pageant',
    deleted: { scoreSheets: 2, sportsMatches: 0, contestants: 2 }
  });
});

it.each(['tabulator', 'grievance', 'superadmin'])('deletes nothing for a %s', async (role) => {
  expect((await agents[role].delete(`/api/events/${pageant.eventId}`)).status).toBe(403);
  expect(await recordsOf(pageant.eventId)).toMatchObject(PAGEANT_ROWS);
});

it('keeps the event when a delete fails partway, so deleting again finishes the job', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(mongoose.model('Contestant'), 'deleteMany').mockRejectedValueOnce(new Error('connection lost'));

  expect((await agents.admin.delete(`/api/events/${pageant.eventId}`)).status).toBe(500);
  expect(await recordsOf(pageant.eventId)).toMatchObject({ Event: 1, Contestant: 2, ScoreSheet: 0 });
  // The scores are gone at this point, so the trail has to say so.
  const [failed] = await auditsOf(pageant.eventId, 'ADMIN_EVENT_DELETE_FAILED');
  expect(failed.metadata.deleted).toEqual({ scoreSheets: 2, sportsMatches: 0 });

  const retry = await agents.admin.delete(`/api/events/${pageant.eventId}`);
  expect(retry.status).toBe(200);
  expect(retry.body.deleted).toEqual({ scoreSheets: 0, sportsMatches: 0, contestants: 2 });
  expect(await recordsOf(pageant.eventId)).toMatchObject(NO_ROWS);
});

it('answers 404 for an event that is already gone', async () => {
  await agents.admin.delete(`/api/events/${pageant.eventId}`);
  expect((await agents.admin.delete(`/api/events/${pageant.eventId}`)).status).toBe(404);
  expect(await auditsOf(pageant.eventId, 'ADMIN_DELETED_EVENT')).toHaveLength(1);
});
