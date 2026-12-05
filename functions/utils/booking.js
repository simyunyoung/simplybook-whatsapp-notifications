const moment = require("moment-timezone");

function formatBookingVariables(booking) {
  const startTime = moment(booking.start_date_time);

  const formattedVariables = {
    client: booking.client_name || "Customer",
    date_start: startTime.format("DD-MM-YYYY"),
    week_day_start_short: startTime.format("ddd"),
    time_start: startTime.format("hh:mm A"),
    service: booking.event_name || "Service",
    provider: booking.unit_name || "Venue",
  };

  return formattedVariables;
}

function extractPhoneNumber(booking) {
  let phoneRaw = booking.client_phone;

  if (!phoneRaw && booking.comment && booking.comment.length > 0) {
    const commentText = booking.comment;
    const phoneMatch = commentText.match(/(?:\+?60)?(?:01[0-9]|012|013|014|015|016|017|018|019)[\s-]?[0-9]{3,4}[\s-]?[0-9]{4}/);
    if (phoneMatch) {
      phoneRaw = phoneMatch[0];
    }
  }

  if (!phoneRaw) {
    return null;
  }

  return phoneRaw.replace(/[^0-9]/g, "");
}

module.exports = { formatBookingVariables, extractPhoneNumber };
