const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../models/User');
const { isActive } = User;
const Audit = require('../models/Audit');
const { HttpError } = require('../utils/httpErrors');
const { claimAttempt, releaseAttempt } = require('../utils/passwordAttempts');
const { PROVIDER_NAMES, getProvider, enabledProviders, normalizeProfile } = require('../config/oauth');
const {
  COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  setDeviceCookie
} = require('../utils/authCookie');

const STATE_COOKIE = 'rankit_oauth';
const STATE_AUDIENCE = 'rankit-oauth';
const STATE_TTL_SECONDS = 10 * 60;
const SETUP_COOKIE = 'rankit_setup';
const SETUP_AUDIENCE = 'rankit-setup';
const SETUP_TTL_SECONDS = 15 * 60;

// Only sign-in starts from a plain link; linking a provider goes through the password check in startLink.
const startQuery = z.object({
  mode: z.literal('login').default('login')
});

const base64url = (buffer) => buffer.toString('base64url');

const stateCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  // Lax still sends the cookie on the provider's top-level redirect back to the callback.
  sameSite: 'lax',
  path: '/api/auth'
});

// Redirect targets are fixed app paths plus a code from a closed list, so nothing user-controlled is reflected.
const fail = (res, code, path = '/login') => {
  res.clearCookie(STATE_COOKIE, stateCookieOptions());
  return res.redirect(302, `${path}?oauth_error=${code}`);
};

const audit = async (action, user, metadata) => {
  try {
    await Audit.create({ action, actorId: user._id, entityType: 'user', entityId: user._id, metadata });
  } catch (error) {
    // Logging failures must not block sign-in.
  }
};

const sessionUser = async (req) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return null;
  try {
    const payload = verifySessionToken(token);
    const user = await User.findById(payload.userId);
    if (!isActive(user) || (user.tokenVersion || 0) !== (payload.tv || 0)) return null;
    return user;
  } catch (error) {
    return null;
  }
};

const listProviders = (req, res) => res.json({ providers: enabledProviders() });

// Sets the state cookie the callback checks and returns the provider page to open.
const beginFlow = (res, provider, { mode, uid }) => {
  const state = base64url(crypto.randomBytes(24));
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());

  const stateToken = jwt.sign({ p: provider.name, mode, state, verifier, uid }, process.env.JWT_SECRET, {
    expiresIn: STATE_TTL_SECONDS,
    audience: STATE_AUDIENCE,
    algorithm: 'HS256'
  });
  res.cookie(STATE_COOKIE, stateToken, { ...stateCookieOptions(), maxAge: STATE_TTL_SECONDS * 1000 });

  const url = new URL(provider.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: provider.clientId,
    redirect_uri: provider.redirectUri,
    response_type: 'code',
    scope: provider.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...provider.extraAuthorizeParams
  }).toString();
  return url.toString();
};

const start = (req, res) => {
  const provider = getProvider(req.params.provider);
  if (!provider) return fail(res, 'disabled');
  if (!startQuery.safeParse(req.query).success) return fail(res, 'invalid_request');
  return res.redirect(302, beginFlow(res, provider, { mode: 'login' }));
};

// An open session alone isn't enough to change how the account signs in.
const confirmPassword = async (req) => {
  const attemptKey = `confirm:${req.user._id}`;
  if (!(await claimAttempt(attemptKey))) {
    throw new HttpError(429, 'Too many wrong passwords. Wait 15 minutes and try again.');
  }
  const user = await User.findById(req.user._id);
  // 403, because the app treats a 401 as an ended session.
  if (!user?.password || !(await bcrypt.compare(req.body.password, user.password))) {
    throw new HttpError(403, 'Wrong password.');
  }
  await releaseAttempt(attemptKey);
  return user;
};

// tokenVersion was just bumped, which ends every session; this one carries on with its original time limit.
const keepThisSession = (req, res, user) => {
  const { st, iat } = verifySessionToken(req.cookies[COOKIE_NAME]);
  setSessionCookie(res, signSessionToken(user, st || iat));
};

