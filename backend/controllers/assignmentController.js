const Event = require('../models/Event');
const User = require('../models/User');
const Audit = require('../models/Audit');
const { sendClientError } = require('../utils/httpErrors');

const writeAudit = async ({ action, actorId, eventId, entityType, entityId, metadata }) => {
  try {
    await Audit.create({ action, actorId, eventId, entityType, entityId, metadata });
  } catch (_error) {
    // Logging failures should not block core endpoints.
  }
};

const getApprovedUsersByRole = async (req, res) => {
  const role = String(req.query.role || '').trim();
  if (role !== 'tabulator') {
    return res.status(400).json({ message: 'role query must be tabulator.' });
  }

  const users = await User.find({
    role,
    disabled: { $ne: true }
  })
    .select('_id username role')
    .sort({ username: 1 });

  return res.json(users);
};

const assignTabulatorToEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const { tabulatorId } = req.body;

    if (!tabulatorId) {
      return res.status(400).json({ message: 'tabulatorId is required.' });
    }

    const [event, tabulator] = await Promise.all([
      Event.findById(eventId),
      User.findOne({ _id: tabulatorId, role: 'tabulator', disabled: { $ne: true } })
    ]);

    if (!event) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    if (!tabulator) {
      return res.status(404).json({ message: 'Approved tabulator not found.' });
    }

    event.tabulatorId = tabulator._id;
    await event.save();

    await writeAudit({
      action: 'EVENT_TABULATOR_ASSIGNED',
      actorId: req.user._id,
      eventId: event._id,
      entityType: 'event',
      entityId: event._id,
      metadata: {
        eventName: event.name,
        tabulatorId: tabulator._id,
        tabulatorUsername: tabulator.username
      }
    });

    return res.json(event);
  } catch (error) {
    return sendClientError(res, error);
  }
};

module.exports = {
  getApprovedUsersByRole,
  assignTabulatorToEvent
};
