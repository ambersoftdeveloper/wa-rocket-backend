# WA Rocket – WhatsApp Embedded Signup integration

This integration adds per-user WhatsApp Cloud API senders to the existing Express + TiDB backend. It does not include your React app source; `examples/react/ConnectWhatsApp.jsx` is a drop-in starting component for your frontend.

## Important security notice

The uploaded archive included a `.env` file. Treat every credential in that file as exposed: rotate the Meta access token/app secret, database password, JWT secret and webhook verify token as appropriate. Do not commit `.env`; keep it only in Render environment settings. This output deliberately excludes `.env`, `.git`, and `node_modules`.

## 1. Meta setup (required before the button works)

1. In Meta for Developers, configure Facebook Login for Business and create a **WhatsApp Embedded Signup v4** configuration.
2. Select WhatsApp Cloud API, WhatsApp accounts, and the permissions required by your approved Meta configuration (`whatsapp_business_management` and `whatsapp_business_messaging`; Meta may require `business_management` for your Tech Provider flow).
3. Complete Meta Tech Provider / Solution Partner onboarding and App Review / Advanced Access as required. Code alone cannot grant these permissions.
4. Add your HTTPS frontend domain to the Facebook Login for Business allowed domains and OAuth settings.
5. Copy your Meta App ID, App Secret and Embedded Signup Configuration ID.
6. Configure the webhook callback URL as `https://YOUR-BACKEND/api/callback`, subscribe to the `messages` field, and set the same verify token in Render.

## 2. Render environment variables

Copy `.env.example` names into Render (do not upload `.env`). Keep your existing working DB variables. Set:

- `WA_META_APP_ID`
- `WA_META_APP_SECRET`
- `WA_EMBEDDED_SIGNUP_CONFIG_ID`
- `WA_GRAPH_VERSION` (use a version supported by your Meta app; default here is `v26.0`)
- `WA_TOKEN_ENCRYPTION_KEY` (64 hex chars; generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- `WA_WEBHOOK_VERIFY_TOKEN`
- `META_APP_SECRET` (same Meta App Secret, used to validate webhook signatures)
- `FRONTEND_URL` (exact frontend origin; comma-separated if multiple)

Do not put app secret, access tokens or encryption key in React/Vite variables.

## 3. Database migration

Run `sql/whatsapp_accounts.sql` and the `onboarding_type` migration in `sql/whatsapp_message_tracking.sql` against the existing TiDB database (run the latter only if its column is not already present). The latter file also creates message analytics tables used by the current service. It assumes your existing `users` table has a primary key named `id` compatible with BIGINT. If your actual `users.id` type differs, adjust `whatsapp_accounts.user_id` to match before running the foreign key constraint.

## 4. Deploy backend

Copy the updated `src` directory and SQL migration into your existing backend. Install dependencies with `npm install` and deploy to Render. Axios is already in the supplied package dependencies.

## 5. Frontend

Copy `examples/react/ConnectWhatsApp.jsx` into your React/Vite app and render `<ConnectWhatsApp />` on a page behind your existing login. Set `WAROCKET_API_URL=https://YOUR-BACKEND` if the frontend does not use a same-origin proxy. The component expects your existing HTTP-only `access_token` cookie and uses `withCredentials`.

## 6. API endpoints

All endpoints except the public config endpoint and Meta webhook require your existing JWT cookie:

- `GET /api/whatsapp/embedded-signup/config` – public App ID/config ID for the SDK.
- `POST /api/whatsapp/embedded-signup/complete` – body `{ "code", "wabaId", "phoneNumberId", "businessId" }`.
- `GET /api/whatsapp/accounts` – list the logged-in user's sender numbers.
- `POST /api/whatsapp/send` – body `{ "accountId": 1, "to": "919876543210", "message": "Hello" }`.
- `POST /api/whatsapp/accounts/:id/register` – body `{ "pin": "123456" }` only if Meta requires phone registration after signup. Use the customer's own chosen six-digit PIN; do not hardcode it.
- `DELETE /api/whatsapp/accounts/:id` – disconnect the sender from WA Rocket (does not deregister it from Meta).
- `GET/POST /api/callback` – Meta webhook verification and signed webhook events.

Free-form text messages are allowed only within the WhatsApp customer-service window; outside it, use an approved template. A successful send response means Meta accepted the request, not necessarily that the recipient received it.

## 7. Important implementation notes

- Tokens are encrypted at rest using AES-256-GCM. Back up `WA_TOKEN_ENCRYPTION_KEY`; losing it makes stored tokens unreadable.
- The frontend never receives the customer access token.
- The `whatsapp_accounts` table has a unique `phone_number_id`, so one phone number is linked to one WA Rocket user in this schema.
- Embedded Signup v4 session payloads can vary with Meta configuration. Test the exact `WA_EMBEDDED_SIGNUP` postMessage payload in your Meta app. If your configuration returns IDs under a different structure, adapt the frontend parser; do not trust client-supplied IDs without backend Graph API validation (the backend validates the phone ID using the exchanged token).
- Standard onboarding and Business App Coexistence have different completion events. This integration now records Coexistence only when Meta returns `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`; selecting the Coexistence button is not proof that Meta completed that flow. Coexistence must be enabled in the Meta configuration and the business/phone number must be eligible; code cannot grant eligibility.
- The webhook currently validates signatures and logs payloads; production message persistence, queueing, and tenant-specific event processing are separate next steps.
