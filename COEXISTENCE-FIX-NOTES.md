# WA Rocket – Coexistence fix and Meta setup

## What was wrong in the uploaded code

1. The UI defaults to Coexistence, but the backend previously treated the selected UI mode as proof of Coexistence. A standard `FINISH` event could therefore be classified incorrectly or rejected inconsistently. The patched code now trusts Meta's actual completion event only: `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` for Coexistence and `FINISH` for standard onboarding.
2. The frontend used `messaging_account_ids[0]` as a fallback WABA ID. That is not a safe substitute for Meta's documented `waba_id`; the patched code now requires `waba_id`/`wabaId`.
3. The phone-number verification request did not ask Meta for `is_on_biz_app`. The patched backend now requests this field and refuses to label the account as Coexistence unless Meta confirms it is true.
4. The webhook signature validator now accepts `WA_META_APP_SECRET` (the same app secret used for code exchange) and retains `META_APP_SECRET` as a legacy alias.

## Deploy these changes

- Backend files changed: `src/services/whatsappEmbeddedSignupService.js`, `src/routes/whatsappRoutes.js`, `src/routes/whatsappWebhook.js`.
- Frontend file changed: `src/pages/main/whatsapp/connect-whatsapp.tsx` in the `warocket` frontend folder.
- Deploy the backend to Render and the frontend to its hosting provider. Do not deploy `.env` files.
- TypeScript compilation passed. Backend JavaScript syntax checks passed. A full Vite production build could not be completed in this inspection environment because the uploaded `node_modules` tree is missing the platform-specific Rolldown native binding; run `npm ci` in the frontend build environment, then `npm run build`.

## Meta app configuration checklist

1. Open Meta for Developers → your WA Rocket app → WhatsApp → Embedded Signup / Configuration. Use a current Embedded Signup v4 configuration (v2/v3 were deprecated on 15 October 2026).
2. Ensure the configuration is for WhatsApp onboarding and the Coexistence / WhatsApp Business App onboarding option is enabled. The frontend launch code sends `featureType: whatsapp_business_app_onboarding` and `sessionInfoVersion: 3` in `extras`, as required for the documented v4 Coexistence flow.
3. Confirm the app is onboarded as a WhatsApp Tech Provider or Solution Partner. Meta lists this as a Coexistence requirement; application code cannot grant this eligibility.
4. In App Settings → Basic, set the correct App Domains. In Facebook Login for Business settings, allow the exact HTTPS frontend domain and configure the correct OAuth redirect/domain settings for your deployed app.
5. In App Review → Permissions and Features, request/obtain the access required by your Tech Provider integration, including `whatsapp_business_management` and `whatsapp_business_messaging` as applicable to the approved use case.
6. In WhatsApp → Configuration → Webhooks, configure callback `https://YOUR-BACKEND-DOMAIN/api/callback`, use the exact `WA_WEBHOOK_VERIFY_TOKEN`, and subscribe the app to the WABA. For Coexistence also subscribe to `account_update`, `history`, `smb_app_state_sync`, and `smb_message_echoes` in addition to `messages` and required status fields.
7. In Render environment variables, set `WA_META_APP_ID`, `WA_META_APP_SECRET`, `WA_EMBEDDED_SIGNUP_CONFIG_ID`, `WA_GRAPH_VERSION` (use a Graph API version supported by the Meta app), `WA_WEBHOOK_VERIFY_TOKEN`, `WA_TOKEN_ENCRYPTION_KEY`, and `FRONTEND_URL`. Set `META_APP_SECRET` to the same value as `WA_META_APP_SECRET` only if another deployment still expects the legacy name. Never expose the app secret or encryption key in Vite variables.

## Test the right way

1. Use a real WhatsApp Business App number, not a consumer WhatsApp number. Meta currently documents Business App version 2.24.17+ as the minimum.
2. In the WA Rocket Connect WhatsApp page, select Coexistence.
3. Complete every step in the Meta popup, including the in-app Connect/Confirm and verification code steps. Keep the WhatsApp Business app open during data synchronization.
4. The browser console should report event `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`; the backend then checks `is_on_biz_app=true`. If it reports `FINISH`, Meta completed standard onboarding, not Coexistence.
5. If Meta never offers the WhatsApp Business App connection steps, this is usually a Meta configuration/eligibility/partner-onboarding issue, not a React button issue.

## Important remaining Coexistence work

This patch fixes the signup-mode misclassification and validates the resulting phone number. The uploaded project still does **not** implement the complete Coexistence data-sync pipeline: its webhook handler currently processes normal inbound messages/statuses but does not yet persist and process `history`, `smb_app_state_sync`, and `smb_message_echoes`, nor does it initiate the two `/{PHONE_NUMBER_ID}/smb_app_data` synchronization requests. Meta requires those steps for importing contacts/history and mirroring messages sent from the WhatsApp Business app. Do not assume historical chats or app-originated message echoes will appear in WA Rocket until that pipeline is implemented.

Meta also states that history synchronization must be initiated within 24 hours of onboarding and should be captured/processed asynchronously. Do not add automatic retries for these one-time sync calls without an idempotency design.

## Security: rotate credentials

The uploaded archive contained `.env` files. Treat every credential stored in those files as exposed. Rotate the Meta App Secret, database password, JWT secret, webhook verify token, and any access tokens; regenerate the token-encryption key only after planning how to re-encrypt existing stored tokens (otherwise previously stored encrypted tokens become unreadable). Remove `.env` files from source control and keep production values only in Render/Vercel environment settings.
