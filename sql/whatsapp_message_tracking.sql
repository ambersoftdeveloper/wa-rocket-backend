-- Run once in the same TiDB database used by WA Rocket.
-- Existing account rows default to standard onboarding.
ALTER TABLE whatsapp_accounts
  ADD COLUMN onboarding_type ENUM('standard','coexistence') NOT NULL DEFAULT 'standard';

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  phone_number_id VARCHAR(64) NOT NULL,
  wamid VARCHAR(255) NULL,
  recipient VARCHAR(32) NOT NULL,
  message_type VARCHAR(32) NOT NULL DEFAULT 'text',
  message_content MEDIUMTEXT NULL,
  status ENUM('queued','sent','delivered','read','failed') NOT NULL DEFAULT 'queued',
  error_code VARCHAR(64) NULL,
  error_message TEXT NULL,
  accepted_at DATETIME NULL,
  sent_at DATETIME NULL,
  delivered_at DATETIME NULL,
  read_at DATETIME NULL,
  failed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_whatsapp_messages_wamid (wamid),
  KEY idx_wa_messages_user_created (user_id, created_at),
  KEY idx_wa_messages_account_status (account_id, status),
  KEY idx_wa_messages_phone_wamid (phone_number_id, wamid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS whatsapp_message_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  message_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  error_code VARCHAR(64) NULL,
  error_message TEXT NULL,
  event_payload JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wa_message_history (message_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
