-- Campaign-level recipient logs and Meta delivery status tracking.
-- Run once against the WA Rocket database before deploying the updated backend.
ALTER TABLE campaign_messages
  MODIFY COLUMN status ENUM('sent','delivered','read','failed') NOT NULL,
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

CREATE INDEX idx_campaign_messages_meta_message_id ON campaign_messages(meta_message_id);
CREATE INDEX idx_campaign_messages_campaign_status ON campaign_messages(campaign_id,status);

-- Existing campaign_messages rows remain intact. New webhook events update
-- each campaign recipient from sent to delivered/read/failed.
