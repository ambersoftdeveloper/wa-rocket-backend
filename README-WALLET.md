# WA Rocket prepaid wallet

## Pricing and accounting

- Fixed charge: **₹1.50 per outgoing WhatsApp message accepted by Meta**.
- The admin wallet is the platform's funded reserve. Every accepted outbound message debits both the sender user's credit wallet and the central admin wallet by ₹1.50.
- Admin credit allocation adds spending credits to a user; it does not move cash out of the admin reserve. The admin reserve is charged when messages are sent.
- Definite Meta HTTP 4xx rejections and local pre-request failures are refunded automatically. Network errors and 5xx responses are ambiguous, so the debit is retained for reconciliation rather than risking a free duplicate send.
- Campaign sends and direct text sends use the same wallet charging service.

## Database migration

Run `sql/wallet-system.sql` **once** on the existing TiDB database before deploying the backend. Back up the database first. The migration changes `users.credits` to a decimal balance, creates wallet accounts and the immutable transaction ledger, creates the admin wallet, and seeds each existing user's wallet from their current `credits` value.

## Admin operations

- `/api/wallet/admin/fund` records funds received into the central admin wallet. This is a manual funding/adjustment workflow; it is not an online payment gateway integration.
- `/api/wallet/admin/allocate` adds credits to a user.
- `/api/wallet/admin/overview` lists the central reserve and user balances.

All wallet routes require an authenticated session. Admin endpoints additionally verify `users.is_admin = 1` on the server.
