const crypto = require('crypto');
const axios = require('axios');

function ensureMoMoConfig() {
  const { MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY, MOMO_ENDPOINT } = process.env;
  if (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY) {
    throw new Error('Thiếu cấu hình MoMo (MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY) trong file .env');
  }
  const publicOrigin = (process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
  return {
    partnerCode: MOMO_PARTNER_CODE,
    accessKey: MOMO_ACCESS_KEY,
    secretKey: MOMO_SECRET_KEY,
    endpoint: (MOMO_ENDPOINT || 'https://test-payment.momo.vn/v2/gateway/api').replace(/\/$/, ''),
    redirectUrl:
      process.env.MOMO_REDIRECT_URL ||
      (publicOrigin ? `${publicOrigin}/checkout/result` : 'http://localhost:5173/checkout/result'),
    ipnUrl:
      process.env.MOMO_IPN_URL ||
      (publicOrigin ? `${publicOrigin}/api/webhooks/momo` : 'http://localhost:5000/api/webhooks/momo'),
  };
}

function signHmacSha256(rawSignature, secretKey) {
  return crypto.createHmac('sha256', secretKey).update(rawSignature).digest('hex');
}

/**
 * Tạo liên kết thanh toán MoMo API v2 (hỗ trợ cả thanh toán đơn thường, đặt cọc Pre-order & tất toán).
 */
async function createPayment({ orderId, requestId, amount, orderInfo, extraData = '' }) {
  const cfg = ensureMoMoConfig();
  const requestType = 'captureWallet';
  const encodedExtra = extraData ? Buffer.from(JSON.stringify(extraData)).toString('base64') : '';

  const rawSignature = [
    `accessKey=${cfg.accessKey}`,
    `amount=${amount}`,
    `extraData=${encodedExtra}`,
    `ipnUrl=${cfg.ipnUrl}`,
    `orderId=${orderId}`,
    `orderInfo=${orderInfo}`,
    `partnerCode=${cfg.partnerCode}`,
    `redirectUrl=${cfg.redirectUrl}`,
    `requestId=${requestId}`,
    `requestType=${requestType}`,
  ].join('&');

  const signature = signHmacSha256(rawSignature, cfg.secretKey);

  const payload = {
    partnerCode: cfg.partnerCode,
    partnerName: 'Nhựa Store',
    storeId: 'NhuaStore',
    requestId,
    amount: Number(amount),
    orderId,
    orderInfo,
    redirectUrl: cfg.redirectUrl,
    ipnUrl: cfg.ipnUrl,
    lang: 'vi',
    requestType,
    autoCapture: true,
    extraData: encodedExtra,
    signature,
  };

  const { data } = await axios.post(`${cfg.endpoint}/create`, payload, { timeout: 15000 });
  return data;
}

/**
 * Xác thực chữ ký IPN callback từ MoMo để đảm bảo toàn vẹn thanh toán.
 */
function verifyIpnSignature(body) {
  const cfg = ensureMoMoConfig();
  const rawSignature = [
    `accessKey=${cfg.accessKey}`,
    `amount=${body.amount}`,
    `extraData=${body.extraData || ''}`,
    `message=${body.message || ''}`,
    `orderId=${body.orderId}`,
    `orderInfo=${body.orderInfo || ''}`,
    `orderType=${body.orderType || ''}`,
    `partnerCode=${body.partnerCode}`,
    `payType=${body.payType || ''}`,
    `requestId=${body.requestId}`,
    `responseTime=${body.responseTime}`,
    `resultCode=${body.resultCode}`,
    `transId=${body.transId}`,
  ].join('&');

  const expected = signHmacSha256(rawSignature, cfg.secretKey);
  return expected === body.signature;
}

/**
 * Gọi API hoàn tiền MoMo (Quy trình 2.5.5 hủy đơn online & 2.5.6 Admin duyệt hoàn tiền đổi trả).
 */
async function refundPayment({ orderId, requestId, amount, transId, description }) {
  const cfg = ensureMoMoConfig();
  const rawSignature = [
    `accessKey=${cfg.accessKey}`,
    `amount=${amount}`,
    `description=${description}`,
    `orderId=${orderId}`,
    `partnerCode=${cfg.partnerCode}`,
    `requestId=${requestId}`,
    `transId=${transId}`,
  ].join('&');

  const signature = signHmacSha256(rawSignature, cfg.secretKey);

  const { data } = await axios.post(
    `${cfg.endpoint}/refund`,
    {
      partnerCode: cfg.partnerCode,
      orderId,
      requestId,
      amount: Number(amount),
      transId: Number(transId),
      lang: 'vi',
      description,
      signature,
    },
    { timeout: 15000 }
  );

  return data;
}

module.exports = {
  createPayment,
  verifyIpnSignature,
  refundPayment,
};
