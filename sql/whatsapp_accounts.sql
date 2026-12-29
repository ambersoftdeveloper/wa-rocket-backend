-- Run once in the existing TiDB database. Existing users table is not modified.
CREATE TABLE IF NOT EXISTS whatsapp_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  waba_id VARCHAR(64) NOT NULL,
  phone_number_id VARCHAR(64) NOT NULL,
  business_id VARCHAR(64) NULL,
  display_phone_number VARCHAR(32) NULL,
  verified_name VARCHAR(255) NULL,
  quality_rating VARCHAR(32) NULL,
  token_ciphertext TEXT NOT NULL,
  token_iv VARCHAR(64) NOT NULL,
  token_auth_tag VARCHAR(64) NOT NULL,
  token_expires_at DATETIME NULL,
  status ENUM('connected','disconnected') NOT NULL DEFAULT 'connected',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_whatsapp_phone_number_id (phone_number_id),
  KEY idx_whatsapp_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
