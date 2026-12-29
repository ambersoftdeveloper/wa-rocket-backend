const crypto = require('crypto');

function getKey() {
  const value = process.env.WA_TOKEN_ENCRYPTION_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error('WA_TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
  }
  return Buffer.from(value, 'hex');
}

function encryptToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  };
}

function decryptToken(record) {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm', getKey(), Buffer.from(record.token_iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(record.token_auth_tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(record.token_ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

module.exports = { encryptToken, decryptToken };
