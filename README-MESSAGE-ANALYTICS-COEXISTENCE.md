# WA Rocket backend: Coexistence + message tracking

## Database migration

Back up the TiDB database, then run `sql/whatsapp_message_tracking.sql` once. It adds `whatsapp_accounts.onboarding_type` and creates message/status-history tables. If the onboarding_type column already exists, omit that ALTER TABLE statement.

## Coexistence signup request

`POST /api/whatsapp/embedded-signup/complete` now accepts the existing fields plus:

```json
{
  "code": "META_AUTH_CODE",
  "wabaId": "WABA_ID",
  "phoneNumberId": "PHONE_NUMBER_ID",
  "businessId": "BUSINESS_ID",
  "signupMode": "coexistence",
  "signupEvent": "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
  "isOnBizApp": true
}
```

For a standard signup, omit those additional fields or use `signupMode: "standard"`. The service exchanges the code, validates the phone asset, subscribes the WABA app and saves `onboarding_type`. It does not call the phone-number `/register` endpoint during signup (nor did the prior implementation). The separate manual `/accounts/:id/register` endpoint remains for standard flows that explicitly need registration.

Important: backend code cannot grant Meta Tech Provider eligibility or change the capabilities of a Meta configuration. Meta must allow the Coexistence onboarding flow and the frontend must pass the actual completion event and returned IDs. Do not label a standard completion as Coexistence; the service rejects an explicitly conflicting event.

## Message tracking

Text and template sends through the WhatsApp service now create a `whatsapp_messages` row before calling Meta. API acceptance stores the `wamid` and `sent` status; API errors store `failed` plus error details. Verified Meta webhooks update the same row by `wamid` and `phone_number_id`, and append each status event to `whatsapp_message_status_history`.

Existing campaign sends use the same `sendTemplate` service, so they are recorded too. Campaign-specific records remain unchanged.

## New authenticated APIs

- `GET /api/whatsapp/messages?page=1&limit=25&accountId=&status=&search=&from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/whatsapp/analytics?accountId=&from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/whatsapp/messages/:id/history`

Analytics response includes `summary`, `daily` series and `breakdown` by status for graph rendering. Statuses: `queued`, `sent`, `delivered`, `read`, `failed`.

## Webhook configuration

Keep the webhook callback URL `/api/callback` and configure the WhatsApp `messages` webhook field in Meta. `META_APP_SECRET` and `WA_WEBHOOK_VERIFY_TOKEN` must be configured. Signature verification remains enabled. Meta webhook deliveries are processed asynchronously within the request before returning HTTP 200.

## Validation

The changed JavaScript files were checked with `node --check`. Live Meta onboarding, webhook delivery and TiDB migration still need to be tested in your environment.
