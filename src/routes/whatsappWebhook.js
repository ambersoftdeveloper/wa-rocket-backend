
const express = require("express");
const crypto = require("crypto");

const router = express.Router();
const whatsappService = require("../services/whatsappEmbeddedSignupService");

// Meta webhook verification (GET)
router.get("/", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    token === process.env.WA_WEBHOOK_VERIFY_TOKEN
  ) {
    console.log("WhatsApp webhook verified successfully");
    return res.status(200).type("text/plain").send(challenge);
  }

  console.log("WhatsApp webhook verification failed");
  return res.sendStatus(403);
});

// Meta webhook notifications (POST)
router.post("/", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    const appSecret = process.env.WA_META_APP_SECRET || process.env.META_APP_SECRET;
    const signature = req.get("X-Hub-Signature-256");

    if (!appSecret || !signature || !Buffer.isBuffer(req.body)) {
      return res.sendStatus(401);
    }

    const expected =
      "sha256=" +
      crypto
        .createHmac("sha256", appSecret)
        .update(req.body)
        .digest("hex");

    const receivedBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);

    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
    ) {
      console.log("Invalid WhatsApp webhook signature");
      return res.sendStatus(401);
    }

    const payload = JSON.parse(req.body.toString("utf8"));

    const entryCount = Array.isArray(payload.entry) ? payload.entry.length : 0;
    console.log("WhatsApp webhook received:", { entryCount });

    await whatsappService.processStatusWebhook(payload);

    return res.sendStatus(200);

  } catch (error) {
    console.error("WhatsApp webhook error:", error);
    return res.sendStatus(500);
  }
});

module.exports = router;
