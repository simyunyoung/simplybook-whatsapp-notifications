const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { getSecret } = require('./services/gcp');
const { hasValidSignature } = require('./services/webhook-signature');
const { getBookingDetails, getPaymentLink } = require('./services/simplybook');
const { sendWhatsAppMessage, getWhatsappTemplates, sendRawTextMessage, normalizePhone, validatePhone, paymentTemplates, getPaymentButtonSuffix } = require('./services/whatsapp');
const { formatBookingVariables, extractPhoneNumber } = require('./utils/booking');

admin.initializeApp();

// Booking Actions
const ACTION_CREATE = 'create';
const ACTION_CANCEL = 'cancel';
const ACTION_CHANGE = 'change';

// Template Names
const TEMPLATE_CONFIRMATION = 'booking_confirmation_v2';
const TEMPLATE_CANCELLATION = 'booking_cancellation_v2';
const TEMPLATE_RESCHEDULE = 'booking_reschedule_v2';

// Company Login
const COMPANY_LOGIN = process.env.SIMPLYBOOK_COMPANY_LOGIN;

const ENABLE_WA_LOGGING = true; // toggle if needed

async function logOutgoingMessage(data) {
  if (!ENABLE_WA_LOGGING) return;
  try {
    const ref = admin.firestore().collection('whatsapp_outgoing_messages').doc(data.message_id || `${Date.now()}-${Math.random()}`);
    await ref.set({
      ...data,
      created_at: new Date().toISOString()
    }, { merge: true });
    console.log('🗄️ Stored outgoing message log');
  } catch (e) {
    console.log('⚠️ Failed to store outgoing message:', e.code);
    // Also write a lightweight failure record
    try {
      await admin.firestore().collection('whatsapp_outgoing_messages_failed').add({
        error: 'Operation failed',
        at: new Date().toISOString(),
        payload_meta: { source: data.source, message_id: data.message_id }
      });
    } catch (nested) {
      console.log('⚠️ Nested Firestore failure logging skipped:', nested.code);
    }
  }
}

exports.getTemplates = onRequest({ region: "asia-southeast1", invoker: "private" }, async (req, res) => {
  try {
    console.log("🔎 Fetching WhatsApp templates...");
    const whatsappToken = await getSecret("whatsapp-token");
    const businessAccountId = await getSecret("WHATSAPP_BUSINESS_ACCOUNT_ID");

    const templates = await getWhatsappTemplates(whatsappToken, businessAccountId);

    res.status(200).json(templates);
  } catch (error) {
    console.error('WhatsApp template lookup failed', { status: error.response?.status, code: error.response?.data?.error?.code });
    res.status(500).json({ success: false, error: 'Failed to fetch WhatsApp templates' });
  }
});

async function verifyCallback(provider, rawBody, signature, secretName, metadataValid = true) {
  let result = 'missing';
  if (signature) {
    try {
      const secret = await getSecret(secretName);
      result = hasValidSignature(rawBody, signature, secret)
        ? (metadataValid ? 'valid' : 'invalid_metadata')
        : 'invalid';
    } catch (error) {
      result = 'secret_unavailable';
    }
  }
  console.info('Webhook signature check', { provider, result });
  return result;
}

