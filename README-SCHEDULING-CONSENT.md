# Scheduling and local opt-in (partial implementation)

Back up the database. Run sql/campaign-scheduling-consent.sql once after the existing audience and campaign schemas. It assumes users.credits already exists and is numeric. New users default to 100 internal credits; one credit is reserved per attempted send. Explicit HTTP 4xx rejections are refunded; uncertain outcomes require manual reconciliation. This is not Meta billing or a currency balance.

Run from the backend directory: node scripts/run-scheduled-campaigns.js
Configure a server cron every minute (or your hosting provider's scheduled job) with the backend working directory and environment. The process must have database and Meta access. Use UTC database/session timezone. A persistent worker is not started by the web app. Scheduled sends require the worker to run.

Contact status is local opt-in attestation, NOT Meta approval. New contacts and imports default to pending. Record consent in the contact form, or include a consent column with yes in CSV only when you have evidence of opt-in. All audience contacts must be recorded before sending. Meta does not provide a general contact approval endpoint; template approval is separate.

Limitations: no Meta funding or card/UPI integration is included. Meta billing/credit line access depends on partner eligibility and permissions. No real money is collected. This patch has not been tested against your live database or Meta account. Reconcile ambiguous network failures before retrying to avoid duplicate messages. A crashed sending job needs manual investigation. Review access control, credit accounting and deployment before production.
