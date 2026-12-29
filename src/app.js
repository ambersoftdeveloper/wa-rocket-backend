
const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");

const app = express();

app.use(cors({
  origin: process.env.FRONTEND_URL,
  credentials: true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Routes
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const profileRoutes = require("./routes/profile.routes");
const whatsappWebhook = require("./routes/whatsappWebhook");
const whatsappTestRoutes = require("./routes/whatsappTestRoutes");


app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api", profileRoutes);
// WhatsApp webhook must be mounted before express.json()
app.use("/api/callback", whatsappWebhook);
app.use("/api/whatsapp", whatsappTestRoutes);

module.exports = app;
