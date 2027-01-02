
const express = require("express");
const router = express.Router();

const {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  changeUserPassword,
  updateUserSubscription,
} = require("../controllers/userController");

const authMiddleware = require("../middleware/authMiddleware");

const authenticate = authMiddleware.authenticate;

console.log("FINAL USER ROUTE CHECK:", {
  getUsers: typeof getUsers,
  createUser: typeof createUser,
  updateUser: typeof updateUser,
  deleteUser: typeof deleteUser,
  authenticate: typeof authenticate,
});

// User management (including credit editing) is administrator-only.
const db = require("../config/database");
router.use(authenticate, async (req,res,next) => {
  try {
    const [[user]] = await db.query("SELECT is_admin FROM users WHERE id=?", [req.user.id]);
    if (!user || Number(user.is_admin) !== 1) return res.status(403).json({success:false,message:"Administrator access required"});
    next();
  } catch (e) { next(e); }
});
router.get("/", getUsers);
router.post("/", createUser);
router.put("/:id", updateUser);
router.put("/:id/subscription", updateUserSubscription);
router.delete("/:id", deleteUser);
router.put(
  "/:id/change-password",
  changeUserPassword
);



module.exports = router;
