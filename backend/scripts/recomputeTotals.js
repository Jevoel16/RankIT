// One-off fix for score sheets saved before criterion weights counted (v3.0.11 and older):
// recomputes every sheet's totalScore as the weighted 0-100 score. Safe to run more than once.
// Ended events keep their frozen results; reopen and end them again to refreeze.
// Usage: npm run recompute:totals -- [--dry-run]
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const Event = require('../models/Event');
const ScoreSheet = require('../models/ScoreSheet');
const { weightedTotal } = require('../utils/scoring');

dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required (backend/.env or environment).');
  await mongoose.connect(process.env.MONGODB_URI);

  const events = await Event.find({}).select('name criteria').lean();
  const summary = { events: 0, changed: 0, unchanged: 0 };

  for (const event of events) {
    const sheets = await ScoreSheet.find({ eventId: event._id }).select('scores totalScore').lean();
    if (!sheets.length) continue;
    summary.events += 1;

    for (const sheet of sheets) {
      const totalScore = weightedTotal(event.criteria, sheet.scores);
      if (totalScore === sheet.totalScore) {
        summary.unchanged += 1;
        continue;
      }
      summary.changed += 1;
      console.log(`${event.name}: ${sheet.totalScore} -> ${totalScore}`);
      if (!DRY_RUN) await ScoreSheet.updateOne({ _id: sheet._id }, { $set: { totalScore } });
    }
  }

  console.log(`${DRY_RUN ? '[dry run] ' : ''}Summary: ${JSON.stringify(summary)}`);
}

main()
  .catch((error) => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
