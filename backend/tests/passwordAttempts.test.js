import { afterAll, beforeAll, expect, it } from 'vitest';
import helpers from './helpers';

const { APP_HEADER, PASSWORD, startApp, stopApp, createUser, request } = helpers;

let app;

beforeAll(async () => {
  app = await startApp();
  await createUser('dana', 'tabulator');
  await createUser('ellis', 'tabulator');
}, 120000);

afterAll(stopApp);

// Each address stays under the per-address limit, so only the per-account one can stop it.
const signIn = (username, password, address, cookie = '') =>
  request(app)
    .post('/api/users/login')
    .set(APP_HEADER)
    .set('X-Forwarded-For', address)
    .set('Cookie', cookie)
    .send({ username, password });

const guess = (username, subnet, count) =>
  Promise.all(Array.from({ length: count }, (_, i) => signIn(username, `guess-${i}`, `10.0.${subnet}.${i + 1}`)));

const statuses = (responses) => responses.map((res) => res.status).sort();

it('stops parallel guesses at one account from many addresses', async () => {
  const known = await signIn('dana', PASSWORD, '10.1.0.1');
  expect(known.status).toBe(200);

  const responses = await guess('dana', 1, 30);
  expect(statuses(responses)).toEqual([...Array(10).fill(401), ...Array(20).fill(429)]);

  // Even the right password is refused from an unknown browser until the window ends.
  expect((await signIn('dana', PASSWORD, '10.0.1.99')).status).toBe(429);

  // The browser that signed in before keeps its own count, so the owner isn't locked out.
  const device = known.headers['set-cookie'].find((cookie) => cookie.startsWith('rankit_device=')).split(';')[0];
  expect((await signIn('dana', PASSWORD, '10.1.0.1', device)).status).toBe(200);
  // That only helps for its own account.
  expect((await signIn('ellis', PASSWORD, '10.1.0.1', device)).status).toBe(200);
  await guess('ellis', 2, 10);
  expect((await signIn('ellis', PASSWORD, '10.1.0.1', device)).status).toBe(429);
});

it('remembers a browser for 30 days', async () => {
  await createUser('ari', 'tabulator');
  const res = await signIn('ari', PASSWORD, '10.3.0.1');
  const device = res.headers['set-cookie'].find((cookie) => cookie.startsWith('rankit_device='));
  expect(device).toMatch(/Max-Age=2592000;/);
  expect(device).toMatch(/HttpOnly/);
});

it('limits a known browser too', async () => {
  await createUser('kim', 'tabulator');
  const known = await signIn('kim', PASSWORD, '10.2.0.1');
  const device = known.headers['set-cookie'].find((cookie) => cookie.startsWith('rankit_device=')).split(';')[0];
  const responses = await Promise.all(
    Array.from({ length: 12 }, (_, i) => signIn('kim', `guess-${i}`, `10.2.1.${i + 1}`, device))
  );
  expect(statuses(responses)).toEqual([...Array(10).fill(401), 429, 429]);
});

it('treats unknown usernames the same way', async () => {
  const responses = await guess('nobody-here', 3, 12);
  expect(statuses(responses)).toEqual([...Array(10).fill(401), 429, 429]);
});

it('starts over once the window has passed', async () => {
  await createUser('lee', 'tabulator');
  await guess('lee', 4, 11);
  const LoginAttempt = require('../models/LoginAttempt');
  await LoginAttempt.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await signIn('lee', PASSWORD, '10.0.4.99')).status).toBe(200);
});

it('does not count correct passwords', async () => {
  await createUser('noa', 'tabulator');
  for (let i = 0; i < 12; i += 1) expect((await signIn('noa', PASSWORD, `10.0.5.${i + 1}`)).status).toBe(200);
});
