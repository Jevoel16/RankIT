const Event = require('../models/Event');
const Contestant = require('../models/Contestant');
const ScoreSheet = require('../models/ScoreSheet');
const SportsMatch = require('../models/SportsMatch');
const Audit = require('../models/Audit');
const User = require('../models/User');
const { HttpError, sendClientError } = require('../utils/httpErrors');
const { EVENT_STATUS, canTransition } = require('../utils/eventLifecycle');
const { listLimit } = require('../utils/listLimit');
const { weightedTotal } = require('../utils/scoring');
const { buildRankings } = require('../utils/eventStandings');

let attemptedLegacyCategoryIndexDrop = false;

const buildSetCriteria = ({ eventName, setCount }) => {
  const parsedSetCount = Math.max(1, Number(setCount) || 1);
  const baseWeight = Math.floor(10000 / parsedSetCount) / 100;
  const criteria = [];

  for (let index = 0; index < parsedSetCount; index += 1) {
    const isLast = index === parsedSetCount - 1;
    const weight = isLast ? Number((100 - baseWeight * (parsedSetCount - 1)).toFixed(2)) : baseWeight;

    criteria.push({
      label: `Set ${index + 1}`,
      description: `${String(eventName || 'Event').trim()} set ${index + 1}`,
      maxScore: 25,
      weight
    });
  }

  return criteria;
};

const normalizeScoringMode = (value) => (String(value || '').toLowerCase() === 'sets' ? 'sets' : 'criteria');

const writeAudit = async ({ action, actorId, eventId, entityType, entityId, metadata }) => {
  try {
    await Audit.create({ action, actorId, eventId, entityType, entityId, metadata });
  } catch (error) {
    // Logging failures should not block core endpoints.
  }
};

const validateAssignments = async ({ tabulatorId }) => {
  if (tabulatorId) {
    const tabulator = await User.findOne({
      _id: tabulatorId,
      role: 'tabulator',
      disabled: { $ne: true }
    }).select('_id');

    if (!tabulator) {
      throw new Error('Assigned tabulator must be an approved tabulator user.');
    }
  }
};

// Stored sheet totals depend on the criteria weights, so a criteria edit recomputes them.
const recomputeSheetTotals = async (event) => {
  const sheets = await ScoreSheet.find({ eventId: event._id }).select('scores totalScore').lean();
  const updates = [];
  for (const sheet of sheets) {
    const totalScore = weightedTotal(event.criteria, sheet.scores);
    if (totalScore !== sheet.totalScore) {
      updates.push({ updateOne: { filter: { _id: sheet._id }, update: { $set: { totalScore } } } });
    }
  }
  if (updates.length) await ScoreSheet.bulkWrite(updates);
};

const computeGatekeeperState = async (eventId) => {
  const event = await Event.findById(eventId);
  if (!event) return null;

  const judgeNames = await ScoreSheet.distinct('physicalJudgeName', { eventId });
  const currentTallies = judgeNames.length;
  const unlocked = currentTallies >= event.requiredTalliers;

  event.completedTalliers = currentTallies;
  event.status = unlocked ? 'unlocked' : 'locked';
  await event.save();

  return {
    eventId: event._id,
    requiredTalliers: event.requiredTalliers,
    currentTallies,
    status: event.status,
    unlocked
  };
};

const getEvents = async (req, res) => {
  const role = req.user?.role;
  const userId = req.user?._id?.toString();
  const query = {};

  if (role === 'tabulator') {
    query.tabulatorId = userId;
  }

  const { limit, skip } = listLimit(req.query);
  const events = await Event.find(query)
    .populate('tabulatorId', 'username role')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  return res.json(events);
};

const getEvent = async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) {
    return res.status(404).json({ message: 'Event not found.' });
  }

  return res.json(event);
};

