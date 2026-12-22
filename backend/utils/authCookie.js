const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'rankit_session';
// A session ends after 2 hours without a request, and after JWT_EXPIRES_IN (12h) at most.
const IDLE_SECONDS = 2 * 60 * 60;
// Requests within this many seconds of the last token reuse it instead of re-signing.
const REFRESH_AFTER_SECONDS = 10 * 60;
const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400 };

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT secret is not configured.');
  return secret;
};

// Accepts the "12h" / "30m" / "3600" forms used in .env.example; anything else falls back to 12h.
const parseDuration = (value) => {
  const match = /^(\d+)\s*([smhd]?)$/.exec(String(value ?? '').trim());
  if (!match || Number(match[1]) === 0) return 12 * 3600;
  return Number(match[1]) * UNIT_SECONDS[match[2] || 's'];
};

const nowSeconds = () => Math.floor(Date.now() / 1000);

// `st` is when the user signed in; refreshed tokens keep it so the absolute limit holds.
const signSessionToken = (user, startedAt = nowSeconds()) => {
  const absoluteEnd = startedAt + parseDuration(process.env.JWT_EXPIRES_IN);
  const expiresIn = Math.max(1, Math.min(IDLE_SECONDS, absoluteEnd - nowSeconds()));
  return jwt.sign({ userId: user._id.toString(), tv: user.tokenVersion || 0, st: startedAt }, getSecret(), {
    expiresIn,
    algorithm: 'HS256'
  });
};

const verifySessionToken = (token) => jwt.verify(token, getSecret(), { algorithms: ['HS256'] });

const shouldRefresh = (payload) => nowSeconds() - payload.iat >= REFRESH_AFTER_SECONDS;

// Secure cookies need HTTPS, so they are only forced in production; SameSite=Lax keeps
// the cookie off cross-site POST/PATCH/DELETE requests.
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api'
});

const setSessionCookie = (res, token) => {
  const { exp } = jwt.decode(token);
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: Math.max(0, exp * 1000 - Date.now()) });
};

const clearSessionCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions());

const DEVICE_COOKIE = 'rankit_device';
const DEVICE_AUDIENCE = 'rankit-device';
// Long enough to cover the weeks between school events; each sign-in starts it again.
const DEVICE_SECONDS = 30 * 86400;

// Remembers that this browser signed in as this user, so guesses made elsewhere can't lock it out.
// It never signs anyone in.
const setDeviceCookie = (res, username) => {
  const token = jwt.sign({ username, device: crypto.randomUUID() }, getSecret(), {
    expiresIn: DEVICE_SECONDS,
    audience: DEVICE_AUDIENCE,
    algorithm: 'HS256'
  });
  res.cookie(DEVICE_COOKIE, token, { ...cookieOptions(), path: '/api/users/login', maxAge: DEVICE_SECONDS * 1000 });
};

const knownDevice = (req, username) => {
  try {
    const payload = jwt.verify(req.cookies?.[DEVICE_COOKIE], getSecret(), {
      audience: DEVICE_AUDIENCE,
      algorithms: ['HS256']
    });
    return payload.username === username ? payload.device : null;
  } catch (_error) {
    return null;
  }
};

module.exports = {
  COOKIE_NAME,
  IDLE_SECONDS,
  parseDuration,
  signSessionToken,
  verifySessionToken,
  shouldRefresh,
  setSessionCookie,
  clearSessionCookie,
  setDeviceCookie,
  knownDevice
};
