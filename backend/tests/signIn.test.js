import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import helpers from './helpers';

const { APP_HEADER, PASSWORD, startApp, stopApp, createUser, loginAs, request } = helpers;

let app;
let admin;

beforeAll(async () => {
  app = await startApp();
  admin = await loginAs(app, await createUser('mark', 'admin'));
}, 120000);

afterAll(stopApp);

const signIn = (username, password) =>
  request(app).post('/api/users/login').set(APP_HEADER).send({ username, password });

describe('sign-in', () => {
  it('refuses a wrong password and sets no session', async () => {
    await createUser('al', 'tabulator');
    const res = await signIn('al', 'not-the-password');
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid credentials.');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('refuses an account that has a role but no password yet', async () => {
    const User = require('../models/User');
    await User.create({ username: 'nopass', role: 'tabulator' });
    expect((await signIn('nopass', PASSWORD)).status).toBe(401);
  });

  it('refuses a forged session cookie', async () => {
    const res = await request(app).get('/api/users/me').set('Cookie', 'rankit_session=not-a-token');
    expect(res.status).toBe(401);
  });

  it('swaps the old password for the new one after an admin reset', async () => {
    const user = await createUser('dana', 'tabulator');
    await admin.put(`/api/users/${user._id}/password`).send({ password: 'brand-new-pass' });
    expect((await signIn('dana', PASSWORD)).status).toBe(401);
    expect((await signIn('dana', 'brand-new-pass')).status).toBe(200);
  });
});

describe('open sessions', () => {
  it('end when an admin disables the account, and stay ended after enabling it', async () => {
    const user = await createUser('ellis', 'tabulator');
    // Two sessions, because the first refused request also clears that session's cookie.
    const [first, second] = [await loginAs(app, user), await loginAs(app, user)];
    await admin.patch(`/api/users/${user._id}/status`).send({ disabled: true });
    expect((await first.get('/api/events')).status).toBe(401);

    await admin.patch(`/api/users/${user._id}/status`).send({ disabled: false });
    expect((await second.get('/api/events')).status).toBe(401);
    expect((await signIn('ellis', PASSWORD)).status).toBe(200);
  });

  it('end when an admin deletes the account', async () => {
    const user = await createUser('gone', 'grievance');
    const session = await loginAs(app, user);
    expect((await admin.delete(`/api/users/${user._id}`)).status).toBe(200);
    expect((await session.get('/api/events')).status).toBe(401);
    expect((await signIn('gone', PASSWORD)).status).toBe(401);
  });
});
