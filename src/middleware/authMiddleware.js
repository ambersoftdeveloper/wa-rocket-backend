
const jwt = require("jsonwebtoken");

const authenticate = (req, res, next) => {
  console.log("Cookies received:", Object.keys(req.cookies || {}));

  const token = req.cookies?.access_token;

  console.log("Access token:", token ? "Received" : "Missing");

  if (!token) {
    console.log("Authentication failed: access_token cookie missing");

    return res.status(401).json({
      success: false,
      message: "Session expired",
    });
  }

  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is missing");
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    req.user = decoded;

    console.log("Authentication successful. User ID:", decoded.id);

    next();
  } catch (error) {
    console.log("JWT verification failed:", error.message);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};

module.exports = { authenticate };
