
const express = require("express");
const axios = require("axios");

const router = express.Router();


// Test WhatsApp Cloud API
router.get("/send-test", async (req, res) => {
  try {
    const { to } = req.query;

    if (!to || !/^\d{10,15}$/.test(to)) {
      return res.status(400).json({
        success: false,
        message: "Provide recipient number with country code, without +",
        example: "/api/whatsapp/send-test?to=919876543210"
      });
    }

    const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
    const accessToken = process.env.WA_ACCESS_TOKEN;
    const version = process.env.WA_GRAPH_VERSION || "v26.0";

    if (!phoneNumberId || !accessToken) {
      return res.status(500).json({
        success: false,
        message: "WhatsApp API environment variables are missing"
      });
    }

    const response = await axios.post(
      `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: {
          name: "hello_world",
          language: {
            code: "en_US"
          }
        }
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        timeout: 20000
      }
    );

    return res.status(200).json({
      success: true,
      message: "WhatsApp message accepted by Meta",
      data: response.data
    });

  } catch (error) {
    console.error(
      "WhatsApp API error:",
      error.response?.data || error.message
    );

    return res.status(error.response?.status || 500).json({
      success: false,
      message: "WhatsApp message failed",
      error: error.response?.data?.error?.message || error.message
    });
  }
});

module.exports = router;
