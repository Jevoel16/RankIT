import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import helpers from './helpers';

const { APP_HEADER, PASSWORD, startApp, stopApp, createUser, loginAs, request } = helpers;

let app;
let User;

beforeAll(async () => {
  Object.assign(process.env, {
    APP_URL: 'http://localhost:3000',
    GOOGLE_CLIENT_ID: 'google-id',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    GITHUB_CLIENT_ID: 'github-id',
    GITHUB_CLIENT_SECRET: 'github-secret'
  });
  app = await startApp();
  User = require('../models/User');
  await User.init();
}, 120000);

afterEach(() => vi.unstubAllGlobals());
afterAll(stopApp);

const jsonResponse = (body, ok = true) => ({ ok, json: async () => body });

// Stubs the provider: token exchange succeeds, the profile endpoint returns `profile`.
const mockProvider = (profile) => {
  const fetchMock = vi.fn(async (url) =>
    String(url).includes('token') ? jsonResponse({ access_token: 'provider-token' }) : jsonResponse(profile)
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

// Runs start → callback on one agent and returns the callback response.
const runFlow = async (agent, provider, query) => {
  const startRes = await agent.get(`/api/auth/${provider}/start`).query(query);
  expect(startRes.status).toBe(302);
  const state = new URL(startRes.headers.location).searchParams.get('state');
  return agent.get(`/api/auth/${provider}/callback`).query({ code: 'auth-code', state });
};

describe('oauth providers', () => {
  it('lists enabled providers', async () => {
    const res = await request(app).get('/api/auth/providers');
    expect(res.body.providers.map((p) => p.id)).toEqual(['google', 'github']);
  });

  it('redirects to the provider with state and PKCE', async () => {
    const res = await request(app).get('/api/auth/google/start');
    const url = new URL(res.headers.location);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/api/auth/google/callback');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    // Only what the account keeps: the id and the verified email.
    expect(url.searchParams.get('scope')).toBe('openid email');
    expect(res.headers['set-cookie'].join(';')).toMatch(/rankit_oauth=.*HttpOnly/);
  });

  it('rejects unknown providers and the removed register mode', async () => {
    const unknown = await request(app).get('/api/auth/facebook/start');
    expect(unknown.headers.location).toBe('/login?oauth_error=disabled');
    const register = await request(app).get('/api/auth/google/start').query({ mode: 'register' });
    expect(register.headers.location).toBe('/login?oauth_error=invalid_request');
  });

  it('rejects a callback whose state does not match', async () => {
    const agent = request.agent(app);
    await agent.get('/api/auth/google/start');
    const res = await agent.get('/api/auth/google/callback').query({ code: 'x', state: 'forged' });
    expect(res.headers.location).toBe('/login?oauth_error=invalid_state');
  });
});

describe('oauth sign-up and sign-in', () => {
  const setupAgent = () => request.agent(app).set(APP_HEADER);

  it('creates a pending account on first sign-in and asks for a password', async () => {
    mockProvider({ sub: 'g-100', email: 'Ana.Cruz@example.com', email_verified: true });
    const agent = setupAgent();
    const res = await runFlow(agent, 'google', {});
    expect(res.headers.location).toBe('/setup-password');
    expect(res.headers['set-cookie'].join(';')).toMatch(/rankit_setup=.*HttpOnly/);
    expect(res.headers['set-cookie'].join(';')).not.toMatch(/rankit_session=/);

    const user = await User.findOne({ 'oauth.google.providerId': 'g-100' });
    expect(user).toMatchObject({ username: 'ana.cruz', role: 'pending' });
    expect(user.password).toBeUndefined();

    const setup = await agent.get('/api/auth/setup');
    expect(setup.body.username).toBe('ana.cruz');

    const mismatch = await agent
      .post('/api/auth/setup-password')
      .send({ password: 'long-enough-1', confirmPassword: 'other' });
    expect(mismatch.status).toBe(400);

    const done = await agent
      .post('/api/auth/setup-password')
      .send({ password: 'long-enough-1', confirmPassword: 'long-enough-1' });
    expect(done.body).toMatchObject({ status: 'pending', username: 'ana.cruz' });
    expect((await agent.get('/api/users/me')).status).toBe(401);

    // The setup step is one-time.
    const again = await agent
      .post('/api/auth/setup-password')
      .send({ password: 'hijack-pass-1', confirmPassword: 'hijack-pass-1' });
    expect(again.status).toBe(401);
  });

  it('refuses the setup step without an OAuth sign-in', async () => {
    const res = await setupAgent()
      .post('/api/auth/setup-password')
      .send({ password: 'long-enough-1', confirmPassword: 'long-enough-1' });
    expect(res.status).toBe(401);
  });

  it('keeps pending accounts out until an admin assigns a role', async () => {
    mockProvider({ sub: 'g-100', email: 'ana.cruz@example.com', email_verified: true });
    const res = await runFlow(setupAgent(), 'google', {});
    expect(res.headers.location).toBe('/login?oauth=pending');

    const password = await request(app)
      .post('/api/users/login')
      .set(APP_HEADER)
      .send({ username: 'ana.cruz', password: 'long-enough-1' });
    expect(password.status).toBe(403);
  });

  it('signs in with OAuth or password once a role is assigned', async () => {
    await User.updateOne({ username: 'ana.cruz' }, { role: 'grievance' });
    mockProvider({ sub: 'g-100', email: 'ana.cruz@example.com', email_verified: true });
    const agent = setupAgent();
    const res = await runFlow(agent, 'google', {});
    expect(res.headers.location).toBe('/login');
    expect((await agent.get('/api/users/me')).body.user).toMatchObject({ username: 'ana.cruz', role: 'grievance' });

    const password = await request(app)
      .post('/api/users/login')
      .set(APP_HEADER)
      .send({ username: 'ana.cruz', password: 'long-enough-1' });
    expect(password.status).toBe(200);
  });

  it('uses the GitHub login as username and adds a number on clashes', async () => {
    await createUser('octo', 'tabulator');
    mockProvider({ id: 555, login: 'Octo' });
    const res = await runFlow(setupAgent(), 'github', {});
    expect(res.headers.location).toBe('/setup-password');
    const user = await User.findOne({ 'oauth.github.providerId': '555' });
    expect(user.username).toBe('octo2');
  });

  it('blocks disabled accounts', async () => {
    await User.updateOne({ 'oauth.github.providerId': '555' }, { disabled: true });
    mockProvider({ id: 555, login: 'Octo' });
    const res = await runFlow(setupAgent(), 'github', {});
    expect(res.headers.location).toBe('/login?oauth_error=disabled');
  });

  it('refuses Google accounts without a verified email', async () => {
    mockProvider({ sub: 'g-200', email: 'x@example.com', email_verified: false });
    const res = await runFlow(setupAgent(), 'google', {});
    expect(res.headers.location).toBe('/login?oauth_error=unverified_email');
    expect(await User.exists({ 'oauth.google.providerId': 'g-200' })).toBeNull();
  });
});

describe('linking accounts', () => {
  const password = PASSWORD;

  // Confirms the password, then follows the provider round trip on the same agent.
  const link = async (agent, provider) => {
    const res = await agent.post(`/api/auth/${provider}/link`).send({ password });
    expect(res.status).toBe(200);
    const state = new URL(res.body.url).searchParams.get('state');
    return agent.get(`/api/auth/${provider}/callback`).query({ code: 'auth-code', state });
  };

  it('needs a session, and a plain link cannot start it', async () => {
    const res = await request(app).post('/api/auth/github/link').set(APP_HEADER).send({ password });
    expect(res.status).toBe(401);
    const agent = await loginAs(app, await createUser('clicker', 'tabulator'));
    const plain = await agent.get('/api/auth/github/start').query({ mode: 'link' });
    expect(plain.headers.location).toBe('/login?oauth_error=invalid_request');
  });

  it('refuses to link or unlink without the right password', async () => {
    const user = await createUser('unlocked', 'tabulator');
    await User.updateOne(
      { _id: user._id },
      { $set: { 'oauth.google': { providerId: 'g-1', email: 'u@example.com' } } }
    );
    const agent = await loginAs(app, user);

    expect((await agent.post('/api/auth/github/link').send({})).status).toBe(400);
    expect((await agent.post('/api/auth/github/link').send({ password: 'a-guess' })).status).toBe(403);
    expect((await agent.delete('/api/auth/google/link').send({ password: 'a-guess' })).status).toBe(403);
    // 403 keeps the session; the app signs out on 401.
    expect((await agent.get('/api/users/me')).status).toBe(200);
    expect((await User.findById(user._id)).oauth.google.providerId).toBe('g-1');

    for (let i = 0; i < 8; i += 1) await agent.post('/api/auth/github/link').send({ password: 'a-guess' });
    expect((await agent.post('/api/auth/github/link').send({ password })).status).toBe(429);
  });

  it('links GitHub, ends the other sessions, then signs in with it', async () => {
    const admin = await createUser('linker', 'admin');
    const agent = await loginAs(app, admin);
    const elsewhere = await loginAs(app, admin);
    mockProvider({ id: 42, login: 'linker-gh' });
    expect((await link(agent, 'github')).headers.location).toBe('/?oauth=linked');
    expect((await elsewhere.get('/api/users/me')).status).toBe(401);

    const links = await agent.get('/api/auth/links');
    expect(links.body.providers.find((p) => p.id === 'github')).toMatchObject({ linked: true, account: 'linker-gh' });

    const signIn = await runFlow(request.agent(app), 'github', {});
    expect(signIn.headers.location).toBe('/login');
  });

  it('will not replace a linked account', async () => {
    const agent = await loginAs(app, { username: 'linker' });
    const res = await agent.post('/api/auth/github/link').send({ password });
    expect(res.status).toBe(409);
  });

  it('will not replace an account linked while the provider page was open', async () => {
    const user = await createUser('racer', 'tabulator');
    const agent = await loginAs(app, user);
    const res = await agent.post('/api/auth/github/link').send({ password });
    await User.updateOne({ _id: user._id }, { $set: { 'oauth.github': { providerId: '77', login: 'first' } } });
    mockProvider({ id: 78, login: 'second' });
    const state = new URL(res.body.url).searchParams.get('state');
    const back = await agent.get('/api/auth/github/callback').query({ code: 'auth-code', state });
    expect(back.headers.location).toBe('/?oauth_error=already_linked');
    expect((await User.findById(user._id)).oauth.github.providerId).toBe('77');
  });

  it('will not link an identity that belongs to someone else', async () => {
    const agent = await loginAs(app, await createUser('other', 'tabulator'));
    mockProvider({ id: 42, login: 'linker-gh' });
    expect((await link(agent, 'github')).headers.location).toBe('/?oauth_error=linked_elsewhere');
  });

  it('unlinks a provider and ends the sessions opened with it', async () => {
    mockProvider({ id: 42, login: 'linker-gh' });
    const viaGitHub = request.agent(app);
    await runFlow(viaGitHub, 'github', {});
    expect((await viaGitHub.get('/api/users/me')).status).toBe(200);

    const agent = await loginAs(app, { username: 'linker' });
    expect((await agent.delete('/api/auth/github/link').send({ password })).status).toBe(200);
    expect((await viaGitHub.get('/api/users/me')).status).toBe(401);
    expect((await agent.get('/api/users/me')).status).toBe(200);
    expect((await agent.delete('/api/auth/github/link').send({ password })).status).toBe(404);
  });
});

describe('admins and linked accounts', () => {
  const linked = async (name, role, extra = {}) => {
    const user = await createUser(name, role);
    await User.updateOne(
      { _id: user._id },
      { $set: { 'oauth.github': { providerId: `gh-${name}`, login: `${name}-gh` }, ...extra } }
    );
    return user;
  };
  let admin;
  // Its own address, because the tests above use up most of the OAuth limit for theirs.
  const fromElsewhere = () => request.agent(app).set('X-Forwarded-For', '10.9.0.1');

  beforeAll(async () => {
    admin = await loginAs(app, await createUser('mark', 'admin'));
  });

  it('shows who is behind a sign-up that looks like someone else', async () => {
    mockProvider({ sub: 'g-900', email: 'Mark@Elsewhere.example', email_verified: true });
    await runFlow(fromElsewhere(), 'google', {});
    const list = (await admin.get('/api/users')).body;
    expect(list.find((user) => user.username === 'mark2')).toMatchObject({
      role: 'pending',
      accounts: { google: 'mark@elsewhere.example' }
    });
    expect(JSON.stringify(list)).not.toContain('g-900');
  });

  it('removes a linked account and shuts out whoever used it', async () => {
    const user = await linked('taken', 'tabulator');
    mockProvider({ id: 'gh-taken', login: 'taken-gh' });
    const intruder = fromElsewhere();
    await runFlow(intruder, 'github', {});
    expect((await intruder.get('/api/users/me')).status).toBe(200);

    const res = await admin.delete(`/api/users/${user._id}/links/github`);
    expect(res.status).toBe(200);
    expect(res.body.providers).toEqual([]);
    expect((await intruder.get('/api/users/me')).status).toBe(401);

    // The same GitHub account now only gets a new sign-up without a role.
    expect((await runFlow(fromElsewhere(), 'github', {})).headers.location).toBe('/setup-password');
    expect((await admin.delete(`/api/users/${user._id}/links/github`)).status).toBe(404);
  });

  it('keeps the link of a disabled account and of one without a password', async () => {
    const off = await linked('off', 'tabulator', { disabled: true });
    expect((await admin.delete(`/api/users/${off._id}/links/github`)).status).toBe(409);
    const fresh = await User.create({ username: 'nopass', oauth: { github: { providerId: 'gh-n', login: 'n' } } });
    expect((await admin.delete(`/api/users/${fresh._id}/links/github`)).status).toBe(409);
  });

  it('leaves admin accounts to the superadmin', async () => {
    const other = await linked('peer', 'admin');
    expect((await admin.delete(`/api/users/${other._id}/links/github`)).status).toBe(403);

    const root = await loginAs(app, await createUser('root', 'superadmin'));
    expect((await root.delete(`/api/recovery/${other._id}/links/github`)).status).toBe(200);
    const tabulator = await linked('plain', 'tabulator');
    expect((await root.delete(`/api/recovery/${tabulator._id}/links/github`)).status).toBe(403);
  });
});
