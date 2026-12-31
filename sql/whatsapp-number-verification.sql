-- Run once in the same TiDB database used by WA Rocket.
-- A number is confirmed only after an inbound WhatsApp message or a
-- delivered/read status webhook for a message sent with valid opt-in.
ALTER TABLE audience_contacts
  ADD COLUMN whatsapp_status ENUM('unknown','confirmed','undeliverable')
    NOT NULL DEFAULT 'unknown',
  ADD COLUMN whatsapp_verified_at DATETIME NULL,
  ADD COLUMN whatsapp_last_checked_at DATETIME NULL,
  ADD COLUMN whatsapp_last_message_at DATETIME NULL,
  ADD COLUMN whatsapp_last_error_code VARCHAR(32) NULL,
  ADD INDEX idx_audience_contacts_whatsapp_status (whatsapp_status);
