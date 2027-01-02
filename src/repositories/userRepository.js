const db = require("../config/database");

const findByEmail = async (email) => {
  const [rows] = await db.execute(
    "SELECT * FROM users WHERE email = ? LIMIT 1",
    [email]
  );

  return rows[0] || null;
};

const createUser = async (name, email, password) => {
  const [result] = await db.execute(
    "INSERT INTO users (name, email, password, subscription_start_at, subscription_end_at) VALUES (?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY))",
    [name, email, password]
  );

  return result.insertId;
};

module.exports = {
  findByEmail,
  createUser,
};