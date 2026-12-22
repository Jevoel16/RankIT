import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import helpers from './helpers';

const { APP_HEADER, startApp, stopApp, createUser, loginAs, request } = helpers;

const ROLES = ['admin', 'tabulator', 'grievance', 'superadmin'];
const STAFF = ['admin', 'tabulator', 'grievance'];
const REFUSED = 'Forbidden: insufficient permissions.';

// No document has this id, so allowed calls stop at 400 or 404 and change nothing.
const ID = '0123456789abcdef01234567';

// Every role-guarded route and the only roles it lets in.
const ROUTES = [
  ['get', '/api/users', ['admin']],
  ['patch', `/api/users/${ID}/role`, ['admin']],
  ['patch', `/api/users/${ID}/status`, ['admin']],
  ['put', `/api/users/${ID}/password`, ['admin']],
  ['delete', `/api/users/${ID}/links/google`, ['admin']],
  ['delete', `/api/users/${ID}`, ['admin']],
  ['get', '/api/events', STAFF],
  ['post', '/api/events', ['admin']],
  ['get', `/api/events/${ID}`, STAFF],
  ['put', `/api/events/${ID}`, ['admin']],
  ['delete', `/api/events/${ID}`, ['admin']],
  ['get', `/api/events/${ID}/unlock-status`, STAFF],
  ['patch', `/api/events/${ID}/status`, ['admin']],
  ['get', `/api/contestants?eventId=${ID}`, STAFF],
  ['post', '/api/contestants', ['admin']],
  ['post', '/api/contestants/bulk', ['admin']],
  ['patch', `/api/contestants/${ID}`, ['admin']],
  ['patch', `/api/contestants/${ID}/deduct`, ['grievance']],
  ['post', '/api/scores/record', ['tabulator']],
  ['get', `/api/scores/event/${ID}`, STAFF],
  ['get', `/api/scores/master/${ID}`, STAFF],
  ['post', `/api/scores/sports/${ID}/top4-pairings`, ['admin', 'tabulator']],
  ['get', '/api/rankings/category/Special%20Events%20Category', STAFF],
  ['get', '/api/rankings/overall', STAFF],
  ['get', '/api/assignments/users?role=tabulator', ['admin', 'tabulator']],
  ['put', `/api/assignments/events/${ID}/tabulator`, ['admin']],
  ['get', '/api/audits', ['admin']],
  ['get', `/api/audits/${ID}`, ['admin']],
  ['get', '/api/analytics/overview', ['admin']],
  ['get', '/api/admin/backup', ['admin']],
  ['post', '/api/admin/log-pdf-download', STAFF],
  ['get', '/api/admin/community-access', ['admin']],
  ['patch', '/api/admin/community-access', ['admin']],
  ['patch', `/api/admin/community-access/events/${ID}`, ['admin']],
  ['get', '/api/recovery/accounts', ['superadmin']],
  ['patch', `/api/recovery/${ID}/promote`, ['superadmin']],
  ['put', `/api/recovery/${ID}/password`, ['superadmin']],
  ['delete', `/api/recovery/${ID}/links/google`, ['superadmin']]
];

let app;
const agents = {};

beforeAll(async () => {
  app = await startApp();
  for (const role of ROLES) agents[role] = await loginAs(app, await createUser(role, role));
}, 120000);

afterAll(stopApp);

describe('role checks', () => {
  it.each(ROUTES)('%s %s only lets in %j', async (method, path, allowed) => {
    const letIn = [];
    for (const role of ROLES) {
      const res = await agents[role][method](path);
      if (res.status === 403 && res.body.message === REFUSED) continue;
      expect(res.status).toBeLessThan(500);
      letIn.push(role);
    }
    expect([...letIn].sort()).toEqual([...allowed].sort());
  });

  it.each(ROUTES)('%s %s needs a session', async (method, path) => {
    const res = await request(app)[method](path).set(APP_HEADER);
    expect(res.status).toBe(401);
  });
});