const createEvent = async (req, res) => {
  try {
    const scoringMode = normalizeScoringMode(req.body.scoringMode);
    const eventName = String(req.body.name || '').trim();
    const requestedSetCount = Number(req.body.setCount || 0);

    await validateAssignments({ tabulatorId: req.body.tabulatorId });

    const generatedCriteria =
      scoringMode === 'sets'
        ? req.body.criteria && Array.isArray(req.body.criteria) && req.body.criteria.length > 0
          ? req.body.criteria.map((item) => ({
              label: item.label || `Set ${req.body.criteria.indexOf(item) + 1}`,
              description:
                item.description || `${String(eventName || 'Event').trim()} set ${req.body.criteria.indexOf(item) + 1}`,
              maxScore: Number(item.maxScore) || 25,
              weight: Number(item.weight) || 0
            }))
          : buildSetCriteria({
              eventName,
              setCount: requestedSetCount || 5
            })
        : (req.body.criteria || []).filter((item) => item && item.label && Number(item.weight) > 0);

    const payload = {
      ...req.body,
      scoringMode,
      sportName: '',
      setCount: scoringMode === 'sets' ? requestedSetCount || generatedCriteria.length : null,
      criteria: generatedCriteria,
      tabulatorId: req.body.tabulatorId || null
    };

    if (!payload.name || !String(payload.name).trim()) {
      return res.status(400).json({ message: 'Event name is required.' });
    }

    if (!payload.category || !String(payload.category).trim()) {
      return res.status(400).json({ message: 'Event category is required.' });
    }

    if (scoringMode !== 'sets' && (!Array.isArray(payload.criteria) || payload.criteria.length === 0)) {
      return res.status(400).json({ message: 'At least one valid criterion is required.' });
    }

    let event;

    try {
      event = await Event.create(payload);
    } catch (error) {
      if (error && error.code === 11000 && !attemptedLegacyCategoryIndexDrop) {
        attemptedLegacyCategoryIndexDrop = true;
        await Event.collection.dropIndex('category_1');
        event = await Event.create(payload);
      } else {
        throw error;
      }
    }

    await writeAudit({
      action: 'ADMIN_CREATED_EVENT',
      actorId: req.user._id,
      eventId: event._id,
      entityType: 'event',
      entityId: event._id,
      metadata: { name: event.name, category: event.category }
    });

    if (event.tabulatorId) {
      await writeAudit({
        action: 'EVENT_TABULATOR_ASSIGNED',
        actorId: req.user._id,
        eventId: event._id,
        entityType: 'event',
        entityId: event._id,
        metadata: { tabulatorId: event.tabulatorId }
      });
    }

    return res.status(201).json(event);
  } catch (error) {
    if (error && error.name === 'ValidationError') {
      const details = Object.values(error.errors || {}).map((err) => err.message);
      return res.status(400).json({
        message: 'Event validation failed.',
        details
      });
    }

    if (error && error.code === 11000) {
      return res.status(409).json({ message: 'Duplicate key conflict while creating event.' });
    }

    return sendClientError(res, error);
  }
};

const updateEvent = async (req, res) => {
  try {
    const existing = await Event.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: 'Event not found.' });
    }
    if (existing.eventStatus === EVENT_STATUS.FINALIZED) {
      return res.status(409).json({ message: 'This event has ended. Reopen it before changing its setup.' });
    }

    const nextScoringMode = normalizeScoringMode(
      Object.prototype.hasOwnProperty.call(req.body, 'scoringMode') ? req.body.scoringMode : existing.scoringMode
    );
    const nextEventName = Object.prototype.hasOwnProperty.call(req.body, 'name')
      ? String(req.body.name || '').trim()
      : String(existing.name || '').trim();
    const nextSetCount = Object.prototype.hasOwnProperty.call(req.body, 'setCount')
      ? Number(req.body.setCount || 0)
      : Number(existing.setCount || 0);
    const nextCriteria =
      nextScoringMode === 'sets'
        ? Object.prototype.hasOwnProperty.call(req.body, 'criteria') &&
          Array.isArray(req.body.criteria) &&
          req.body.criteria.length > 0
          ? req.body.criteria.map((item) => ({
              label: item.label || `Set ${req.body.criteria.indexOf(item) + 1}`,
              description:
                item.description ||
                `${String(nextEventName || 'Event').trim()} set ${req.body.criteria.indexOf(item) + 1}`,
              maxScore: Number(item.maxScore) || 25,
              weight: Number(item.weight) || 0
            }))
          : buildSetCriteria({ eventName: nextEventName, setCount: nextSetCount || 5 })
        : Object.prototype.hasOwnProperty.call(req.body, 'criteria')
          ? (req.body.criteria || []).filter((item) => item && item.label && Number(item.weight) > 0)
          : Array.isArray(existing.criteria) && existing.criteria.length > 0
            ? existing.criteria
            : [];

    const nextTabulatorId = Object.prototype.hasOwnProperty.call(req.body, 'tabulatorId')
      ? req.body.tabulatorId || null
      : existing.tabulatorId;

    await validateAssignments({ tabulatorId: nextTabulatorId });

    Object.assign(existing, req.body);
    existing.scoringMode = nextScoringMode;
    existing.sportName = '';
    existing.setCount = nextScoringMode === 'sets' ? nextSetCount || nextCriteria.length || 5 : null;
    existing.criteria = nextCriteria;
    existing.tabulatorId = nextTabulatorId;
    const updated = await existing.save();

    if (['criteria', 'scoringMode', 'setCount'].some((key) => Object.prototype.hasOwnProperty.call(req.body, key))) {
      await recomputeSheetTotals(updated);
    }

    await writeAudit({
      action: 'ADMIN_UPDATED_EVENT',
      actorId: req.user._id,
      eventId: updated._id,
      entityType: 'event',
      entityId: updated._id,
      metadata: { updates: req.body }
    });

    if (Object.prototype.hasOwnProperty.call(req.body, 'tabulatorId')) {
      await writeAudit({
        action: 'EVENT_TABULATOR_ASSIGNED',
        actorId: req.user._id,
        eventId: updated._id,
        entityType: 'event',
        entityId: updated._id,
        metadata: { tabulatorId: updated.tabulatorId }
      });
    }

    return res.json(updated);
  } catch (error) {
    return sendClientError(res, error);
  }
};

