# WA Rocket feature upgrade

## Included
- Customer wallet top-up through Razorpay Checkout (UPI/cards/methods enabled on the Razorpay account).
- Server-side Razorpay order creation, payment signature verification and payment-status verification before wallet credit.
- Conversion: ₹1 = 1 wallet credit.
- Admin-configurable credits charged per WhatsApp message accepted by Meta. The amount charged is recorded and the same amount is refunded for a rejected message.
- 30-day user subscription. New registrations and admin-created users start with 30 days. Login and authenticated API requests are blocked after expiry. Admin accounts are exempt.
- Subscription days remaining banner in the dashboard.
- Contact Us page that opens a prefilled WhatsApp chat with the configured support number.
- Fixed AuthContext `/auth/me` handling so cookie-authenticated users are restored on page refresh.

## Database migration
1. Take a TiDB backup.
2. Run `sql/feature-upgrade-2027-01.sql` once.
3. Existing users are assigned 30 days from the migration date. Review this policy before running if existing customers should receive a different expiry date.

## Backend environment
Set these on Render (backend service), never in frontend variables:
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `FRONTEND_URL` = exact deployed frontend origin(s), comma-separated if needed.
- `NODE_ENV=production`
- Existing `JWT_SECRET` and database environment variables.

Use Razorpay test credentials first. Configure the Razorpay account and enable the payment methods you intend to accept. The application credits a wallet only after the browser signature is validated and Razorpay reports the payment as `captured`.

## Frontend environment
Set on the frontend hosting provider:
- `VITE_API_URL` = backend API base URL, e.g. `https://api.example.com/api` (must end in `/api`).
- `VITE_SUPPORT_WHATSAPP_NUMBER` = support number with country code and digits only, e.g. `919876543210`.

## Mobile session expiry
Do not use `localhost` as the backend URL on a phone. On a phone, `localhost` means the phone itself. Use the deployed HTTPS backend URL or the computer's LAN IP for local testing. For production, the most reliable cookie setup is to serve frontend and backend from the same site (for example `app.example.com` and `api.example.com`, both HTTPS), set `FRONTEND_URL` to the exact frontend origin, and retain credentialed requests. Some mobile browsers restrict third-party cookies when frontend and API are on unrelated sites.

## Important notes
- Existing wallet balances are preserved; do not rerun the original wallet bootstrap SQL after users have begun spending credits because it may create unexpected reconciliation issues.
- Razorpay credentials must be private. Never commit `.env` files or put the secret in `VITE_*` variables.
- The support WhatsApp number is a configuration value and must be supplied by the operator.
- The payment flow should be tested end-to-end in Razorpay test mode before going live.
