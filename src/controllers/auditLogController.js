const AuditLog = require('../models/AuditLog');

const getAuditLogs = async (req, res, next) => {
  try {
    const { action, entityType, search, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (action && action !== 'ALL') {
      filter.action = action;
    }
    if (entityType && entityType !== 'ALL') {
      filter.entityType = entityType;
    }
    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ reason: regex }, { fieldName: regex }, { ipAddress: regex }];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('userId', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      AuditLog.countDocuments(filter)
    ]);

    res.status(200).json({
      success: true,
      data: logs,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    next(error);
  }
};

const getAuditStats = async (req, res, next) => {
  try {
    const [totalEvents, approvals, rejections, reportAndExtractEvents] = await Promise.all([
      AuditLog.countDocuments(),
      AuditLog.countDocuments({ action: 'APPROVE' }),
      AuditLog.countDocuments({ action: 'REJECT' }),
      AuditLog.countDocuments({ action: { $in: ['EXTRACT', 'GENERATE_REPORT', 'REGISTER'] } })
    ]);

    res.status(200).json({
      success: true,
      data: {
        totalEvents,
        approvals,
        rejections,
        reportAndExtractEvents
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAuditLogs,
  getAuditStats
};
