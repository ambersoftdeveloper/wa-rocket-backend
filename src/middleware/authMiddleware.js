
const jwt = require("jsonwebtoken");

const authenticate = (req, res, next) => {
  const token = req.cookies?.access_token;
  console.log(access_token);
  console.log(token);
  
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
