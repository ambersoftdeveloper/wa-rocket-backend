const axios = require('axios');
const db = require('../config/database');
const wallet = require('./walletService');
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

async function completeSignup({ userId, code, wabaId, phoneNumberId, businessId, signupMode = 'standard', signupEvent = null }) {
  if (!/^\d+$/.test(String(wabaId)) || !/^\d+$/.test(String(phoneNumberId))) {
    throw new Error('A valid WABA ID and Phone Number ID are required');
  }

  // Never infer Coexistence from a client-side toggle. Meta's completion event
  // is the source of truth for which onboarding flow actually completed.
  const coexistence = signupEvent === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING';
  const standardFinish = signupEvent === 'FINISH';
  if (!coexistence && !standardFinish) {
    throw new Error('Meta did not confirm a completed WhatsApp signup flow. Please finish the popup and try again.');
  }
  if (signupMode === 'coexistence' && !coexistence) {
    throw new Error('Meta completed standard onboarding, not WhatsApp Business App Coexistence. Check your Meta configuration and eligibility.');
  }
  if (signupMode === 'standard' && coexistence) {
    throw new Error('Meta completed Coexistence onboarding, but the selected mode was standard. Please retry using Coexistence.');
  }

  const tokenResult = await exchangeCode(code);
  const token = tokenResult.access_token;

  // Validate that the returned phone number belongs to an asset the token can access.
  const phone = await graphGet(phoneNumberId, token, {
    fields: 'id,display_phone_number,verified_name,quality_rating,platform_type,is_on_biz_app',
  });

  if (coexistence && phone.is_on_biz_app !== true) {
    throw new Error('Meta returned the Coexistence completion event, but the phone number is not confirmed as connected to the WhatsApp Business app. Check the phone number status in WhatsApp Manager and try again.');
  }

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
       token_expires_at, status, onboarding_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id), waba_id = VALUES(waba_id), business_id = VALUES(business_id),
       display_phone_number = VALUES(display_phone_number), verified_name = VALUES(verified_name),
       quality_rating = VALUES(quality_rating), token_ciphertext = VALUES(token_ciphertext),
       token_iv = VALUES(token_iv), token_auth_tag = VALUES(token_auth_tag),
       token_expires_at = VALUES(token_expires_at), status = 'connected',
       onboarding_type = VALUES(onboarding_type), updated_at = CURRENT_TIMESTAMP`,
    [userId, wabaId, phoneNumberId, businessId || null, phone.display_phone_number || null,
      phone.verified_name || null, phone.quality_rating || null,
      encrypted.ciphertext, encrypted.iv, encrypted.authTag, expiresAt, coexistence ? 'coexistence' : 'standard']
  );

  return {
    phoneNumberId: phone.id,
    wabaId,
    displayPhoneNumber: phone.display_phone_number || null,
    verifiedName: phone.verified_name || null,
    qualityRating: phone.quality_rating || null,
    isOnBizApp: phone.is_on_biz_app === true,
    platformType: phone.platform_type || null,
    onboardingType: coexistence ? 'coexistence' : 'standard',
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

async function recordAndSend({ userId, account, to, messageType, content, requestBody }) {
  const [insert] = await db.execute(
    `INSERT INTO whatsapp_messages (user_id, account_id, phone_number_id, recipient, message_type, message_content, status)
     VALUES (?, ?, ?, ?, ?, ?, 'queued')`,
    [userId, account.id, account.phone_number_id, String(to), messageType, content]
  );
  const messageId = insert.insertId;
  let charged = false;
  let requestStarted = false;
  try {
    await wallet.debitMessage(userId, messageId, `WhatsApp ${messageType} message to ${to}`);
    charged = true;
    const token = decryptToken(account);
    requestStarted = true;
    const response = await graphPost(`${account.phone_number_id}/messages`, token, requestBody);
    const wamid = response.messages?.[0]?.id || null;
    await db.execute(
      `UPDATE whatsapp_messages SET wamid = ?, status = ?, accepted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [wamid, 'sent', messageId]
    );
    await db.execute(
      `INSERT INTO whatsapp_message_status_history (message_id, status, event_payload) VALUES (?, 'sent', ?)`,
      [messageId, JSON.stringify(response)]
    );
    return { ...response, localMessageId: messageId, status: 'sent' };
  } catch (error) {
    const details = error.response?.data || { message: error.message };
    // Refund only a definite Meta 4xx rejection. Network/5xx outcomes can be ambiguous.
    if (charged && (!requestStarted || (error.response?.status >= 400 && error.response?.status < 500))) {
      await wallet.refundMessage(userId, messageId, 'WhatsApp message was not accepted');
    }
    await db.execute(
      `UPDATE whatsapp_messages SET status = 'failed', error_code = ?, error_message = ?, failed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [details.error?.code ? String(details.error.code) : null, details.error?.message || error.message, messageId]
    );
    await db.execute(
      `INSERT INTO whatsapp_message_status_history (message_id, status, error_code, error_message, event_payload) VALUES (?, 'failed', ?, ?, ?)`,
      [messageId, details.error?.code ? String(details.error.code) : null, details.error?.message || error.message, JSON.stringify(details)]
    );
    throw error;
  }
}

async function sendTemplate({ userId, accountId, to, templateName, language, bodyParameters = [] }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  const components = bodyParameters.length ? [{ type: 'body', parameters: bodyParameters.map(text => ({ type: 'text', text: String(text) })) }] : [];
  const requestBody = {
    messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template',
    template: { name: templateName, language: { code: language }, ...(components.length ? { components } : {}) },
  };
  return recordAndSend({ userId, account, to, messageType: 'template', content: JSON.stringify({ templateName, language, bodyParameters }), requestBody });
}

async function sendText({ userId, accountId, to, message }) {
  const account = await getOwnedAccount(userId, accountId);
  if (!account) throw new Error('Connected WhatsApp sender not found');
  return recordAndSend({
    userId, account, to, messageType: 'text', content: message,
    requestBody: { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: message } },
  });
}

async function processStatusWebhook(payload) {
  const entries = payload.entry || [];

  for (const entry of entries) {
    for (const change of (entry.changes || [])) {
      const value = change.value || {};
      const phoneNumberId = String(value.metadata?.phone_number_id || "");

      if (!phoneNumberId) continue;

      // A genuine inbound message proves that this recipient can use WhatsApp.
      // This is a real interaction signal, not a Meta pre-check endpoint.
      const inboundMessages = value.messages || [];
      if (inboundMessages.length) {
        const [accountRows] = await db.execute(
          `SELECT user_id
           FROM whatsapp_accounts
           WHERE phone_number_id = ?
           LIMIT 1`,
          [phoneNumberId]
        );

        if (accountRows.length) {
          const contactOwnerId = accountRows[0].user_id;

          for (const inbound of inboundMessages) {
            const sender = String(inbound.from || "").replace(/\D/g, "");
            if (!/^\d{8,15}$/.test(sender)) continue;

            const eventDate = inbound.timestamp
              ? new Date(Number(inbound.timestamp) * 1000)
              : new Date();
            const eventAt = Number.isNaN(eventDate.getTime())
              ? new Date()
              : eventDate;

            await db.execute(
              `UPDATE audience_contacts ac
               INNER JOIN audiences a ON a.id = ac.audience_id
               SET ac.whatsapp_status = 'confirmed',
                   ac.whatsapp_verified_at = COALESCE(ac.whatsapp_verified_at, ?),
                   ac.whatsapp_last_checked_at = ?,
                   ac.whatsapp_last_message_at = ?,
                   ac.whatsapp_last_error_code = NULL
               WHERE a.user_id = ?
                 AND REPLACE(ac.phone, '+', '') = ?`,
              [eventAt, eventAt, eventAt, contactOwnerId, sender]
            );
          }
        }
      }

      // Track outbound message delivery receipts. Only delivered/read confirm
      // reachability. "sent" means accepted/sent by the platform, not delivered.
      for (const item of (value.statuses || [])) {
        const status = String(item.status || "").toLowerCase();
        if (!["sent", "delivered", "read", "failed"].includes(status) || !item.id) {
          continue;
        }

        const errors = item.errors || [];
        const err = errors[0] || {};

        // Campaign messages do not have a row in whatsapp_messages. Update
        // their independent recipient log before looking up one-to-one sends.
        await db.execute(
          `UPDATE campaign_messages
           SET status = ?, error_message = COALESCE(?, error_message), updated_at = CURRENT_TIMESTAMP
           WHERE meta_message_id = ?`,
          [status, err.message || err.title || null, item.id]
        );

        const [rows] = await db.execute(
          `SELECT id, user_id, recipient
           FROM whatsapp_messages
           WHERE wamid = ? AND phone_number_id = ?
           LIMIT 1`,
          [item.id, phoneNumberId]
        );

        if (!rows.length) continue;

        const message = rows[0];
        const messageId = message.id;
        const timestamp = item.timestamp
          ? new Date(Number(item.timestamp) * 1000)
          : new Date();
        const eventAt = Number.isNaN(timestamp.getTime()) ? new Date() : timestamp;
        const timeColumn = ({
          sent: "sent_at",
          delivered: "delivered_at",
          read: "read_at",
          failed: "failed_at",
        })[status];

        await db.execute(
          `UPDATE whatsapp_messages
           SET status = ?, ${timeColumn} = ?, error_code = ?, error_message = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            status,
            eventAt,
            err.code ? String(err.code) : null,
            err.message || err.title || null,
            messageId,
          ]
        );

        await db.execute(
          `INSERT INTO whatsapp_message_status_history
           (message_id, status, error_code, error_message, event_payload)
           VALUES (?, ?, ?, ?, ?)`,
          [
            messageId,
            status,
            err.code ? String(err.code) : null,
            err.message || err.title || null,
            JSON.stringify(item),
          ]
        );

        const recipient = String(message.recipient || "").replace(/\D/g, "");
        if (!/^\d{8,15}$/.test(recipient)) continue;

        if (status === "delivered" || status === "read") {
          await db.execute(
            `UPDATE audience_contacts ac
             INNER JOIN audiences a ON a.id = ac.audience_id
             SET ac.whatsapp_status = 'confirmed',
                 ac.whatsapp_verified_at = COALESCE(ac.whatsapp_verified_at, ?),
                 ac.whatsapp_last_checked_at = ?,
                 ac.whatsapp_last_error_code = NULL
             WHERE a.user_id = ?
               AND REPLACE(ac.phone, '+', '') = ?`,
            [eventAt, eventAt, message.user_id, recipient]
          );
        } else if (status === "failed" && String(err.code) === "131026") {
          // Meta's 131026 is "undeliverable"; it can have multiple causes.
          // Do not overwrite a previously confirmed contact.
          await db.execute(
            `UPDATE audience_contacts ac
             INNER JOIN audiences a ON a.id = ac.audience_id
             SET ac.whatsapp_status =
                   IF(ac.whatsapp_status = 'confirmed', 'confirmed', 'undeliverable'),
                 ac.whatsapp_last_checked_at = ?,
                 ac.whatsapp_last_error_code = ?
             WHERE a.user_id = ?
               AND REPLACE(ac.phone, '+', '') = ?`,
            [eventAt, String(err.code), message.user_id, recipient]
          );
        }
      }
    }
  }
}

