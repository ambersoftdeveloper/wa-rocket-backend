const bcrypt = require("bcryptjs");
const User = require("../models/User");
const authService = require("../services/authService");
const db = require("../config/database");

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/",
};

// Change Password

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Both passwords are required",
      });
    }

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      newPassword.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid password",
      });
    }

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isMatch = await bcrypt.compare(
      currentPassword,
      user.password
    );

    if (!isMatch) {
      return res.status(422).json({
        success: false,
        message: "Current password is incorrect",
      });
    }

    const isSamePassword = await bcrypt.compare(
      newPassword,
      user.password
    );

    if (isSamePassword) {
      return res.status(400).json({
        success: false,
        message: "New password must be different",
      });
    }

    const hashedPassword = await bcrypt.hash(
      newPassword,
      12
    );

    await User.updatePassword(user.id, hashedPassword);

    return res.status(200).json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    console.error("Change password error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Registration
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Valid details and an 8-character password are required",
      });
    }

    const userId = await authService.register(
      name,
      email,
      password
    );

    if (!userId) {
      return res.status(409).json({
        success: false,
        message: "Email already registered",
      });
    }

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
    });
  } catch (error) {
    next(error);
  }
};

// Login
const login = async (req, res, next) => {
  try {
    const { email, password, keepLoggedIn } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const result = await authService.login(
      email,
      password,
      keepLoggedIn === true
    );

    if (!result) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    res.cookie("access_token", result.token, {
      ...cookieOptions,
      ...(keepLoggedIn === true && {
        maxAge: 7 * 24 * 60 * 60 * 1000,
      }),
    });

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: result.user,
    });
  } catch (error) {
    console.error("LOGIN ERROR:", error);

    if (error.code === 'SUBSCRIPTION_EXPIRED') return res.status(403).json({success:false,code:'SUBSCRIPTION_EXPIRED',message:error.message});
    return res.status(500).json({
      success: false,
      message: "Login failed. Check backend logs."
    });
  }
};

// Logout
const logout = (req, res) => {
  res.clearCookie("access_token", cookieOptions);

  return res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
};

const getMe = async (req, res) => {
  try {
    const userId = req.user.id;

    const [users] = await db.query(
      `SELECT id, name, email, phone, company, designation, is_admin AS isAdmin, api_key as apiKey, subscription_start_at AS subscriptionStartAt, subscription_end_at AS subscriptionEndAt, CASE WHEN is_admin=1 THEN NULL ELSE GREATEST(0, CEIL(TIMESTAMPDIFF(SECOND,NOW(),subscription_end_at)/86400)) END AS subscriptionDaysRemaining
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.json({
      success: true,
      data: users[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = { register, login, logout, changePassword, getMe };