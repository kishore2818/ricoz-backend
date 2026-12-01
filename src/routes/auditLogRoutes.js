const express = require('express');
const router = express.Router();
const auditLogController = require('../controllers/auditLogController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);
router.use(authorize('Admin', 'Reviewer'));

router.get('/', auditLogController.getAuditLogs);
router.get('/stats', auditLogController.getAuditStats);

module.exports = router;
