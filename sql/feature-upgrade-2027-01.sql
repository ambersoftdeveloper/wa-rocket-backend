-- WA Rocket feature upgrade: run once against the existing TiDB database.
-- Backup the database before running this migration.

-- 1) Subscription: new users receive 30 days; existing users receive 30 days
-- from the date this migration is run. Admin accounts are exempt in application code.
ALTER TABLE users
  ADD COLUMN subscription_start_at DATETIME NULL,
  ADD COLUMN subscription_end_at DATETIME NULL;
UPDATE users
SET subscription_start_at = COALESCE(subscription_start_at, NOW()),
    subscription_end_at = COALESCE(subscription_end_at, DATE_ADD(NOW(), INTERVAL 30 DAY));

-- 2) Configurable message-credit rate. ₹1 wallet top-up = 1 credit.
CREATE TABLE IF NOT EXISTS wallet_settings (
  setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
  setting_value VARCHAR(100) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO wallet_settings (setting_key, setting_value)
VALUES ('message_cost_credits', '1');

-- 3) Add user top-ups to existing transaction enum (if using the existing wallet schema).
ALTER TABLE wallet_transactions
  MODIFY COLUMN transaction_type ENUM(
    'admin_funding','credit_allocation','message_charge','message_refund','adjustment','user_topup'
  ) NOT NULL;
