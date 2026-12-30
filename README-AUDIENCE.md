# Audience API setup

## 1. Apply the database migration

Run `sql/audiences.sql` once against the same TiDB/MySQL database used by WA Rocket.
The migration creates `audiences` and `audience_contacts`. Each audience is scoped to
the authenticated `users.id`; contacts are deleted automatically when an audience
is deleted. A phone number is unique within one audience, but can exist in another.

## 2. Deploy

No new npm packages or environment variables are required. The API is mounted at
`/api/audiences` and uses the existing `access_token` authentication cookie.

## 3. API routes

- `GET /api/audiences`
- `POST /api/audiences` body: `{ "name": "Customers" }`
- `PUT /api/audiences/:id` body: `{ "name": "Updated name" }`
- `DELETE /api/audiences/:id`
- `GET /api/audiences/:id/contacts?search=&page=1&limit=100`
- `POST /api/audiences/:id/contacts` body: `{ "name": "Asha", "phone": "919876543210" }`
- `PUT /api/audiences/:id/contacts/:contactId`
- `DELETE /api/audiences/:id/contacts/:contactId`
- `POST /api/audiences/:id/contacts/import` multipart field `file` (CSV, max 10 MB)
- `POST /api/audiences/:id/mark-sent`

CSV must have `Name` and `phone` columns. Phone values should include country code;
spaces, parentheses, dots and hyphens are removed. Invalid rows are skipped and
reported; duplicate numbers within the same audience are skipped and counted.

## 4. Last sent timestamp

`POST /:id/mark-sent` updates `last_sent_at` for the authenticated user's audience.
Call this from the campaign workflow only after the campaign send is accepted by
Meta. It is deliberately not updated when contacts are merely imported or edited.

The contacts list endpoint supports server-side search and pagination. When called
without query parameters it returns up to 10,000 rows for compatibility with the
current frontend's client-side search and pagination.
