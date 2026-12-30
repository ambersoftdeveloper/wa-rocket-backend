const express = require('express');
const axios = require('axios');
const db = require('../config/database');
const { encryptToken } = require('../utils/tokenCrypto');
const { authenticate } = require('../middleware/authMiddleware');
const service = require('../services/whatsappEmbeddedSignupService');
const router = express.Router();

// TEMPORARY: register a Meta test sender without Render Shell.
// Disable META_TEST_REGISTRATION_ENABLED after successful registration and remove this route.
router.post('/test-account/register', authenticate, async (req, res) => {
  if (process.env.META_TEST_REGISTRATION_ENABLED !== 'true') {
    return res.status(404).json({ success: false, message: 'Not found' });
  }

  try {
    const userId = Number(req.user?.id);
    const {
      wabaId,
      phoneNumberId,
      displayPhoneNumber = '',
      accessToken,
      businessId = null,
    } = req.body || {};

    if (!Number.isSafeInteger(userId) || userId < 1) {
      return res.status(401).json({ success: false, message: 'Invalid authenticated user' });
    }
    if (!/^\d+$/.test(String(wabaId || '')) || !/^\d+$/.test(String(phoneNumberId || ''))) {
      return res.status(400).json({ success: false, message: 'Valid wabaId and phoneNumberId are required' });
    }
    if (typeof accessToken !== 'string' || !accessToken.trim()) {
      return res.status(400).json({ success: false, message: 'accessToken is required' });
    }
    if (businessId !== null && businessId !== '' && !/^\d+$/.test(String(businessId))) {
      return res.status(400).json({ success: false, message: 'businessId must contain digits only' });
    }

    const version = process.env.WA_GRAPH_VERSION || 'v26.0';
    const token = accessToken.trim();
    const metaResponse = await axios.get(
      `https://graph.facebook.com/${version}/${phoneNumberId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        params: { fields: 'id,display_phone_number,verified_name,quality_rating' },
        timeout: 20000,
      }
    );
    const phone = metaResponse.data;
    if (String(phone.id) !== String(phoneNumberId)) {
      return res.status(400).json({ success: false, message: 'Meta returned a different Phone Number ID' });
    }

    const [existing] = await db.execute(
      'SELECT id, user_id FROM whatsapp_accounts WHERE phone_number_id = ? LIMIT 1',
      [String(phoneNumberId)]
    );
    if (existing.length && Number(existing[0].user_id) !== userId) {
      return res.status(409).json({
        success: false,
        message: `This Phone Number ID is already assigned to another user (user_id ${existing[0].user_id}).`,
      });
    }

    const encrypted = encryptToken(token);
    await db.execute(
      `INSERT INTO whatsapp_accounts
        (user_id, waba_id, phone_number_id, business_id, display_phone_number,
         verified_name, quality_rating, token_ciphertext, token_iv, token_auth_tag,
         token_expires_at, status, onboarding_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'connected', 'standard')
       ON DUPLICATE KEY UPDATE
         waba_id = VALUES(waba_id), business_id = VALUES(business_id),
         display_phone_number = VALUES(display_phone_number),
         verified_name = VALUES(verified_name), quality_rating = VALUES(quality_rating),
         token_ciphertext = VALUES(token_ciphertext), token_iv = VALUES(token_iv),
         token_auth_tag = VALUES(token_auth_tag), status = 'connected',
         onboarding_type = 'standard', updated_at = CURRENT_TIMESTAMP`,
      [userId, String(wabaId), String(phoneNumberId), businessId || null,
        String(displayPhoneNumber || phone.display_phone_number || '') || null,
        phone.verified_name || null, phone.quality_rating || null,
        encrypted.ciphertext, encrypted.iv, encrypted.authTag]
    );

    const [rows] = await db.execute(
      `SELECT id, user_id, waba_id, phone_number_id, display_phone_number,
              verified_name, quality_rating, status, onboarding_type
         FROM whatsapp_accounts WHERE phone_number_id = ? AND user_id = ? LIMIT 1`,
      [String(phoneNumberId), userId]
    );
    return res.status(201).json({ success: true, message: 'Meta test account registered', data: rows[0] });
  } catch (error) {
    console.error('Meta test account registration failed:', error.response?.data?.error?.message || error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.error?.message || 'Unable to register Meta test account',
    });
  }
});

// Public configuration contains no secret. Frontend uses this to initialise Meta SDK.
router.get('/embedded-signup/config', (req, res) => {
  const { WA_META_APP_ID, WA_EMBEDDED_SIGNUP_CONFIG_ID, WA_GRAPH_VERSION } = process.env;
  if (!WA_META_APP_ID || !WA_EMBEDDED_SIGNUP_CONFIG_ID) {
    return res.status(503).json({ success: false, message: 'Meta Embedded Signup is not configured' });
  }
  res.json({ success: true, data: {
    appId: WA_META_APP_ID,
    configId: WA_EMBEDDED_SIGNUP_CONFIG_ID,
    graphVersion: WA_GRAPH_VERSION || 'v26.0',
  }});
});

router.post('/embedded-signup/complete', authenticate, async (req, res) => {
  try {
    const { code, wabaId, phoneNumberId, businessId, signupMode, signupEvent, isOnBizApp } = req.body || {};
    if (!code || !wabaId || !phoneNumberId) {
      return res.status(400).json({ success: false, message: 'code, wabaId and phoneNumberId are required' });
    }
    const data = await service.completeSignup({
      userId: req.user.id, code, wabaId, phoneNumberId, businessId, signupMode, signupEvent, isOnBizApp,
    });
    res.status(201).json({ success: true, message: 'WhatsApp number connected', data });
  } catch (error) {
    console.error('Embedded Signup completion failed:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.error?.message || error.message || 'Unable to complete WhatsApp signup',
    });
  }
});

router.get('/accounts', authenticate, async (req, res) => {
  try {
    const data = await service.listAccounts(req.user.id);
    res.json({ success: true, data });
  } catch (error) {
    console.error('List WhatsApp accounts failed:', error);
    res.status(500).json({ success: false, message: 'Unable to load WhatsApp accounts' });
  }
});

router.get('/messages', authenticate, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const data = await service.listMessages({ userId: req.user.id, accountId: req.query.accountId || null, status: req.query.status || null, search: req.query.search || null, from: req.query.from || null, to: req.query.to || null, page, limit });
    res.json({ success: true, data });
  } catch (error) {
    console.error('List WhatsApp messages failed:', error);
    res.status(500).json({ success: false, message: 'Unable to load message records' });
  }
});

router.get('/analytics', authenticate, async (req, res) => {
  try {
    const data = await service.getMessageStats({ userId: req.user.id, accountId: req.query.accountId || null, from: req.query.from || null, to: req.query.to || null });
    res.json({ success: true, data });
  } catch (error) {
    console.error('WhatsApp analytics failed:', error);
    res.status(500).json({ success: false, message: 'Unable to load message analytics' });
  }
});

router.get('/messages/:id/history', authenticate, async (req, res) => {
  try {
    const data = await service.getMessageHistory({ userId: req.user.id, messageId: req.params.id });
    if (!data) return res.status(404).json({ success: false, message: 'Message not found' });
    res.json({ success: true, data });
  } catch (error) {
    console.error('WhatsApp message history failed:', error);
    res.status(500).json({ success: false, message: 'Unable to load message history' });
  }
});

router.post('/send', authenticate, async (req, res) => {
  try {
    const { accountId, to, message } = req.body || {};
    if (!accountId || !/^\d{8,15}$/.test(String(to || ''))) {
      return res.status(400).json({ success: false, message: 'accountId and recipient number with country code (digits only) are required' });
    }
    if (typeof message !== 'string' || !message.trim() || message.length > 4096) {
      return res.status(400).json({ success: false, message: 'Message must contain 1–4096 characters' });
    }
    const data = await service.sendText({ userId: req.user.id, accountId, to, message: message.trim() });
    res.json({ success: true, message: 'Message accepted by Meta', data });
  } catch (error) {
    console.error('WhatsApp send failed:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      success: false, message: error.response?.data?.error?.message || error.message || 'WhatsApp send failed',
    });
  }
});

// Register a number if the Meta flow leaves it pending registration. PIN is a customer-chosen 6-digit code.
router.post('/accounts/:id/register', authenticate, async (req, res) => {
  try {
    const { pin } = req.body || {};
    if (!/^\d{6}$/.test(String(pin || ''))) {
      return res.status(400).json({ success: false, message: 'A six-digit WhatsApp two-step verification PIN is required' });
    }
    const data = await service.registerPhone({ userId: req.user.id, accountId: req.params.id, pin });
    res.json({ success: true, data });
  } catch (error) {
    console.error('WhatsApp phone registration failed:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({ success: false, message: error.response?.data?.error?.message || error.message });
  }
});

router.delete('/accounts/:id', authenticate, async (req, res) => {
  try {
    const removed = await service.disconnectAccount(req.user.id, req.params.id);
    if (!removed) return res.status(404).json({ success: false, message: 'WhatsApp account not found' });
    res.json({ success: true, message: 'Sender disconnected from WA Rocket' });
  } catch (error) {
    console.error('WhatsApp disconnect failed:', error);
    res.status(500).json({ success: false, message: 'Unable to disconnect sender' });
  }
});

router.post('/accounts/:id/templates', authenticate, async (req, res) => {
  try {
    const { name, language, category, components } = req.body || {};
    const data = await service.createTemplate({ userId: req.user.id, accountId: req.params.id, name, language, category, components });
    res.status(201).json({ success: true, message: 'Template submitted to Meta for review', data });
  } catch (error) {
    console.error('Create WhatsApp template failed:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({ success: false, message: error.response?.data?.error?.message || error.message || 'Unable to submit template' });
  }
});

router.delete('/accounts/:id/templates', authenticate, async (req, res) => {
  try {
    const data = await service.deleteTemplate({ userId: req.user.id, accountId: req.params.id, name: req.query.name });
    res.json({ success: true, message: 'Template deleted from Meta', data });
  } catch (error) {
    console.error('Delete WhatsApp template failed:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({ success: false, message: error.response?.data?.error?.message || error.message || 'Unable to delete template' });
  }
});

router.get('/accounts/:id/templates', authenticate, async (req, res) => {
  try {
    const data = await service.listTemplates({ userId: req.user.id, accountId: req.params.id });
    res.json({ success: true, data });
  } catch (error) {
    console.error('List WhatsApp templates failed:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.error?.message || error.message || 'Unable to load approved templates',
    });
  }
});

module.exports = router;
