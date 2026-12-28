const db = require("../config/database");

class User {
  static async findById(id) {
    const [rows] = await db.query(
      "SELECT * FROM users WHERE id = ? LIMIT 1",
      [id]
    );

    return rows[0] || null;
  }

  static async findByEmail(email) {
    const [rows] = await db.query(
      "SELECT * FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    return rows[0] || null;
  }

  static async updatePassword(id, password) {
    const [result] = await db.query(
      "UPDATE users SET password = ? WHERE id = ?",
      [password, id]
    );

    return result.affectedRows > 0;
  }
}

module.exports = User;