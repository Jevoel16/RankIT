const {
  COOKIE_NAME,
  verifySessionToken,
  clearSessionCookie,
  setSessionCookie,
  signSessionToken,
  shouldRefresh
} = require('../utils/authCookie');
const User = require('../models/User');
const { isActive } = User;
const Event = require('../models/Event');

// Only a single string id counts: repeated query params arrive as arrays, and Mongoose would
// match any of them, letting a caller pair their own event with someone else's.
const singleId = (value) => (typeof value === 'string' && value ? value : null);

const resolveEventId = (req, source) => {
  if (source === 'params') {
    return singleId(req.params.eventId || req.params.id);
  }

  if (source === 'query') {
    return singleId(req.query.eventId) || singleId(req.query.id);
  }

  return singleId(req.body.eventId) || singleId(req.body.id);
};

const authenticate = async (req, res, next) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];

    if (!token) {
      return res.status(401).json({ message: 'Not signed in.' });
    }

    const payload = verifySessionToken(token);
    const user = await User.findById(payload.userId);

    // A password, role or status change bumps tokenVersion and revokes older sessions.
    if (!isActive(user) || (user.tokenVersion || 0) !== (payload.tv || 0)) {
      clearSessionCookie(res);
      return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    }

    // Sliding idle window: active users get a fresh token; idle ones expire after IDLE_SECONDS.
    if (shouldRefresh(payload)) setSessionCookie(res, signSessionToken(user, payload.st || payload.iat));

    // Keep the hash off req.user; nothing downstream needs it.
    const plain = user.toObject();
    delete plain.password;
    req.user = plain;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Unauthorized request.' });
  }
};

// Roles are exact: superadmin only reaches its own recovery routes, never admin ones.
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized request.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions.' });
    }

    next();
  };
};

const authorizeEventAssignment = ({
  eventIdSource = 'params',
  allowAdminRoles = ['admin'],
  allowedAssignedRoles = ['tabulator']
} = {}) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized request.' });
      }

      if (allowAdminRoles.includes(req.user.role)) {
        return next();
      }

      if (!allowedAssignedRoles.includes(req.user.role)) {
        return res.status(403).json({ message: 'Forbidden: insufficient permissions.' });
      }

      const eventId = resolveEventId(req, eventIdSource);
      if (!eventId) {
        return res.status(400).json({ message: 'eventId is required for assignment validation.' });
      }

      const event = await Event.findById(eventId).select('tabulatorId assignedTallierIds');
      if (!event) {
        return res.status(404).json({ message: 'Event not found.' });
      }

      const userId = req.user._id.toString();
      const isAssignedTabulator =
        req.user.role === 'tabulator' && event.tabulatorId && event.tabulatorId.toString() === userId;
      if (!isAssignedTabulator) {
        return res.status(403).json({ message: 'Forbidden: not assigned to this event.' });
      }

      req.eventAccess = { eventId, event };
      return next();
    } catch (error) {
      return next(error);
    }
  };
};

module.exports = {
  authenticate,
  authorize,
  authorizeEventAssignment
};
