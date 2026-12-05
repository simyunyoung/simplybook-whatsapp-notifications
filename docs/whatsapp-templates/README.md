# WhatsApp templates

Create the following message templates in WhatsApp Manager under your own WhatsApp Business Account. Use English (US), submit them as Utility templates, and wait for approval before sending a test booking event.

| Template name | Body example with positional placeholders |
| --- | --- |
| `booking_confirmation_v2` | Hi {{1}}, your booking on {{2}} ({{3}}) at {{4}} for {{5}} at {{6}} is confirmed. |
| `booking_reschedule_v2` | Hi {{1}}, your {{2}} booking has moved to {{3}} ({{4}}) at {{5}}, at {{6}}. |
| `booking_cancellation_v2` | Hi {{1}}, your {{2}} booking on {{3}} ({{4}}) at {{5}} was cancelled. |

For the review examples, use fictional names and booking details. Keep the positional fields in the order shown. You can add static buttons for your own reschedule or new-booking page if those pages are available to customers.

## Optional per-booking payment link

Leave the Pay Now flow disabled until you have verified a payment link from your SimplyBook invoice and both additional templates are approved.

- Create `booking_confirmation_payment_v1` and `booking_reschedule_payment_v1` with the same body fields as their corresponding standard templates.
- Add **Pay Now** as the first and only dynamic URL button, with your HTTPS URL prefix followed by the dynamic variable. Use a synthetic example URL for review.
- Set `WHATSAPP_PAYMENT_URL_PREFIX` to that same HTTPS prefix, including its trailing slash. Set `WHATSAPP_PAYMENT_TEMPLATES_ENABLED=true` on the booking webhook when ready.