const startLink = async (req, res) => {
  const provider = getProvider(req.params.provider);
  if (!provider) throw new HttpError(404, 'That sign-in option is not available.');
  const user = await confirmPassword(req);
  if (user.oauth?.[provider.name]?.providerId) {
    throw new HttpError(409, 'An account is already linked. Unlink it first.');
  }
  return res.json({ url: beginFlow(res, provider, { mode: 'link', uid: user._id.toString() }) });
};

const readState = (req, providerName) => {
  const token = req.cookies?.[STATE_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { audience: STATE_AUDIENCE, algorithms: ['HS256'] });
    const given = Buffer.from(String(req.query.state || ''));
    const expected = Buffer.from(String(payload.state || ''));
    if (payload.p !== providerName || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      return null;
    }
    return payload;
  } catch (error) {
    return null;
  }
};

// Exchanges the code for an access token, uses it once to read the profile, and discards it.
const fetchProfile = async (provider, code, verifier) => {
  const tokenRes = await fetch(provider.tokenUrl, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: provider.clientId,
      client_secret: provider.clientSecret,
      code,
      redirect_uri: provider.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier
    }),
    signal: AbortSignal.timeout(10000)
  });
  const tokenBody = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenBody.access_token) return null;

  const profileRes = await fetch(provider.profileUrl, {
    headers: { Authorization: `Bearer ${tokenBody.access_token}`, Accept: 'application/json', 'User-Agent': 'RankIT' },
    signal: AbortSignal.timeout(10000)
  });
  if (!profileRes.ok) return null;
  return normalizeProfile(provider.name, await profileRes.json());
};

const identityFields = (providerName, profile) =>
  providerName === 'google'
    ? { providerId: profile.providerId, email: profile.email }
    : { providerId: profile.providerId, login: profile.login };

// The provider username (GitHub login, Google email prefix), with a number added if it's taken.
const uniqueUsername = async (nameHint) => {
  const base =
    String(nameHint || '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 34) || 'user';
  for (let i = 0; i < 50; i += 1) {
    const candidate = i === 0 ? base : `${base}${i + 1}`;
    if (!(await User.exists({ username: candidate }))) return candidate;
  }
  return `${base}${crypto.randomInt(1000, 9999)}`;
};

// No username in the URL: it would end up in browser history and server logs.
const pendingRedirect = (res) => res.redirect(302, '/login?oauth=pending');

const signIn = async (res, user, providerName) => {
  if (user.disabled) return fail(res, 'disabled');
  if (!user.password) {
    // First sign-in (or an unfinished one): the user picks a password before anything else.
    const token = jwt.sign({ uid: user._id.toString() }, process.env.JWT_SECRET, {
      expiresIn: SETUP_TTL_SECONDS,
      audience: SETUP_AUDIENCE,
      algorithm: 'HS256'
    });
    res.cookie(SETUP_COOKIE, token, { ...stateCookieOptions(), maxAge: SETUP_TTL_SECONDS * 1000 });
    return res.redirect(302, '/setup-password');
  }
  if (user.role === 'pending') return pendingRedirect(res);
  setSessionCookie(res, signSessionToken(user));
  setDeviceCookie(res, user.username);
  await audit('USER_OAUTH_LOGGED_IN', user, { username: user.username, role: user.role, provider: providerName });
  // The login page sends signed-in users on to their role's home.
  return res.redirect(302, '/login');
};

const callback = async (req, res, next) => {
  try {
    const provider = getProvider(req.params.provider);
    if (!provider) return fail(res, 'disabled');

    const state = readState(req, provider.name);
    if (!state) return fail(res, 'invalid_state');
    const returnPath = state.mode === 'link' ? '/' : '/login';
    res.clearCookie(STATE_COOKIE, stateCookieOptions());

    if (req.query.error) return fail(res, 'cancelled', returnPath);
    if (typeof req.query.code !== 'string' || !req.query.code) return fail(res, 'invalid_request', returnPath);

    const profile = await fetchProfile(provider, req.query.code, state.verifier);
    if (!profile || !profile.providerId) return fail(res, 'provider_error', returnPath);
    if (!profile.emailVerified) return fail(res, 'unverified_email', returnPath);

    const linkedUser = await User.findOne({ [`oauth.${provider.name}.providerId`]: profile.providerId });

    if (state.mode === 'link') {
      const user = await sessionUser(req);
      if (!user || user._id.toString() !== state.uid) return fail(res, 'session_required', returnPath);
      if (linkedUser && linkedUser._id.toString() !== user._id.toString()) {
        return fail(res, 'linked_elsewhere', returnPath);
      }
      const updated = await User.findOneAndUpdate(
        { _id: user._id, [`oauth.${provider.name}.providerId`]: { $exists: false } },
        { $set: { [`oauth.${provider.name}`]: identityFields(provider.name, profile) }, $inc: { tokenVersion: 1 } },
        { returnDocument: 'after' }
      );
      if (!updated) return fail(res, 'already_linked', returnPath);
      keepThisSession(req, res, updated);
      await audit('USER_OAUTH_LINKED', user, { username: user.username, provider: provider.name });
      return res.redirect(302, '/?oauth=linked');
    }

    if (linkedUser) return signIn(res, linkedUser, provider.name);

    // First sign-in with this identity creates the account; an admin assigns its role later.
    const user = await User.create({
      username: await uniqueUsername(profile.nameHint),
      role: 'pending',
      oauth: { [provider.name]: identityFields(provider.name, profile) }
    });
    await audit('USER_OAUTH_REGISTERED', user, { username: user.username, provider: provider.name });
    return signIn(res, user, provider.name);
  } catch (error) {
    return next(error);
  }
};

const setupUser = async (req) => {
  const token = req.cookies?.[SETUP_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { audience: SETUP_AUDIENCE, algorithms: ['HS256'] });
    const user = await User.findById(payload.uid);
    // The step is one-time: once a password exists the cookie is useless.
    if (!user || user.password || user.disabled) return null;
    return user;
  } catch (error) {
    return null;
  }
};

