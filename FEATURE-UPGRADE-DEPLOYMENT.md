# WA Rocket feature upgrade deployment

## Included functionality

- Customer wallet top-up through the platform's single Razorpay merchant account.
- ₹1 paid = 1 wallet credit. Credits are added only after the backend verifies the Razorpay signature and confirms that Razorpay reports the payment as captured.
- Admin-configurable WhatsApp message cost (`wallet_settings.message_cost_credits`). The configured credit amount is charged for accepted messages; existing refund handling remains in place.
- 30-day subscription dates for newly registered and admin-created users. Existing users are assigned 30 days from the migration date. Admin accounts are exempt. Expired subscriptions are blocked at login and on authenticated API requests.
- Contact Us page opens the configured WA Rocket support WhatsApp number with a prefilled message.
- Frontend `/auth/me` session restoration parses the response and restores the user from the HttpOnly cookie.

## 1. Back up TiDB

Take a database backup before making schema changes.

## 2. Run the SQL migration once

Run `sql/feature-upgrade-2027-01.sql` against the existing WA Rocket database. This migration expects the existing wallet tables to have already been created by `sql/wallet-system.sql`. If the wallet tables do not exist yet, run `wallet-system.sql` first, then run the feature upgrade migration.

The migration gives existing non-admin users 30 days from the time it is run. If you do not want to grant this period to existing users, stop before the UPDATE statement and set subscription dates according to your own policy.

## 3. Backend environment variables

Set these in the Render backend service (do not commit `.env`):

- `RAZORPAY_KEY_ID` — Razorpay API key ID for your merchant account.
- `RAZORPAY_KEY_SECRET` — matching Razorpay API secret. Keep server-side only.
- `FRONTEND_URL` — exact HTTPS frontend origin, for example `https://app.example.com` (no trailing slash). Multiple origins may be comma-separated.
- `NODE_ENV=production`
- Keep the existing TiDB, JWT, Meta and encryption environment variables configured as before.

The Razorpay account is the platform's one merchant account. Customers do not connect their own Razorpay accounts.

## 4. Frontend environment variables

Set these in the frontend hosting/build environment:

- `VITE_API_URL` — backend API base URL including `/api`, for example `https://api.example.com/api`.
- `VITE_SUPPORT_WHATSAPP_NUMBER` — your support WhatsApp number in international format, digits only, including country code (for India, start with `91`; do not include `+`, spaces or hyphens).

Rebuild and redeploy the frontend after changing Vite environment variables.

## 5. Mobile login / cookie requirements

The browser must be able to send the backend's `access_token` cookie. Use HTTPS for both frontend and backend in production. The backend uses `SameSite=None; Secure` in production and CORS credentials. For best compatibility with iOS/Safari and browsers that restrict third-party cookies, put the frontend and API on the same site (for example `app.example.com` and `api.example.com`) or proxy `/api` through the frontend's site. Do not set the mobile frontend's API URL to `localhost`: on a phone, localhost refers to the phone itself.

For local testing on a phone, use the computer's LAN IP for the backend and configure CORS to allow the frontend origin. Production deployment should use HTTPS and the actual hosted frontend origin.

## 6. Razorpay dashboard

Use the Key ID and Key Secret from the same Razorpay account and mode (test or live). Test with test keys first. Switch both keys to live together only after a successful end-to-end test. Never place the Key Secret in frontend variables.

## 7. Test checklist

1. Sign in as admin and set message cost to 2 credits.
2. Sign in as a test customer, pay ₹100 using Razorpay test mode, and verify that exactly 100 credits appear.
3. Verify the payment is listed in the wallet transaction ledger.
4. Verify a successfully accepted WhatsApp message deducts 2 credits and a rejected message is refunded.
5. Verify the subscription banner shows remaining days for a customer and is hidden for admins.
6. Set a test user's `subscription_end_at` to a past date and confirm login and authenticated API access are blocked.
7. Refresh the frontend and test sign-in on desktop and mobile browsers.
8. Configure the support number and test the Contact Us WhatsApp link.

## Security note

The uploaded project archives contained `.env` files. Rotate credentials that were present in those files, especially the database password, JWT secret, Meta app secret/access tokens and token-encryption key. Keep all secrets only in the hosting provider's environment settings. The cleaned source archives intentionally exclude `.env`, `.git` and `node_modules`.
