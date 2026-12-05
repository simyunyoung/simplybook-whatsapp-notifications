# SimplyBook WhatsApp Notifications

Sends WhatsApp confirmations, reschedule notices, and cancellations for bookings. Firebase Cloud Functions receive signed SimplyBook callbacks, read booking details through the SimplyBook Admin REST API, and send approved templates through Meta’s WhatsApp Cloud API. A separate Meta webhook records message statuses in Firestore.

## Booking messages

| SimplyBook event | WhatsApp message |
| --- | --- |
| Booking created | Booking confirmation |
| Booking changed | Reschedule confirmation |
| Booking cancelled | Cancellation with **Book Again** |
| Reminder | No WhatsApp message |

Bookings without a customer name or usable phone number are skipped.

The optional **Pay Now** flow applies to confirmations and reschedules. When SimplyBook reports payment received, the message keeps **To Reschedule**. When an invoice is unpaid and SimplyBook supplies a usable payment URL, the payment template shows **Pay Now**. If the URL is unavailable, the handler uses the existing template. Enable this flow only after both payment templates are approved in WhatsApp Manager.

## Setup

1. Install Node.js 22 and the Firebase CLI. Copy `.firebaserc.example` to `.firebaserc` and set your Firebase project ID.
2. Install the function dependencies with `npm ci --prefix functions`.
3. Create the secrets below in Google Cloud Secret Manager. Grant the functions’ runtime service account read access to the secrets it needs and access to Firestore.
4. Set `SIMPLYBOOK_COMPANY_LOGIN` to your company login in an ignored Firebase environment file, such as `functions/.env.<project-id>`.
5. Configure the SimplyBook Callback URL for booking creation, changes, and cancellations. In Meta, configure the WhatsApp status webhook and subscribe to the `messages` field.

| Secret name | Purpose |
| --- | --- |
| `SIMPLYBOOK_WEBHOOK_LOGIN` | Dedicated SimplyBook staff login with booking read access |
| `SIMPLYBOOK_WEBHOOK_API_KEY` | API User Key for that staff login |
| `SIMPLYBOOK_WEBHOOK_SIGNING_SECRET` | SimplyBook company Secret Key used to verify callbacks |
| `whatsapp-token` | Meta WhatsApp Cloud API access token |
| `whatsapp-phone-id` | Meta sender phone number ID |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | WhatsApp Business Account ID for template lookup |
| `WHATSAPP_VERIFY_TOKEN` | Token used during Meta callback setup |
| `WHATSAPP_APP_SECRET` | Meta App Secret used to verify status callbacks |

The REST API defaults to `https://user-api-v2.simplybook.asia`. Set `SIMPLYBOOK_REST_API_HOST` for another account region. Set `WHATSAPP_PAYMENT_TEMPLATES_ENABLED=true` on the booking webhook to enable the optional Pay Now flow. Set `WHATSAPP_PAYMENT_URL_PREFIX` to the HTTPS prefix configured in the approved payment templates, including its trailing slash.

## Deploy and verify

Deploy only the functions affected by a change. For example, to deploy the booking webhook:

```sh
firebase deploy --only functions:simplybookWebhook
```

The public callback functions are `simplybookWebhook` and `whatsappStatusWebhook`. The template, debug-send, health, and diagnostics functions require authenticated IAM access. Keep secrets out of Git and verify permissions after deployment. See [Security and deployment](SECURITY.md) for details.

Check that both callback endpoints reject unsigned POST requests. Use a test environment and a phone number you control to verify an authorized test booking and its matching Meta delivery receipt. A successful send response means Meta accepted the message. A matching `delivered` status confirms delivery.

## Repository layout

- [`functions/index.js`](functions/index.js) — Firebase functions and webhook handlers
- [`functions/services/`](functions/services/) — SimplyBook REST, Meta WhatsApp, Secret Manager, and signature verification
- [`functions/utils/booking.js`](functions/utils/booking.js) — booking and phone formatting
- [`docs/WHATSAPP.md`](docs/WHATSAPP.md) — WhatsApp setup notes

## License

[MIT](LICENSE)
