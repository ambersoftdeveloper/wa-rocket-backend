const express = require('express');
const { authenticate } = require('../middleware/authMiddleware');
const service = require('../services/whatsappEmbeddedSignupService');
const router = express.Router();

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
