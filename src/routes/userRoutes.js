
const express = require("express");
const router = express.Router();

const {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  changeUserPassword,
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

router.get("/", authenticate, getUsers);
router.post("/", authenticate, createUser);
router.put("/:id", authenticate, updateUser);
router.delete("/:id", authenticate, deleteUser);
router.put(
  "/:id/change-password",
  authenticate,
  changeUserPassword
);



module.exports = router;
