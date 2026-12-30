# Temporary Meta test-account registration endpoint

This endpoint is temporary. It requires the normal WA Rocket login cookie and is disabled unless `META_TEST_REGISTRATION_ENABLED=true` is set in Render.

## Deploy
1. Commit and deploy the updated backend.
2. In Render, add `META_TEST_REGISTRATION_ENABLED=true`.
3. Confirm `WA_TOKEN_ENCRYPTION_KEY` is the same valid 64-character hex key already used by this deployment. Do not rotate it if existing encrypted account tokens depend on it.
4. Sign in to WA Rocket as the account whose user ID should own this WhatsApp sender (in this case, user ID 1).

## Postman request
- Method: `POST`
- URL: `https://YOUR-RENDER-SERVICE.onrender.com/api/whatsapp/test-account/register`
- Authentication: use the logged-in browser session's `access_token` cookie. Easiest: open Postman, add a Cookie header named `access_token` with the current login JWT value. Never share that cookie.
- Header: `Content-Type: application/json`
- Body -> raw -> JSON:

```json
{
  "wabaId": "YOUR_META_TEST_WABA_ID",
  "phoneNumberId": "YOUR_META_TEST_PHONE_NUMBER_ID",
  "displayPhoneNumber": "YOUR_TEST_DISPLAY_PHONE_NUMBER",
  "accessToken": "YOUR_META_ACCESS_TOKEN"
}
```

`businessId` is optional. The endpoint uses the authenticated user's ID; it does not accept a user ID from the request body. It verifies the access token against Meta before saving and encrypts the token using the backend's AES-256-GCM utility.

## Verify in TiDB

```sql
SELECT id, user_id, waba_id, phone_number_id, display_phone_number,
       verified_name, quality_rating, status, onboarding_type
FROM whatsapp_accounts
WHERE user_id = 1;
```

## Immediately after success
1. Set `META_TEST_REGISTRATION_ENABLED=false` in Render (or remove the variable) and redeploy/restart.
2. Remove the temporary endpoint code from `src/routes/whatsappRoutes.js` and deploy again.
3. Do not leave the endpoint enabled. Never send access tokens in screenshots, logs, or chat.
