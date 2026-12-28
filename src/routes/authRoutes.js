const express = require("express");
const authController = require("../controllers/authController");
const { authenticate } = require("../middleware/authMiddleware");

const {
  register,
  login,
  logout,
  getMe,
  changePassword,
} = require("../controllers/authController");

const router = express.Router();


router.get("/me", authenticate, authController.getMe);

console.log("authenticate:", typeof authenticate);
console.log("getMe:", typeof getMe);

router.post(
  "/change-password",
  authenticate,
  changePassword
);

router.post("/register", register);
router.post("/login", login);
router.post("/logout", logout);

module.exports = router;