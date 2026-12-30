# WhatsApp Template Manager

## New API endpoints
- `GET /api/whatsapp/accounts/:id/templates` — retrieves templates and Meta review statuses for the connected WABA.
- `POST /api/whatsapp/accounts/:id/templates` — submits a template to Meta for review. Body: `{ "name": "admission_open_2027", "language": "en", "category": "MARKETING", "components": [{ "type": "BODY", "text": "Hello {{1}}, admissions are open.", "example": { "body_text": [["Parent"]] } }] }`.
- `DELETE /api/whatsapp/accounts/:id/templates?name=admission_open_2027` — requests deletion from Meta.

All endpoints require authentication and verify that the WhatsApp account belongs to the signed-in user. The template manager currently creates BODY-only templates. Meta decides approval and may reject a submission; refresh the list to retrieve the latest status.

Campaign template selection is restricted to APPROVED templates supported by the current campaign sender. Meta permissions and WABA access are required.
