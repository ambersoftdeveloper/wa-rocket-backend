# WhatsApp Campaign setup

1. Apply `sql/audiences.sql` if not already applied.
2. Apply `sql/campaigns.sql` to the same TiDB/MySQL database.
3. Deploy the backend. No new npm dependencies or environment variables are required.
4. Deploy the frontend.

Campaigns are created from an existing audience, an owned connected WhatsApp sender,
and an approved WhatsApp message template returned by Meta. The UI supports text
body template parameters ({{1}}, {{2}}, ...). Approved templates requiring dynamic
header media or dynamic header parameters are excluded from the template picker.

Sending is performed server-side using the connected account's encrypted access token.
Each recipient result is recorded in `campaign_messages`. Campaign `sent` means Meta
accepted the message API request; it does not mean the recipient's device received it.
Delivery/read statuses can be added later by mapping Meta webhook message-status
events to the stored `meta_message_id` values.

Partial/failed campaigns can be retried; previously accepted recipients are skipped.
Meta template approval, messaging limits, opt-in rules, quality controls and charges
still apply. Send only to contacts who have consented to receive messages.