const getSetup = async (req, res) => {
  const user = await setupUser(req);
  if (!user) return res.status(401).json({ message: 'Sign in with Google or GitHub first.' });
  return res.json({ username: user.username });
};

const setupPassword = async (req, res) => {
  const user = await setupUser(req);
  if (!user) return res.status(401).json({ message: 'Sign in with Google or GitHub first.' });

  // The password filter makes this a one-time write even if two requests race.
  const updated = await User.findOneAndUpdate(
    { _id: user._id, password: { $exists: false } },
    { $set: { password: await bcrypt.hash(req.body.password, 12) }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' }
  );
  res.clearCookie(SETUP_COOKIE, stateCookieOptions());
  if (!updated) return res.status(409).json({ message: 'Password is already set. Sign in instead.' });

  await audit('USER_PASSWORD_SET', updated, { username: updated.username });

  if (!isActive(updated)) return res.json({ status: 'pending', username: updated.username });
  setSessionCookie(res, signSessionToken(updated));
  setDeviceCookie(res, updated.username);
  return res.json({
    status: 'active',
    user: { id: updated._id, username: updated.username, role: updated.role }
  });
};

const listLinks = async (req, res) => {
  const user = await User.findById(req.user._id).select('password oauth');
  return res.json({
    hasPassword: Boolean(user?.password),
    providers: enabledProviders().map(({ id, label }) => ({
      id,
      label,
      linked: Boolean(user?.oauth?.[id]?.providerId),
      account: (id === 'google' ? user?.oauth?.google?.email : user?.oauth?.github?.login) || null
    }))
  });
};

const unlink = async (req, res) => {
  const name = req.params.provider;
  if (!PROVIDER_NAMES.includes(name)) return res.status(404).json({ message: 'Unknown provider.' });

  // The password just confirmed is still there afterwards, so this can't remove the last way in.
  const user = await confirmPassword(req);
  const updated = await User.findOneAndUpdate(
    { _id: user._id, [`oauth.${name}.providerId`]: { $exists: true } },
    { $unset: { [`oauth.${name}`]: '' }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' }
  );
  if (!updated) return res.status(404).json({ message: 'That account is not linked.' });
  keepThisSession(req, res, updated);
  await audit('USER_OAUTH_UNLINKED', user, { username: user.username, provider: name });
  return res.json({ message: 'Unlinked.' });
};

module.exports = {
  listProviders,
  start,
  callback,
  getSetup,
  setupPassword,
  listLinks,
  startLink,
  unlink,
  STATE_COOKIE,
  SETUP_COOKIE
};
