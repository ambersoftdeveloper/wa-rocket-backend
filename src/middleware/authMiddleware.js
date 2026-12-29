
const jwt = require("jsonwebtoken");

const authenticate = (req, res, next) => {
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

    req.user = decoded;

    console.log("Authentication successful:", decoded.id);

    next();

  } catch (error) {
    console.error("JWT verification failed:", error.message);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};

module.exports = { authenticate };
