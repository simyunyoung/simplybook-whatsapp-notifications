const axios = require("axios");

// This object defines the order of parameters for each template.
const templateParams = {
  booking_confirmation_v2: ['client', 'date_start', 'week_day_start_short', 'time_start', 'service', 'provider'],
  booking_cancellation_v2: ['client', 'service', 'date_start', 'week_day_start_short', 'time_start'],
  booking_reschedule_v2: ['client', 'service', 'date_start', 'week_day_start_short', 'time_start', 'provider'],
};

const paymentTemplates = {
  booking_confirmation_v2: 'booking_confirmation_payment_v1',
  booking_reschedule_v2: 'booking_reschedule_payment_v1',
};

for (const [standard, payment] of Object.entries(paymentTemplates)) {
  templateParams[payment] = templateParams[standard];
}

const paymentUrlPrefix = process.env.WHATSAPP_PAYMENT_URL_PREFIX;

function getPaymentButtonSuffix(link) {
  if (!paymentUrlPrefix?.startsWith('https://') || !paymentUrlPrefix.endsWith('/') ||
      typeof link !== 'string' || !link.startsWith(paymentUrlPrefix)) return undefined;
  const suffix = link.slice(paymentUrlPrefix.length);
  if (!suffix || /^[/\\?#]/.test(suffix) || /[\s\\]/.test(suffix)) return undefined;
  return suffix;
}

// Helper: normalize phone to international format without '+'
function normalizePhone(phone, defaultCountryCode = '60') {
  if (!phone) return null;
  let p = phone.replace(/[^0-9]/g, '');
  // If starts with 00 replace with country code removal of leading zeros
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0') && !p.startsWith(defaultCountryCode)) {
    // Remove single leading 0 then prepend country code
    p = defaultCountryCode + p.slice(1);
  }
  return p;
}

function validatePhone(phone) {
  if (!phone) return { valid: false, reason: 'missing' };
  if (!/^\d{8,15}$/.test(phone)) return { valid: false, reason: 'invalid_format' };
  return { valid: true };
}

async function sendRawTextMessage(phone, bodyText, whatsappToken, phoneId) {
  const normalized = normalizePhone(phone);
  const validation = validatePhone(normalized);
  if (!validation.valid) throw new Error(`Phone validation failed: ${validation.reason}`);
  const payload = {
    messaging_product: 'whatsapp',
    to: normalized,
    type: 'text',
    text: { body: bodyText }
  };
  const resp = await axios.post(`https://graph.facebook.com/v23.0/${phoneId}/messages`, payload, {
    headers: { Authorization: `Bearer ${whatsappToken}`, 'Content-Type': 'application/json' }
  });
  return resp.data;
}

async function sendWhatsAppMessage(phone, templateName, vars, whatsappToken, phoneId, paymentSuffix) {
  const params = templateParams[templateName];
  if (!params) {
    throw new Error(`Template "${templateName}" is not defined in templateParams.`);
  }


  const normalizedPhone = normalizePhone(phone);
  const validation = validatePhone(normalizedPhone);
  if (!validation.valid) {
    throw new Error(`Phone validation failed: ${validation.reason}`);
  }

  const messageData = {
    messaging_product: "whatsapp",
    to: normalizedPhone,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: "en_US"
      },
      components: [{
        type: "body",
        parameters: params.map(param => ({
          type: "text",
          text: vars[param] || " " // Use a space if a variable is missing
        }))
      }]
    }
  };


  if (Object.values(paymentTemplates).includes(templateName)) {
    if (!paymentSuffix) throw new Error('Payment template requires a payment link');
    messageData.template.components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: paymentSuffix }],
    });
  }

  const whatsappResp = await axios.post(
    `https://graph.facebook.com/v23.0/${phoneId}/messages`,
    messageData,
    {
      headers: {
        Authorization: `Bearer ${whatsappToken}`,
        "Content-Type": "application/json",
      },
    }
  );

  return whatsappResp.data;
}

async function getWhatsappTemplates(whatsappToken, businessAccountId) {
  const response = await axios.get(
    `https://graph.facebook.com/v23.0/${businessAccountId}/message_templates`,
    {
      headers: {
        Authorization: `Bearer ${whatsappToken}`,
      },
      params: {
        fields: 'name,status,category,language,components'
      }
    }
  );
  return response.data;
}

module.exports = { sendWhatsAppMessage, getWhatsappTemplates, sendRawTextMessage, normalizePhone, validatePhone, paymentTemplates, getPaymentButtonSuffix };
