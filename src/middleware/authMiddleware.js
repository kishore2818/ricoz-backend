const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');

const isUserApproved = (user) => {
  const isLegacyOrAdmin = user.role === 'Admin' || (user.isApproved === undefined && !user.approvalStatus);
  const approvedFlag = user.isApproved ?? isLegacyOrAdmin;
  const status = user.approvalStatus || (approvedFlag ? 'Approved' : 'Pending');
  return Boolean(approvedFlag && status === 'Approved');
};

const protect = async (req, res, next) => {
  try {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied: No token provided'
      });
    }

    const decoded = jwt.verify(token, config.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');

    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Session invalid or user account deactivated'
      });
    }

    if (!isUserApproved(user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Account is pending Administrator approval or has been rejected'
      });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
      error: error.message
    });
  }
};

/**
 * Optional authentication: populates req.user if a valid Bearer token is provided,
 * but allows unauthenticated requests to proceed (used on /register).
 */
const optionalProtect = async (req, res, next) => {
  try {
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      const token = req.headers.authorization.split(' ')[1];
      if (token) {
        const decoded = jwt.verify(token, config.JWT_SECRET);
        const user = await User.findById(decoded.id).select('-password');
        if (user && user.isActive && isUserApproved(user)) {
          req.user = user;
        }
      }
    }
  } catch (_) {
    // Ignore invalid/expired optional tokens and proceed as unauthenticated
  }
  next();
};

module.exports = { protect, optionalProtect };
