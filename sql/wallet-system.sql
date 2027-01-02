-- Run once on the existing WA Rocket TiDB database before deploying the wallet code.
ALTER TABLE users MODIFY COLUMN credits DECIMAL(12,2) NOT NULL DEFAULT 0.00;

CREATE TABLE IF NOT EXISTS wallet_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_type ENUM('admin','user') NOT NULL,
  owner_id BIGINT NOT NULL,
  balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id), UNIQUE KEY uq_wallet_owner (owner_type,owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  wallet_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT NULL,
  transaction_type ENUM('admin_funding','credit_allocation','message_charge','message_refund','adjustment','user_topup') NOT NULL,
  direction ENUM('credit','debit') NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  reference_type VARCHAR(40) NULL,
  reference_id VARCHAR(100) NULL,
  description VARCHAR(250) NULL,
  status ENUM('completed','pending','reversed') NOT NULL DEFAULT 'completed',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id), KEY idx_wallet_tx_user (user_id,created_at), KEY idx_wallet_tx_wallet (wallet_id,created_at), KEY idx_wallet_tx_reference (reference_type,reference_id,transaction_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO wallet_accounts (owner_type,owner_id,balance) VALUES ('admin',0,0.00);
INSERT IGNORE INTO wallet_accounts (owner_type,owner_id,balance)
SELECT 'user',id,COALESCE(credits,0) FROM users;


-- Configurable platform-wide wallet charge. One rupee adds one credit.
CREATE TABLE IF NOT EXISTS wallet_settings (
  setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
  setting_value VARCHAR(100) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO wallet_settings (setting_key,setting_value) VALUES ('message_cost_credits','1');
