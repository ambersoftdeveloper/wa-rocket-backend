-- Run once after audiences.sql and campaigns.sql. Back up first.
-- UTC scheduled_at; configure MySQL connection timezone as UTC for display.
ALTER TABLE campaigns MODIFY COLUMN status ENUM('draft','scheduled','sending','sent','partial','failed') NOT NULL DEFAULT 'draft',
 ADD COLUMN scheduled_at DATETIME NULL,
 ADD INDEX idx_campaign_due (status, scheduled_at);
ALTER TABLE audience_contacts ADD COLUMN consent_status ENUM('pending','approved') NOT NULL DEFAULT 'pending';

-- One internal WA Rocket credit per accepted send; NOT Meta money.
-- Review existing balances before running. New admin-created users default to 100 in controller.
UPDATE users SET credits=100 WHERE credits IS NULL;

ALTER TABLE users ALTER COLUMN credits SET DEFAULT 100;
