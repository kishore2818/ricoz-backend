const authService = require('../services/auth/authService');
const User = require('../models/User');
const { logAudit } = require('../utils/auditLogger');
const emailService = require('../services/email/emailService');

const register = async (req, res, next) => {
  try {
    const result = await authService.registerUser(req.body, req.user);

    await logAudit({
      userId: req.user ? req.user._id : result.user.id,
      action: req.user ? 'CREATE' : 'REGISTER',
      entityType: 'User',
      entityId: result.user.id,
      correctedValue: {
        name: result.user.name,
        email: result.user.email,
        role: result.user.role,
        approvalStatus: result.user.approvalStatus
      },
      reason: req.user
        ? `Admin ${req.user.name} created ${result.user.role} account`
        : `Public registration submitted for ${result.user.role} role`,
      req
    });

    let notification = null;
    if (result.requiresApproval) {
      const admins = await User.find({ role: 'Admin', isActive: true }).select('email');
      const adminEmails = admins.map((a) => a.email).filter(Boolean);
      notification = await emailService.sendAdminNewRegistrationAlert({
        applicant: result.user,
        adminEmails
      });
    }

    res.status(201).json({
      success: true,
      message: result.message || 'User registered successfully',
      data: {
        ...result,
        notification
      }
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const result = await authService.loginUser(req.body);
    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const getMe = async (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      user: req.user
    }
  });
};

const getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      data: users
    });
  } catch (error) {
    next(error);
  }
};

const approveUser = async (req, res, next) => {
  try {
    const result = await authService.approveUser(req.params.id, req.user._id);

    await logAudit({
      userId: req.user._id,
      action: 'APPROVE',
      entityType: 'User',
      entityId: result.id,
      originalValue: { approvalStatus: 'Pending' },
      correctedValue: { approvalStatus: 'Approved', role: result.role, email: result.email },
      fieldName: 'approvalStatus',
      reason: `Administrator ${req.user.name} approved ${result.role} access for ${result.email}`,
      req
    });

    const notification = await emailService.sendUserApprovalEmail({
      user: result,
      approvedByName: req.user.name
    });

    res.status(200).json({
      success: true,
      message: 'User account approved and activated successfully',
      data: {
        ...result,
        notification
      }
    });
  } catch (error) {
    next(error);
  }
};

const rejectUser = async (req, res, next) => {
  try {
    const result = await authService.rejectUser(req.params.id, req.user._id);

    await logAudit({
      userId: req.user._id,
      action: 'REJECT',
      entityType: 'User',
      entityId: result.id,
      originalValue: { approvalStatus: 'Pending' },
      correctedValue: { approvalStatus: 'Rejected', role: result.role, email: result.email },
      fieldName: 'approvalStatus',
      reason: `Administrator ${req.user.name} rejected ${result.role} access for ${result.email}`,
      req
    });

    const notification = await emailService.sendUserRejectionEmail({
      user: result,
      rejectedByName: req.user.name
    });

    res.status(200).json({
      success: true,
      message: 'User account registration rejected',
      data: {
        ...result,
        notification
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  getAllUsers,
  approveUser,
  rejectUser
};
