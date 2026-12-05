const { createHmac, timingSafeEqual } = require('node:crypto');

function hasValidSignature(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' ||
      !/^[a-fA-F0-9]{64}$/.test(signature) || !secret) return false;

  const expected = createHmac('sha256', secret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

module.exports = { hasValidSignature };
