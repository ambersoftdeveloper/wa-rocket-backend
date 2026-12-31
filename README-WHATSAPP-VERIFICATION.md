# WhatsApp number verification in WA Rocket

## What this does
Meta Cloud API does not provide a supported pre-send lookup to check whether an arbitrary recipient number is registered on WhatsApp. WA Rocket therefore uses genuine WhatsApp events as evidence:

- `confirmed`: a real inbound WhatsApp message was received, or an outbound message received a `delivered`/`read` status webhook.
- `undeliverable`: Meta returned message status `failed` with error `131026`; this is not a definitive statement that the number is not on WhatsApp because Meta describes it as undeliverable and there can be multiple causes. WA Rocket excludes this status from subsequent campaign sends.
- `unknown`: no reliable WhatsApp verification signal has been received yet.

A contact is not submitted to Meta for per-contact approval when it is added.

## Install
1. Back up TiDB.
2. Run `sql/whatsapp-number-verification.sql` once.
3. Deploy the updated backend.
4. Ensure the Meta App webhook is subscribed to the WhatsApp `messages` field and points to the existing `/api/callback` endpoint.
5. Ensure `WA_WEBHOOK_VERIFY_TOKEN` and `META_APP_SECRET` are configured in the backend environment.
6. Deploy the updated frontend. The Dashboard and Audience contact list display the new status fields.

## Consent remains separate
The existing `consent_status` values remain `pending` and `approved` to match `sql/campaign-scheduling-consent.sql` and the campaign sender. WhatsApp number confirmation does not grant marketing consent. Campaigns must continue to require recorded opt-in. Contacts with `undeliverable` status are excluded from subsequent sends; `unknown` contacts may receive a message only when consent is recorded, after which delivery/read webhook outcomes update the verification status.

## Verification timing
- A new contact starts as `unknown`.
- If the person messages the connected WhatsApp Business number, the signed inbound webhook marks the matching contact `confirmed`.
- If the business sends a message after obtaining valid opt-in, a `delivered` or `read` webhook marks the contact `confirmed`.
- A failed `131026` status marks an unconfirmed contact `undeliverable`.
- If the contact's phone number is edited, verification fields reset to `unknown`.