// The event goes last: if a step fails, it is still there and deleting it again finishes the job.
// Deductions are stored on the contestants. Audit entries stay.
const deleteEvent = async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) {
    return res.status(404).json({ message: 'Event not found.' });
  }

  const deleted = {};
  const auditDelete = (action) =>
    writeAudit({
      action,
      actorId: req.user._id,
      eventId: event._id,
      entityType: 'event',
      entityId: event._id,
      metadata: { name: event.name, category: event.category, deleted }
    });

  try {
    deleted.scoreSheets = (await ScoreSheet.deleteMany({ eventId: event._id })).deletedCount;
    deleted.sportsMatches = (await SportsMatch.deleteMany({ eventId: event._id })).deletedCount;
    deleted.contestants = (await Contestant.deleteMany({ eventId: event._id })).deletedCount;
    await Event.deleteOne({ _id: event._id });
  } catch (error) {
    await auditDelete('ADMIN_EVENT_DELETE_FAILED');
    throw error;
  }

  await auditDelete('ADMIN_DELETED_EVENT');
  return res.json({ message: 'Event deleted successfully.', deleted });
};

const getEventUnlockStatus = async (req, res) => {
  const state = await computeGatekeeperState(req.params.id);
  if (!state) {
    return res.status(404).json({ message: 'Event not found.' });
  }

  return res.json(state);
};

// Frozen standings for a finalized event, ranked exactly like the live board.
const computeFinalResults = async (event) => {
  const standings = await buildRankings(event._id);
  return standings.map((row) => ({
    contestantId: row.contestantId,
    contestantNumber: row.contestantNumber,
    contestantName: row.contestantName,
    rank: row.liveRank,
    averageScore: row.rawAverageScore,
    totalDeductions: row.deductionPoints,
    finalScore: row.averageScore
  }));
};

// Criteria events need every judge's sheets. Sports events record matches, not sheets, so they
// need at least one result and no bracket match still waiting for one.
const assertReadyToEnd = async (event) => {
  if (event.category === 'Sports Events Category') {
    const matches = await SportsMatch.find({ eventId: event._id }).select('winnerContestantId').lean();
    const unplayed = matches.filter((match) => !match.winnerContestantId).length;
    if (matches.length === unplayed) {
      throw new HttpError(400, "Can't end the event yet: no match results are recorded.");
    }
    if (unplayed > 0) {
      throw new HttpError(
        400,
        `Can't end the event yet: ${unplayed} bracket ${unplayed === 1 ? 'match has' : 'matches have'} no result.`
      );
    }
    return;
  }

  const judges = await ScoreSheet.distinct('physicalJudgeName', { eventId: event._id });
  if (judges.length < event.requiredTalliers) {
    throw new HttpError(
      400,
      `Can't end the event yet: ${judges.length} of ${event.requiredTalliers} judges have scores recorded.`
    );
  }
};

// Every eventStatus change goes through here, so finalizing always freezes results
// and reopening always clears them. Throws HttpError for moves the table doesn't allow.
const changeEventStatus = async (event, nextStatus, actorId) => {
  const previousStatus = event.eventStatus || EVENT_STATUS.SCHEDULED;
  if (!canTransition(previousStatus, nextStatus)) {
    throw new HttpError(409, `Can't move an event from ${previousStatus} to ${nextStatus}.`);
  }

  if (nextStatus === EVENT_STATUS.FINALIZED) {
    await assertReadyToEnd(event);
    event.finalResults = await computeFinalResults(event);
    event.finalizedAt = new Date();
    event.finalizedBy = actorId;
  } else if (previousStatus === EVENT_STATUS.FINALIZED) {
    event.finalResults = [];
    event.finalizedAt = null;
    event.finalizedBy = null;
  }

  event.eventStatus = nextStatus;
  await event.save();

  await writeAudit({
    action: `EVENT_${nextStatus.toUpperCase()}`,
    actorId,
    eventId: event._id,
    entityType: 'event',
    entityId: event._id,
    metadata: {
      eventName: event.name,
      previousStatus,
      newStatus: nextStatus,
      finalResultsCount: event.finalResults.length
    }
  });

  return event;
};

const patchEventStatus = async (req, res) => {
  const event = await Event.findById(req.params.eventId);
  if (!event) {
    return res.status(404).json({ message: 'Event not found.' });
  }

  await changeEventStatus(event, req.body.eventStatus, req.user?._id);

  return res.status(200).json({
    message: `Event status updated to ${event.eventStatus}`,
    event: {
      _id: event._id,
      name: event.name,
      eventStatus: event.eventStatus,
      finalizedAt: event.finalizedAt,
      finalResults: event.finalResults
    }
  });
};

module.exports = {
  computeGatekeeperState,
  getEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
  getEventUnlockStatus,
  patchEventStatus,
  changeEventStatus
};
