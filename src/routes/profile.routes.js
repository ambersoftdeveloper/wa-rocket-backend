const express = require("express");
const router = express.Router();

const db = require("../config/database");
const { authenticate } = require("../middleware/authMiddleware");

router.put("/profile", authenticate, async (req, res) => {
    try {
        const userId = req.user.id;

        const {
            name,
            email,
            phone,
            company,
            designation,
            address,
            city,
            pin
        } = req.body;

        if (
            typeof name !== "string" || !name.trim() ||
            typeof email !== "string" || !email.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Name and email are required"
            });
        }

        await db.execute(
            `UPDATE users SET
                name = ?,
                email = ?,
                phone = ?,
                company = ?,
                designation = ?
             WHERE id = ?`,
            [
                name.trim(),
                email.trim(),
                phone ?? "",
                company ?? "",
                designation ?? "",
                userId
            ]
        );

        const [rows] = await db.execute(
            `SELECT id, name, email, phone, company, designation, address, city, pin
             FROM users WHERE id = ?`,
            [userId]
        );

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            data: rows[0]
        });

    } catch (error) {
        console.error("Profile update error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update profile"
        });
    }
});

module.exports = router;