async function listMessages({ userId, accountId, status, search, from, to, page = 1, limit = 25 }) {
  const where = ['m.user_id = ?']; const params = [userId];
  if (accountId) { where.push('m.account_id = ?'); params.push(accountId); }
  if (status) { where.push('m.status = ?'); params.push(status); }
  if (search) { where.push('(m.recipient LIKE ? OR m.message_content LIKE ? OR m.wamid LIKE ?)'); const q = `%${search}%`; params.push(q, q, q); }
  if (from) { where.push('m.created_at >= ?'); params.push(from); }
  if (to) { where.push('m.created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to); }
  const offset = (page - 1) * limit;
  const [rows] = await db.execute(`SELECT m.* FROM whatsapp_messages m WHERE ${where.join(' AND ')} ORDER BY m.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  const [count] = await db.execute(`SELECT COUNT(*) AS total FROM whatsapp_messages m WHERE ${where.join(' AND ')}`, params);
  return { items: rows, total: Number(count[0].total), page, limit };
}

async function getMessageStats({ userId, accountId, from, to }) {
  const where = ['user_id = ?']; const params = [userId];
  if (accountId) { where.push('account_id = ?'); params.push(accountId); }
  if (from) { where.push('created_at >= ?'); params.push(from); }
  if (to) { where.push('created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to); }
  const clause = where.join(' AND ');
  const [summary] = await db.execute(`SELECT COUNT(*) total, SUM(status='sent') sent, SUM(status='delivered') delivered, SUM(status='read') read_count, SUM(status='failed') failed, SUM(status='queued') queued FROM whatsapp_messages WHERE ${clause}`, params);
  const [daily] = await db.execute(`SELECT DATE(created_at) AS date, COUNT(*) total, SUM(status='delivered') delivered, SUM(status='read') read_count, SUM(status='failed') failed FROM whatsapp_messages WHERE ${clause} GROUP BY DATE(created_at) ORDER BY date`, params);
  const [breakdown] = await db.execute(`SELECT status, COUNT(*) count FROM whatsapp_messages WHERE ${clause} GROUP BY status`, params);
  return { summary: summary[0], daily, breakdown };
}

async function getMessageHistory({ userId, messageId }) {
  const [owned] = await db.execute('SELECT id FROM whatsapp_messages WHERE id = ? AND user_id = ?', [messageId, userId]);
  if (!owned.length) return null;
  const [rows] = await db.execute('SELECT * FROM whatsapp_message_status_history WHERE message_id = ? ORDER BY id ASC', [messageId]);
  return rows;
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

module.exports = { completeSignup, listAccounts, listTemplates, createTemplate, deleteTemplate, sendTemplate, sendText, registerPhone, disconnectAccount, processStatusWebhook, listMessages, getMessageStats, getMessageHistory };
