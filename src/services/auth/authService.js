const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const config = require('../../config/env');

const generateToken = (id) => {
  return jwt.sign({ id }, config.JWT_SECRET, {
    expiresIn: config.JWT_EXPIRES_IN
  });
};

const registerUser = async ({ name, email, password, role, department }, creatorUser = null) => {
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    const error = new Error('User already exists with this email');
    error.statusCode = 409;
    throw error;
  }

  // If created by an authenticated Admin, immediately approve.
  // Public sign-ups for Analyst and Reviewer require Admin approval.
  const isAdminCreator = creatorUser && creatorUser.role === 'Admin';
  const targetRole = role || 'Analyst';
  
  // Public registrations always start as Pending approval
  const isApproved = isAdminCreator;
  const approvalStatus = isAdminCreator ? 'Approved' : 'Pending';

  const user = await User.create({
    name,
    email,
    password,
    role: targetRole,
    department: department || 'Private Equity Investment & IR',
    isApproved,
    approvalStatus,
    approvedBy: isAdminCreator ? creatorUser._id : undefined,
    approvedAt: isAdminCreator ? new Date() : undefined
  });

  // Only return an active JWT token if the user is already approved
  const token = isApproved ? generateToken(user._id) : null;

  return {
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      isApproved: user.isApproved,
      approvalStatus: user.approvalStatus
    },
    token,
    requiresApproval: !isApproved,
    message: isApproved
      ? 'User created successfully'
      : 'Account registration submitted. An Executive Administrator must verify and approve your account before access is activated.'
  };
};

const loginUser = async ({ email, password }) => {
  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }

  if (!user.isActive) {
    const error = new Error('Account deactivated. Contact system administrator.');
    error.statusCode = 403;
    throw error;
  }

  // Admin approval check:
  // Default legacy/seed accounts without approvalStatus are treated as approved.
  const isLegacyOrAdmin = user.role === 'Admin' || (user.isApproved === undefined && !user.approvalStatus);
  const isApproved = user.isApproved ?? isLegacyOrAdmin;
  const status = user.approvalStatus || (isApproved ? 'Approved' : 'Pending');

  if (!isApproved || status === 'Pending') {
    const error = new Error('Your account is pending Administrator approval. Access will be activated once an Executive Administrator verifies and approves your registration.');
    error.statusCode = 403;
    error.approvalPending = true;
    throw error;
  }

  if (status === 'Rejected') {
    const error = new Error('Your account request has been rejected by an Administrator.');
    error.statusCode = 403;
    throw error;
  }

  const token = generateToken(user._id);

  return {
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      isApproved: user.isApproved,
      approvalStatus: user.approvalStatus
    },
    token
  };
};

const approveUser = async (userId, adminId) => {
  const user = await User.findById(userId);
  if (!user) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }
  user.isApproved = true;
  user.approvalStatus = 'Approved';
  user.isActive = true;
  user.approvedBy = adminId;
  user.approvedAt = new Date();
  await user.save();
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    isApproved: user.isApproved,
    approvalStatus: user.approvalStatus,
    approvedAt: user.approvedAt
  };
};

const rejectUser = async (userId, adminId) => {
  const user = await User.findById(userId);
  if (!user) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }
  user.isApproved = false;
  user.approvalStatus = 'Rejected';
  user.approvedBy = adminId;
  user.approvedAt = new Date();
  await user.save();
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    isApproved: user.isApproved,
    approvalStatus: user.approvalStatus,
    approvedAt: user.approvedAt
  };
};

module.exports = {
  registerUser,
  loginUser,
  approveUser,
  rejectUser,
  generateToken
};

