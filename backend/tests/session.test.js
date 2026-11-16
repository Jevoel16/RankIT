import { afterEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import authCookie from '../utils/authCookie';
import env from '../config/env';

const { IDLE_SECONDS, parseDuration, signSessionToken, shouldRefresh } = authCookie;
const { missingConfig } = env;
const user = { _id: { toString: () => 'u1' }, tokenVersion: 3 };
const now = () => Math.floor(Date.now() / 1000);

describe('session tokens', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('parses the JWT_EXPIRES_IN forms', () => {
    expect(parseDuration('12h')).toBe(43200);
    expect(parseDuration('30m')).toBe(1800);
    expect(parseDuration('3600')).toBe(3600);
    expect(parseDuration('soon')).toBe(43200);
    expect(parseDuration(undefined)).toBe(43200);
  });

  it('expires after the idle window, not the full session length', () => {
    process.env.JWT_SECRET = 'x';
    process.env.JWT_EXPIRES_IN = '12h';
    const payload = jwt.decode(signSessionToken(user));
    expect(payload.exp - payload.iat).toBe(IDLE_SECONDS);
    expect(payload.tv).toBe(3);
  });

  it('never refreshes past the absolute session limit', () => {
    process.env.JWT_SECRET = 'x';
    process.env.JWT_EXPIRES_IN = '12h';
    const startedAt = now() - 43200 + 60;
    const payload = jwt.decode(signSessionToken(user, startedAt));
    expect(payload.st).toBe(startedAt);
    expect(payload.exp - now()).toBeLessThanOrEqual(60);
  });

  it('refreshes only tokens older than ten minutes', () => {
    expect(shouldRefresh({ iat: now() })).toBe(false);
    expect(shouldRefresh({ iat: now() - 601 })).toBe(true);
  });
});

describe('startup config', () => {
  it('lists missing required variables', () => {
    expect(missingConfig({})).toEqual(['MONGODB_URI', 'JWT_SECRET']);
    expect(missingConfig({ MONGODB_URI: 'm', JWT_SECRET: 's' })).toEqual([]);
  });

  it('needs a public URL in production', () => {
    const base = { MONGODB_URI: 'm', JWT_SECRET: 's', NODE_ENV: 'production' };
    expect(missingConfig(base)).toEqual(['APP_URL']);
    expect(missingConfig({ ...base, VERCEL_PROJECT_PRODUCTION_URL: 'rankit.example' })).toEqual([]);
  });
});
