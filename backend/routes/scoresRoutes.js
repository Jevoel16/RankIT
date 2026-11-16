const express = require('express');
const router = express.Router();
const { authenticate, authorize, authorizeEventAssignment } = require('../middleware/authMiddleware');
const { validateBody } = require('../middleware/validate');
const schemas = require('../validation/schemas');
const {
  recordOfflineScore,
  getEventScores,
  getMasterEventResults,
  generateSportsTop4Pairings
} = require('../controllers/scoresController');

router.post(
  '/record',
  authenticate,
  authorize('tabulator'),
  validateBody(schemas.recordScore),
  authorizeEventAssignment({ eventIdSource: 'body', allowedAssignedRoles: ['tabulator'] }),
  recordOfflineScore
);
router.get(
  '/event/:id',
  authenticate,
  authorize('admin', 'tabulator', 'grievance'),
  authorizeEventAssignment({
    eventIdSource: 'params',
    allowAdminRoles: ['admin', 'grievance'],
    allowedAssignedRoles: ['tabulator']
  }),
  getEventScores
);
router.get(
  '/master/:eventId',
  authenticate,
  authorize('admin', 'tabulator', 'grievance'),
  authorizeEventAssignment({
    eventIdSource: 'params',
    allowAdminRoles: ['admin', 'grievance'],
    allowedAssignedRoles: ['tabulator']
  }),
  getMasterEventResults
);
router.post(
  '/sports/:eventId/top4-pairings',
  authenticate,
  authorize('admin', 'tabulator'),
  authorizeEventAssignment({
    eventIdSource: 'params',
    allowAdminRoles: ['admin'],
    allowedAssignedRoles: ['tabulator']
  }),
  generateSportsTop4Pairings
);

module.exports = router;
