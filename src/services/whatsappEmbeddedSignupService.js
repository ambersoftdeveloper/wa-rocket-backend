const axios = require('axios');
const db = require('../config/database');
const { encryptToken, decryptToken } = require('../utils/tokenCrypto');

const graphBase = () => `https://graph.facebook.com/${process.env.WA_GRAPH_VERSION || 'v26.0'}`;
const graphGet = async (path, token, params = {}) => (await axios.get(`${graphBase()}/${path}`, {
  headers: { Authorization: `Bearer ${token}` }, params, timeout: 20000,
})).data;
const graphPost = async (path, token, body = {}) => (await axios.post(`${graphBase()}/${path}`, body, {
  headers: { Authorization: `Bearer ${token}` }, timeout: 20000,
})).data;

async function exchangeCode(code) {
  const { WA_META_APP_ID, WA_META_APP_SECRET } = process.env;
  if (!WA_META_APP_ID || !WA_META_APP_SECRET) throw new Error('Meta App ID or App Secret is not configured');
  const response = await axios.get(`${graphBase()}/oauth/access_token`, {
    params: { client_id: WA_META_APP_ID, client_secret: WA_META_APP_SECRET, code },
    timeout: 20000,
  });
  if (!response.data?.access_token) throw new Error('Meta did not return an access token');
  return response.data;
}

async function completeSignup({ userId, code, wabaId, phoneNumberId, businessId }) {
  if (!/^\d+$/.test(String(wabaId)) || !/^\d+$/.test(String(phoneNumberId))) {
    throw new Error('A valid WABA ID and Phone Number ID are required');
  }

  const tokenResult = await exchangeCode(code);
  const token = tokenResult.access_token;

  // Validate that the returned phone number belongs to an asset the token can access.
  const phone = await graphGet(phoneNumberId, token, {
    fields: 'id,display_phone_number,verified_name,quality_rating,platform_type',
  });

  // Subscribe this Meta app to the customer's WABA so webhooks can be delivered.
  await graphPost(`${wabaId}/subscribed_apps`, token);

  const encrypted = encryptToken(token);
  const expiresAt = tokenResult.expires_in
    ? new Date(Date.now() + Number(tokenResult.expires_in) * 1000)
    : null;

  await db.execute(
    `INSERT INTO whatsapp_accounts
      (user_id, waba_id, phone_number_id, business_id, display_phone_number,
       verified_name, quality_rating, token_ciphertext, token_iv, token_auth_tag,
       token_expires_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected')
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id), waba_id = VALUES(waba_id), business_id = VALUES(business_id),
       display_phone_number = VALUES(display_phone_number), verified_name = VALUES(verified_name),
       quality_rating = VALUES(quality_rating), token_ciphertext = VALUES(token_ciphertext),
       token_iv = VALUES(token_iv), token_auth_tag = VALUES(token_auth_tag),
       token_expires_at = VALUES(token_expires_at), status = 'connected', updated_at = CURRENT_TIMESTAMP`,
    [userId, wabaId, phoneNumberId, businessId || null, phone.display_phone_number || null,
      phone.verified_name || null, phone.quality_rating || null,
      encrypted.ciphertext, encrypted.iv, encrypted.authTag, expiresAt]
  );

  return {
    phoneNumberId: phone.id,
    wabaId,
    displayPhoneNumber: phone.display_phone_number || null,
    verifiedName: phone.verified_name || null,
    qualityRating: phone.quality_rating || null,
  };
}

async function listAccounts(userId) {
  const [rows] = await db.execute(
    `SELECT id, waba_id, phone_number_id, display_phone_number, verified_name,
            quality_rating, status, token_expires_at, created_at
       FROM whatsapp_accounts WHERE user_id = ? ORDER BY id DESC`, [userId]
  );
  return rows;
}

async function getOwnedAccount(userId, accountId) {
  const [rows] = await db.execute(
    `SELECT * FROM whatsapp_accounts WHERE id = ? AND user_id = ? AND status = 'connected' LIMIT 1`,
    [accountId, userId]
  );
  return rows[0] || null;
}

async function listTemplates({ userId, accountId }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  const token = decryptToken(account);
  const result = await graphGet(`${account.waba_id}/message_templates`, token, {
    fields: 'id,name,status,language,category,components,rejected_reason',
    limit: 100,
  });
  return (result.data || []).map(item => ({ ...item, campaign_supported: item.status === 'APPROVED' && !(item.components || []).some(component => component.type === 'HEADER' && (component.format !== 'TEXT' || /\{\{\d+\}\}/.test(component.text || ''))) }));
}

async function createTemplate({ userId, accountId, name, language, category, components }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  if (!/^[a-z0-9_]{1,512}$/.test(String(name || ''))) throw new Error('Template name must use lowercase letters, numbers and underscores only');
  if (!language || !['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(category)) throw new Error('Valid language and template category are required');
  if (!Array.isArray(components) || !components.some(c => c.type === 'BODY' && String(c.text || '').trim())) throw new Error('A non-empty BODY component is required');
  const token = decryptToken(account);
  return graphPost(`${account.waba_id}/message_templates`, token, {
    name, language, category, components,
  });
}

async function deleteTemplate({ userId, accountId, name }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  if (!name) throw new Error('Template name is required');
  const token = decryptToken(account);
  const response = await axios.delete(`${graphBase()}/${account.waba_id}/message_templates`, {
    headers: { Authorization: `Bearer ${token}` }, params: { name }, timeout: 20000,
  });
  return response.data;
}

async function sendTemplate({ userId, accountId, to, templateName, language, bodyParameters = [] }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  const token = decryptToken(account);
  const components = bodyParameters.length ? [{
    type: 'body',
    parameters: bodyParameters.map(text => ({ type: 'text', text: String(text) })),
  }] : [];
  return graphPost(`${account.phone_number_id}/messages`, token, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: templateName,
      language: { code: language },
      ...(components.length ? { components } : {}),
    },
  });
}

async function sendText({ userId, accountId, to, message }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  const token = decryptToken(account);
  return graphPost(`${account.phone_number_id}/messages`, token, {
    messaging_product: 'whatsapp', recipient_type: 'individual', to,
    type: 'text', text: { preview_url: false, body: message },
  });
}

async function registerPhone({ userId, accountId, pin }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  const token = decryptToken(account);
  return graphPost(`${account.phone_number_id}/register`, token, {
    messaging_product: 'whatsapp', pin,
  });
}

async function disconnectAccount(userId, accountId) {
  const [result] = await db.execute(
    `UPDATE whatsapp_accounts SET status = 'disconnected', token_ciphertext = '', token_iv = '', token_auth_tag = '', updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`, [accountId, userId]
  );
  return result.affectedRows > 0;
}

module.exports = { completeSignup, listAccounts, listTemplates, createTemplate, deleteTemplate, sendTemplate, sendText, registerPhone, disconnectAccount };
