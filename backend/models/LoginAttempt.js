const mongoose = require('mongoose');

// Password attempts per account or known browser. In the database so every server instance shares the count.
const loginAttemptSchema = new mongoose.Schema(
  {
    _id: String,
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true }
  },
  { versionKey: false }
);

// MongoDB removes each row once its window is over.
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('LoginAttempt', loginAttemptSchema);
