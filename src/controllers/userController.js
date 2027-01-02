const db = require("../config/database");
const bcrypt = require("bcryptjs");

// Get all users
exports.getUsers = async (req, res) => {
  try {
    const [users] = await db.query(`
      SELECT id, name, email, phone, company,
             designation, status, address, city, pin, is_admin AS isAdmin, subscription_end_at AS subscriptionEndAt
      FROM users
      ORDER BY id DESC
    `);

    return res.status(200).json({
      success: true,
      data: users,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Create user
exports.createUser = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      company,
      designation,
      address,
      city,
      pin,
      isAdmin,
      password,
      status = 1,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      `INSERT INTO users
       (name, email, phone, company, designation, password, status, address, city, pin, is_admin, api_key, credits, subscription_start_at, subscription_end_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY))`,
      [
        name,
        email,
        phone || null,
        company || null,
        designation || null,
        hashedPassword,
        status,
        address || null,
        city || null,
        pin || null,
        Number(isAdmin) === 1 ? 1 : 0,
        null,
        0,
      ]
    );

    await db.query("INSERT IGNORE INTO wallet_accounts (owner_type, owner_id, balance) VALUES ('user', ?, 0.00)", [result.insertId]);

    return res.status(201).json({
      success: true,
      message: "User created successfully",
      id: result.insertId,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Update user
exports.updateUser = async (req, res) => {
  try {
    const { id } = req.params;

    const {
      name,
      email,
      phone,
      company,
      designation,
      status,
      address,
      city,
      pin,
      isAdmin,
    } = req.body;

    await db.query(
      `UPDATE users SET
       name = ?,
       email = ?,
       phone = ?,
       company = ?,
       designation = ?,
       status = ?,
       address = ?,
       city = ?,
       pin = ?,
       is_admin = ?
       WHERE id = ?`,
      [
        name,
        email,
        phone || null,
        company || null,
        designation || null,
        status,
        address,
        city,
        pin,
        Number(isAdmin) === 1 ? 1 : 0,
        id,
      ]
    );

    return res.json({
      success: true,
      message: "User updated successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Delete user
exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    await db.query(
      "DELETE FROM users WHERE id = ?",
      [id]
    );

    return res.json({
      success: true,
      message: "User deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


// Admin changes another user's password
exports.changeUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;

    // Validate password
    if (!password || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters",
      });
    }

    // Check whether user exists
    const [users] = await db.query(
      "SELECT id FROM users WHERE id = ?",
      [id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Update password
    await db.query(
      "UPDATE users SET password = ? WHERE id = ?",
      [hashedPassword, id]
    );

    return res.json({
      success: true,
      message: "Password changed successfully",
    });

  } catch (error) {
    console.error("Change password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to change password",
    });
  }
};


// Admin updates a user's subscription expiry date.
exports.updateUserSubscription = async (req, res) => {
  try {
    const { id } = req.params;
    const { expiryDate } = req.body;
    if (typeof expiryDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
      return res.status(400).json({ success: false, message: "A valid expiry date (YYYY-MM-DD) is required." });
    }
    const parsed = new Date(`${expiryDate}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== expiryDate) {
      return res.status(400).json({ success: false, message: "Invalid expiry date." });
    }
    const [result] = await db.query(
      "UPDATE users SET subscription_end_at = CONCAT(?, ' 23:59:59') WHERE id = ?",
      [expiryDate, id]
    );
    if (!result.affectedRows) return res.status(404).json({ success: false, message: "User not found." });
    return res.json({ success: true, message: "Subscription expiry date updated successfully." });
  } catch (error) {
    console.error("Update subscription expiry error:", error);
    return res.status(500).json({ success: false, message: "Unable to update subscription expiry date." });
  }
};
