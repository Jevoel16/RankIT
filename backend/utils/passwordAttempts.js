const crypto = require('crypto');
const LoginAttempt = require('../models/LoginAttempt');

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

// People sometimes type a password into the username field, so keys are stored hashed.
const hashKey = (key) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(key).digest('hex');

const countAttempt = (key) => {
  const now = new Date();
  const open = { $gt: ['$expiresAt', now] };
  return LoginAttempt.findOneAndUpdate(
    { _id: hashKey(key) },
    [
      {
        $set: {
          count: { $cond: [open, { $add: ['$count', 1] }, 1] },
          expiresAt: { $cond: [open, '$expiresAt', new Date(now.getTime() + WINDOW_MS)] }
        }
      }
    ],
    { upsert: true, returnDocument: 'after', updatePipeline: true }
  );
};

// Counts the attempt before the password is checked, so parallel guesses can't slip past the limit.
const claimAttempt = async (key) => {
  const attempt = await countAttempt(key).catch((error) => {
    // Two first attempts can both try to insert the row; the loser counts on the second try.
    if (error.code === 11000) return countAttempt(key);
    throw error;
  });
  return attempt.count <= MAX_ATTEMPTS;
};

// A correct password doesn't use up an attempt.
const releaseAttempt = (key) => LoginAttempt.updateOne({ _id: hashKey(key) }, { $inc: { count: -1 } });

module.exports = { MAX_ATTEMPTS, claimAttempt, releaseAttempt };