// Main webhook handler
exports.simplybookWebhook = onRequest({ region: "asia-southeast1" }, async (req, res) => {

  if (req.method !== 'POST') return res.set('Allow', 'POST').sendStatus(405);

  if (!COMPANY_LOGIN) {
    console.error('SimplyBook company login is missing from the environment');
    return res.sendStatus(503);
  }

  const signature = req.get('X-Signature');
  const { booking_id, notification_type, company, webhook_timestamp: timestamp } = req.body || {};
  const action = notification_type || ACTION_CREATE;
  const bookingIdForLog = /^[1-9]\d*$/.test(String(booking_id)) ? String(booking_id) : undefined;
  const eventTypeForLog = [ACTION_CREATE, ACTION_CHANGE, ACTION_CANCEL, 'notify'].includes(action) ? action : 'unknown';

  try {
    const now = Date.now() / 1000;
    // Allow for provider retries while timestamp validation is in place.
    const timestampValid = Number.isSafeInteger(Number(timestamp)) &&
      Number(timestamp) <= now + 300 && Number(timestamp) >= now - 48 * 3600;
    const metadataValid = company === COMPANY_LOGIN && !!bookingIdForLog && timestampValid && !!notification_type;
    const verification = await verifyCallback('simplybook', req.rawBody, signature,
      'SIMPLYBOOK_WEBHOOK_SIGNING_SECRET', metadataValid);
    if (verification !== 'valid') {
      return res.sendStatus(verification === 'secret_unavailable' ? 503 : 403);
    }
    if (!bookingIdForLog || (company && company !== COMPANY_LOGIN)) return res.sendStatus(400);
    if (![ACTION_CREATE, ACTION_CHANGE, ACTION_CANCEL].includes(action)) return res.sendStatus(204);
    const booking = await getBookingDetails(booking_id, COMPANY_LOGIN);
    const phone = extractPhoneNumber(booking);

    if (!phone || !booking.client_name) {
      console.log("⚠️ Skipping response: Missing client name or phone number for booking:", booking.booking_id);
      return res.status(200).send("No client name or phone number provided. Skipping WhatsApp notification.");
    }


    const vars = formatBookingVariables(booking);

    let templateName = TEMPLATE_CONFIRMATION;
    if (action === ACTION_CANCEL) templateName = TEMPLATE_CANCELLATION;
    else if (action === ACTION_CHANGE) templateName = TEMPLATE_RESCHEDULE;

    let paymentSuffix;
    const invoice = booking.invoice;
    const paymentTemplate = paymentTemplates[templateName];
    if (process.env.WHATSAPP_PAYMENT_TEMPLATES_ENABLED === 'true' && paymentTemplate &&
        invoice?.id && invoice.payment_received === false &&
        !['canceled', 'cancelled', 'cancelled_by_timeout', 'refunded', 'void'].includes(invoice.status)) {
      try {
        const link = invoice.payment_link || await getPaymentLink(invoice.id, COMPANY_LOGIN);
        paymentSuffix = getPaymentButtonSuffix(link);
      } catch (error) {
        console.warn('SimplyBook payment link lookup failed', { bookingId: bookingIdForLog, status: error.response?.status });
      }
      if (paymentSuffix) templateName = paymentTemplate;
      else console.warn('No usable payment link for unpaid booking', { bookingId: bookingIdForLog });
    }

    const whatsappToken = await getSecret("whatsapp-token");
    const phoneId = await getSecret("whatsapp-phone-id");

    console.log("🔑 WhatsApp credentials retrieved");

    try {
      const whatsappResp = await sendWhatsAppMessage(phone, templateName, vars, whatsappToken, phoneId, paymentSuffix);
      console.log("WhatsApp send accepted", { bookingId: bookingIdForLog, template: templateName, messageId: whatsappResp?.messages?.[0]?.id });
      // Log outgoing
      const msg = whatsappResp?.messages?.[0];
      await logOutgoingMessage({
        source: 'simplybookWebhook',
        template: templateName,
        booking_id: bookingIdForLog || null,
        event_type: eventTypeForLog,
        message_id: msg?.id || null
      });
      res.status(200).send("WhatsApp message sent");
    } catch (whatsappError) {
      console.error('WhatsApp send failed', {
        bookingId: bookingIdForLog,
        eventType: eventTypeForLog,
        status: whatsappError.response?.status,
        code: whatsappError.response?.data?.error?.code || whatsappError.code,
      });
      return res.status(502).send('WhatsApp send failed');
    }
  } catch (error) {
    console.error('Booking notification failed', {
      status: error.response?.status,
      code: error.code,
      providerCode: error.response?.data?.code,
    });
    res.status(500).send('Error processing booking');
  }
});

exports.debugWhatsapp = onRequest({ region: "asia-southeast1", invoker: "private" }, async (req, res) => {
  const { phone, text, template } = req.body || {};
  if (!phone) return res.status(400).json({ success: false, error: 'phone required' });
  try {
    const whatsappToken = await getSecret('whatsapp-token');
    const phoneId = await getSecret('whatsapp-phone-id');
    const norm = normalizePhone(phone);
    const validation = validatePhone(norm);
    if (!validation.valid) return res.status(400).json({ success: false, error: 'invalid phone', detail: validation });

    let result;
    if (text) {
      result = await sendRawTextMessage(norm, text, whatsappToken, phoneId);
    } else if (template) {
      // Minimal vars placeholder; user must supply vars object if needed
      const vars = req.body.vars || {};
      result = await sendWhatsAppMessage(norm, template, vars, whatsappToken, phoneId);
    } else {
      return res.status(400).json({ success: false, error: 'Provide text or template' });
    }
    const msg = result?.messages?.[0];
    await logOutgoingMessage({
      source: 'debugWhatsapp',
      template: template || null,
      message_id: msg?.id || null
    });
    res.status(200).json({ success: true, normalized: norm, api_response: result });
  } catch (e) {
    console.error('WhatsApp debug send failed', { status: e.response?.status, code: e.response?.data?.error?.code || e.code });
    res.status(500).json({ success: false, error: 'WhatsApp debug send failed' });
  }
});

