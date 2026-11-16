const Audit = require('../models/Audit');
const { listLimit } = require('../utils/listLimit');

const getAudits = async (req, res) => {
  const filter = {};
  if (typeof req.query.eventId === 'string' && req.query.eventId) {
    filter.eventId = req.query.eventId;
  }

  const { limit, skip } = listLimit(req.query, { fallback: 500, max: 1000 });
  const logs = await Audit.find(filter)
    .populate('actorId', 'username role')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  return res.json(logs);
};

const getAuditById = async (req, res) => {
  const log = await Audit.findById(req.params.id).populate('actorId', 'username role');

  if (!log) {
    return res.status(404).json({ message: 'Audit log not found.' });
  }

  return res.json(log);
};

module.exports = {
  getAudits,
  getAuditById
};
