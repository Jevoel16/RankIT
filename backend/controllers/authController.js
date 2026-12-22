const bcrypt = require('bcryptjs');
const {
  COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  clearSessionCookie,
  setDeviceCookie,
  knownDevice
} = require('../utils/authCookie');
const { claimAttempt, releaseAttempt } = require('../utils/passwordAttempts');
const User = require('../models/User');
const Audit = require('../models/Audit');

// Compared against when the username doesn't exist, so both cases take the same time.
const DUMMY_HASH = '$2a$12$aPw0SoqtGDwaWCHX0dym/OhFrAAsJkeuB9Y1tkzer4jQXLgU04rgK';

const writeAudit = async ({ action, actorId, entityType, entityId, metadata }) => {
  try {
    await Audit.create({ action, actorId, entityType, entityId, metadata });
  } catch (error) {
    // Logging failures should not block core endpoints.
  }
};

// Accounts are created only through Google/GitHub sign-in; this is the alternative
// username + password sign-in for accounts that finished the password step.
const loginUser = async (req, res) => {
  const { password } = req.body;
  const username = req.body.username.toLowerCase().trim();

  const device = knownDevice(req, username);
  const attemptKey = device ? `device:${device}` : `account:${username}`;
  if (!(await claimAttempt(attemptKey))) {
    return res.status(429).json({
      message: 'Too many sign-in attempts for this account. Wait 15 minutes, or continue with Google or GitHub.'
    });
  }

  const user = await User.findOne({ username });

  // Accounts that never set a password compare against the dummy hash and fail the same way.
  const matches = await bcrypt.compare(password, user?.password || DUMMY_HASH);
  if (!user || !user.password || !matches) {
    return res.status(401).json({ message: 'Invalid credentials.' });
  }
  await releaseAttempt(attemptKey);

  if (user.disabled) {
    return res.status(403).json({ message: 'Account disabled. Contact an admin.' });
  }
  if (user.role === 'pending') {
    return res.status(403).json({ message: 'Waiting for an admin to assign your role.' });
  }

  setSessionCookie(res, signSessionToken(user));
  setDeviceCookie(res, user.username);

  await writeAudit({
    action: 'USER_LOGGED_IN',
    actorId: user._id,
    entityType: 'user',
    entityId: user._id,
    metadata: { username: user.username, role: user.role }
  });

  return res.json({ user: { id: user._id, username: user.username, role: user.role } });
};

// Bumping tokenVersion revokes this token on the server, not just in this browser.
// It also ends the user's other sessions (see docs/decisions.md).
const logoutUser = async (req, res) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    try {
      const { userId, tv } = verifySessionToken(token);
      // Older accounts may have no tokenVersion yet, which counts as 0.
      const version = tv ? tv : { $in: [0, null] };
      await User.updateOne({ _id: userId, tokenVersion: version }, { $inc: { tokenVersion: 1 } });
    } catch {
      // Expired or forged tokens are already useless; just clear the cookie.
    }
  }
  clearSessionCookie(res);
  return res.json({ message: 'Signed out.' });
};

const getCurrentUser = (req, res) =>
  res.json({ user: { id: req.user._id, username: req.user.username, role: req.user.role } });

module.exports = { loginUser, logoutUser, getCurrentUser };
