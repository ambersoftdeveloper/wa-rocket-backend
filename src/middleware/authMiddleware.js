
const jwt = require("jsonwebtoken");
const db = require("../config/database");

const authenticate = async (req, res, next) => {
  const token = req.cookies?.access_token;

  console.log(
    "Access token:",
    token ? "Received" : "Missing"
  );

  if (!token) {
    console.log("Authentication failed: access_token cookie missing");

    return res.status(401).json({
      success: false,
      message: "Session expired",
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const [rows] = await db.query("SELECT is_admin, subscription_end_at FROM users WHERE id=? AND status=1 LIMIT 1", [decoded.id]);
    if (!rows.length) return res.status(401).json({success:false,message:"Session expired"});
    if (!Number(rows[0].is_admin) && rows[0].subscription_end_at && new Date(rows[0].subscription_end_at).getTime() <= Date.now()) {
      return res.status(403).json({success:false,code:"SUBSCRIPTION_EXPIRED",message:"Your subscription has expired. Please contact support to renew."});
    }
    req.user = decoded;
    next();

  } catch (error) {
    console.error("Authentication failed:", error.message);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};

module.exports = { authenticate };
