require('dotenv').config();
const axios = require('axios');
const db = require('../src/config/database');
const { encryptToken } = require('../src/utils/tokenCrypto');

async function main() {
  const userId = Number(process.env.META_TEST_USER_ID || 1);
  const wabaId = String(process.env.META_TEST_WABA_ID || '').trim();
  const phoneNumberId = String(process.env.META_TEST_PHONE_NUMBER_ID || '').trim();
  const displayPhoneNumber = String(process.env.META_TEST_DISPLAY_PHONE_NUMBER || '').trim();
  const token = String(process.env.META_TEST_ACCESS_TOKEN || '').trim();
  const version = process.env.WA_GRAPH_VERSION || 'v26.0';

  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('META_TEST_USER_ID must be a positive integer');
  if (!/^\d+$/.test(wabaId) || !/^\d+$/.test(phoneNumberId)) throw new Error('Set valid META_TEST_WABA_ID and META_TEST_PHONE_NUMBER_ID');
  if (!token) throw new Error('META_TEST_ACCESS_TOKEN is missing');
  if (!process.env.WA_TOKEN_ENCRYPTION_KEY) throw new Error('WA_TOKEN_ENCRYPTION_KEY is missing');

  // Verify that the token can access the supplied test sender before writing anything.
  const phoneResponse = await axios.get(`https://graph.facebook.com/${version}/${phoneNumberId}`, {
    headers: { Authorization: `Bearer ${token}` },
    params: { fields: 'id,display_phone_number,verified_name,quality_rating' },
    timeout: 20000,
  });
  const phone = phoneResponse.data;
  if (String(phone.id) !== phoneNumberId) throw new Error('Meta returned a different Phone Number ID');

  const [existing] = await db.execute(
    'SELECT id, user_id FROM whatsapp_accounts WHERE phone_number_id = ? LIMIT 1',
    [phoneNumberId]
  );
  if (existing.length && Number(existing[0].user_id) !== userId) {
    throw new Error(`This Phone Number ID is already assigned to user_id ${existing[0].user_id}; no changes were made.`);
  }

  const encrypted = encryptToken(token);
  await db.execute(
    `INSERT INTO whatsapp_accounts
      (user_id, waba_id, phone_number_id, business_id, display_phone_number,
       verified_name, quality_rating, token_ciphertext, token_iv, token_auth_tag,
       token_expires_at, status, onboarding_type)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, 'connected', 'standard')
     ON DUPLICATE KEY UPDATE
       waba_id = VALUES(waba_id), display_phone_number = VALUES(display_phone_number),
       verified_name = VALUES(verified_name), quality_rating = VALUES(quality_rating),
       token_ciphertext = VALUES(token_ciphertext), token_iv = VALUES(token_iv),
       token_auth_tag = VALUES(token_auth_tag), status = 'connected',
       onboarding_type = 'standard', updated_at = CURRENT_TIMESTAMP`,
    [userId, wabaId, phoneNumberId, displayPhoneNumber || phone.display_phone_number || null,
      phone.verified_name || null, phone.quality_rating || null,
      encrypted.ciphertext, encrypted.iv, encrypted.authTag]
  );

  const [rows] = await db.execute(
    `SELECT id, user_id, waba_id, phone_number_id, display_phone_number,
            verified_name, status, onboarding_type
       FROM whatsapp_accounts WHERE phone_number_id = ? AND user_id = ? LIMIT 1`,
    [phoneNumberId, userId]
  );
  console.log('Meta test account registered:', rows[0]);
}

main().catch((error) => {
  const detail = error.response?.data?.error?.message || error.message;
  console.error('Meta test account registration failed:', detail);
  process.exitCode = 1;
}).finally(async () => {
  await db.end();
});
