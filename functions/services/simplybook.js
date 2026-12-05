const axios = require("axios");
const { getSecret } = require("./gcp");

const api = axios.create({
  baseURL: process.env.SIMPLYBOOK_REST_API_HOST || "https://user-api-v2.simplybook.asia",
  timeout: 10000,
  maxRedirects: 0,
});
const tokenLifetimeMs = 55 * 60 * 1000;
const sessions = new Map();

async function login(company, login, password) {
  const { data } = await api.post("/admin/auth", { company, login, password });
  if (typeof data.token !== "string" || !data.token || data.require2fa) {
    throw new Error("SimplyBook REST login did not return a usable token");
  }
  return data.token;
}

function getSession(company) {
  const existing = sessions.get(company);
  if (existing && existing.expiresAt > Date.now()) return existing;

  const session = {
    expiresAt: Date.now() + tokenLifetimeMs,
    token: Promise.all([getSecret("SIMPLYBOOK_WEBHOOK_LOGIN"), getSecret("SIMPLYBOOK_WEBHOOK_API_KEY")])
      .then(([username, credential]) => login(company, username, credential))
      .catch(error => {
        if (sessions.get(company) === session) sessions.delete(company);
        throw error;
      }),
  };
  sessions.set(company, session);
  return session;
}

async function fetchBooking(bookingId, company, token) {
  const { data } = await api.get(`/admin/bookings/${encodeURIComponent(bookingId)}`, {
    headers: { "X-Company-Login": company, "X-Token": token },
  });
  const booking = data.data ?? data;
  if (!booking?.id || !booking.start_datetime) {
    throw new Error("SimplyBook REST response is missing booking details");
  }
  return {
    booking_id: booking.id,
    client_name: booking.client?.name,
    client_phone: booking.client?.phone,
    comment: booking.comment,
    start_date_time: booking.start_datetime,
    event_name: booking.service?.name,
    unit_name: booking.provider?.name,
    invoice: booking.invoice,
  };
}

async function withToken(company, request) {
  const session = getSession(company);
  const token = await session.token;
  try {
    return await request(token);
  } catch (error) {
    if (![401, 419].includes(error.response?.status)) throw error;
    if (sessions.get(company) === session) sessions.delete(company);
    const newToken = await getSession(company).token;
    return request(newToken);
  }
}

function getBookingDetails(bookingId, company) {
  return withToken(company, token => fetchBooking(bookingId, company, token));
}

async function getPaymentLink(invoiceId, company) {
  const { data } = await withToken(company, token =>
    api.get(`/admin/invoices/${encodeURIComponent(invoiceId)}/payment-link`, {
      headers: { "X-Company-Login": company, "X-Token": token },
    })
  );
  return data.link;
}

module.exports = { getBookingDetails, getPaymentLink };