exports.whatsappStatusWebhook = onRequest({ region: "asia-southeast1" }, async (req, res) => {
  // Verification (GET)
  if (req.method === 'GET') {
    let VERIFY_TOKEN;
    try {
      VERIFY_TOKEN = await getSecret('WHATSAPP_VERIFY_TOKEN');
    } catch (e) {
      console.log('❌ Failed to load WHATSAPP_VERIFY_TOKEN from Secret Manager:', e.code);
      return res.sendStatus(500);
    }
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
      console.log('✅ Webhook verified');
      return res.status(200).send(challenge);
    } else {
      console.warn('WhatsApp webhook verification failed');
      return res.sendStatus(403);
    }
  }

  if (req.method !== 'POST') return res.set('Allow', 'GET, POST').sendStatus(405);

  const signature = req.get('X-Hub-Signature-256');
  try {
    const verification = await verifyCallback('meta', req.rawBody,
      signature?.startsWith('sha256=') ? signature.slice(7) : undefined, 'WHATSAPP_APP_SECRET');
    if (verification !== 'valid') {
      return res.sendStatus(verification === 'secret_unavailable' ? 503 : 403);
    }
    const body = req.body || {};
    const entries = body.entry || [];
    const collected = [];
    for (const e of entries) {
      const changes = e.changes || [];
      for (const c of changes) {
        const value = c.value || {};
        const statuses = value.statuses || [];
        statuses.forEach(s => {
          collected.push({
            id: s.id ?? null,
            status: s.status ?? null,
            timestamp: s.timestamp ?? null,
            pricing: s.pricing ?? null,
            error_codes: Array.isArray(s.errors) ? s.errors.map(error => error.code).filter(Number.isInteger) : []
          });
        });
      }
    }
    if (collected.length === 0) {
      console.log('ℹ️ No statuses found in payload');
    } else {
      console.log('WhatsApp delivery statuses', collected.map(({ id, status }) => ({ messageId: id, status })));
    }

    // Optional: store in Firestore for later analysis
    try {
      if (collected.length) {
        const batch = admin.firestore().batch();
        const colRef = admin.firestore().collection('whatsapp_status_logs');
        collected.forEach(s => {
          batch.set(colRef.doc(s.id || `${Date.now()}-${Math.random()}`), {
            ...s,
            received_at: new Date().toISOString()
          }, { merge: true });
        });
        await batch.commit();
        console.log('🗄️ Stored statuses in Firestore');
      }
    } catch (storeErr) {
      console.log('⚠️ Failed to store statuses:', storeErr.code);
    }

    res.status(200).json({ success: true });
  } catch (err) {
    console.error('WhatsApp status webhook failed', { code: err.code });
    res.status(500).json({ success: false, error: 'WhatsApp status webhook failed' });
  }
});

exports.whatsappHealth = onRequest({ region: "asia-southeast1", invoker: "private" }, async (_req, res) => {
  try {
    const requiredSecrets = ['whatsapp-token','whatsapp-phone-id','WHATSAPP_VERIFY_TOKEN'];
    const status = {};
    for (const s of requiredSecrets) {
      try { await getSecret(s); status[s] = 'ok'; } catch { status[s] = 'missing'; }
    }
    return res.status(200).json({ success: true, secrets: status });
  } catch (e) {
    return res.status(500).json({ success: false, error: 'Operation failed' });
  }
});

exports.whatsappDiagnostics = onRequest({ region: "asia-southeast1", invoker: "private" }, async (_req, res) => {
  const report = { timestamp: new Date().toISOString() };
  // Check secrets
  const secretNames = ['whatsapp-token','whatsapp-phone-id','WHATSAPP_VERIFY_TOKEN','SIMPLYBOOK_WEBHOOK_LOGIN','SIMPLYBOOK_WEBHOOK_API_KEY'];
  report.secrets = {};
  for (const name of secretNames) {
    try { await getSecret(name); report.secrets[name] = 'ok'; } catch (e) { report.secrets[name] = 'missing'; }
  }
  // Firestore write test
  try {
    const testRef = admin.firestore().collection('whatsapp_diagnostics').doc();
    await testRef.set({ created_at: new Date().toISOString(), note: 'diagnostic ping' });
    report.firestore_write = 'ok';
  } catch (e) {
    report.firestore_write = 'failed';
  }
  // Recent outgoing messages
  try {
    const snap = await admin.firestore().collection('whatsapp_outgoing_messages').orderBy('created_at','desc').limit(5).get();
    report.recent_outgoing = snap.docs.map(d => ({ id: d.id, message_id: d.get('message_id'), template: d.get('template'), created_at: d.get('created_at') }));
  } catch (e) { report.recent_outgoing = 'failed'; }
  // Recent statuses
  try {
    const sSnap = await admin.firestore().collection('whatsapp_status_logs').orderBy('received_at','desc').limit(5).get();
    report.recent_statuses = sSnap.docs.map(d => ({ id: d.id, status: d.get('status'), message_id: d.get('id'), received_at: d.get('received_at') }));
  } catch (e) { report.recent_statuses = 'failed'; }
  return res.status(200).json(report);
});
