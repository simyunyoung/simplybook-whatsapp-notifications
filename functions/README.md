# SimplyBook → WhatsApp Notification Webhook

This Firebase Cloud Function receives booking-related webhook events from [SimplyBook.me](https://simplybook.me), fetches booking details securely, formats the content, and sends a WhatsApp notification using the Meta WhatsApp Cloud API.

## 🌐 Supported Booking Events

- `create` → Sends confirmation message
- `change` → Sends reschedule message
- `cancel` → Sends cancellation message

## 🔐 Secret Configuration

Secrets are stored securely in **Google Cloud Secret Manager**:

| Secret Name            | Description                              |
|------------------------|------------------------------------------|
| `SIMPLYBOOK_WEBHOOK_LOGIN`     | Dedicated SimplyBook staff login                   |
| `SIMPLYBOOK_WEBHOOK_API_KEY`  | API User Key for the dedicated staff user                |
| `whatsapp-token`       | Meta WhatsApp Cloud API access token     |
| `whatsapp-phone-id`    | WhatsApp Business Account phone ID       |

> These are accessed dynamically in the code and should not be hardcoded.

For unattended login, use an API User Key belonging to the staff user in
`SIMPLYBOOK_WEBHOOK_LOGIN`. Store it as a new version of `SIMPLYBOOK_WEBHOOK_API_KEY` in
Secret Manager. Creating the first key enables email IP verification for
staff-password logins across the company, including other integrations.
Coordinate the change before creating that key.
[SimplyBook JSON-RPC admin guide](https://simplybook.me/agents/json-rpc-admin.md)

The webhook reads booking details using the REST admin API at
`https://user-api-v2.simplybook.asia`. Set `SIMPLYBOOK_REST_API_HOST` if the
account requires another REST host. SimplyBook still sends booking events
through the existing signed Callback URL. Set `SIMPLYBOOK_COMPANY_LOGIN`
to the company login used by the callback.
Each function instance reuses its token for up to 55 minutes and reads the
latest secret versions when it logs in.

## 📦 Project Structure

- `index.js` — Main Cloud Function handler
- Firebase initialized using `firebase-functions` v2 HTTPS trigger

## 🔁 Flow Summary

1. **Receive webhook** from SimplyBook:
   ```json
   {
     "booking_id": "8419",
     "notification_type": "cancel",
     "company": "your-company-login"
   }
   ```

2. **Process booking details**:
   - Fetch booking details from SimplyBook API.
   - Extract and format variables for WhatsApp templates.

3. **Send WhatsApp notification**:
   - Use the Meta WhatsApp Cloud API to send a message based on the booking event.

## 🛠️ Removed Features

- Test mode and related configurations have been removed to focus solely on production functionality.
