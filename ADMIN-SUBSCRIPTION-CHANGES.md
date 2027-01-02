WA Rocket backend changes

1. GET /api/users now returns subscriptionEndAt for the admin user listing.
2. PUT /api/users/:id/subscription updates subscription_end_at. It is protected by the existing authentication and administrator-only middleware.
3. Create/edit user endpoints no longer accept or modify credits or api_key from the Manage Users form. New users still start with zero wallet balance and receive the existing 30-day subscription period.

Database: subscription_start_at and subscription_end_at must already exist from the previous wa-rocket-feature-upgrade.sql migration. If you have not run that migration, back up TiDB and run it before deploying this backend.

Deploy this backend to Render. Preserve your existing Render environment variables; do not upload a .env file containing secrets.
