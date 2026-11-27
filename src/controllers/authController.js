const authService = require('../services/auth/authService');
const User = require('../models/User');

const register = async (req, res, next) => {
  try {
    const result = await authService.registerUser(req.body, req.user);
    res.status(201).json({
      success: true,
      message: result.message || 'User registered successfully',
      data: result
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
    res.status(200).json({
      success: true,
      message: 'User account approved and activated successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const rejectUser = async (req, res, next) => {
  try {
    const result = await authService.rejectUser(req.params.id, req.user._id);
    res.status(200).json({
      success: true,
      message: 'User account registration rejected',
      data: result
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

