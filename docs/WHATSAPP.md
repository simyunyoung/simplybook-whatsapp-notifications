# WhatsApp setup

1. Set up a Meta app with WhatsApp Cloud API and a WhatsApp Business Account. Configure the sender and API access for your own account.
2. Create the [message templates](whatsapp-templates/README.md) and check that all three standard templates are approved in English (US).
3. Put the Meta access token, sender phone number ID, business account ID, app secret, and a verification token you choose in Google Cloud Secret Manager. Use the secret names in the [setup guide](../README.md).
4. Deploy the functions to your own Google Cloud project. Point Meta at your `whatsappStatusWebhook` URL, supply your verification token, and subscribe to the `messages` field.
5. Make a test booking with a phone number you control. In Cloud Logging, match the outbound WhatsApp message ID to a `delivered` status.

The default local phone normalization assumes Malaysia (country code `60`). If your bookings use another country’s local phone format, adjust and test the normalization before going live. International numbers should include the country code. The booking handler falls back to Malaysian mobile numbers in booking notes when the structured phone is empty, and requires a structured customer name before sending.
