const express = require('express');
const router = express.Router();
const { getApprovedUsersByRole, assignTabulatorToEvent } = require('../controllers/assignmentController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { validateBody } = require('../middleware/validate');
const schemas = require('../validation/schemas');

router.get('/users', authenticate, authorize('admin', 'tabulator'), getApprovedUsersByRole);
router.put(
  '/events/:eventId/tabulator',
  authenticate,
  authorize('admin'),
  validateBody(schemas.assignTabulator),
  assignTabulatorToEvent
);

module.exports = router;
