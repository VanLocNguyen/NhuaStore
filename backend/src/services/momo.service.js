/**
 * Dịch vụ tích hợp cổng thanh toán MoMo API v2.
 * Hỗ trợ ký HMAC-SHA256, khởi tạo liên kết thanh toán (đơn thường, cọc Pre-order, tất toán),
 * xác thực chữ ký IPN webhook từ MoMo và gọi API hoàn tiền giao dịch.
 */
const crypto = require('crypto');
const axios = require('axios');

/**
 * Đọc và kiểm tra tính đầy đủ của các biến môi trường cấu hình MoMo,
 * đồng thời suy ra `redirectUrl` và `ipnUrl` phù hợp theo môi trường triển khai.
 *
 * @returns {{partnerCode: string, accessKey: string, secretKey: string, endpoint: string, redirectUrl: string, ipnUrl: string}}
 */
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

/**
 * Tạo chữ ký điện tử HMAC-SHA256 dạng hex theo chuẩn tài liệu MoMo v2.
 *
 * @param {string} rawSignature - Chuỗi tham số đã sắp xếp theo thứ tự bảng chữ cái của MoMo.
 * @param {string} secretKey - Khóa bí mật `MOMO_SECRET_KEY`.
 * @returns {string} Chữ ký hex 64 ký tự.
 */
function signHmacSha256(rawSignature, secretKey) {
  return crypto.createHmac('sha256', secretKey).update(rawSignature).digest('hex');
}

/**
 * Tạo liên kết thanh toán MoMo API v2 (hỗ trợ cả thanh toán đơn thường, đặt cọc Pre-order & tất toán).
 *
 * @param {object} params - Thông tin giao dịch cần thanh toán.
 * @param {string} params.orderId - Mã đơn hàng duy nhất gửi sang MoMo.
 * @param {string} params.requestId - Mã yêu cầu duy nhất cho lần tạo thanh toán.
 * @param {number|string} params.amount - Số tiền thanh toán (VNĐ).
 * @param {string} params.orderInfo - Mô tả ngắn hiển thị trên màn hình ví MoMo.
 * @param {any} [params.extraData=''] - Dữ liệu bổ sung (sẽ được JSON.stringify và mã hóa Base64).
 * @returns {Promise<object>} Phản hồi từ MoMo API (chứa `payUrl`, `resultCode`, `message`, ...).
 */
async function createPayment({ orderId, requestId, amount, orderInfo, extraData = '' }) {
  const cfg = ensureMoMoConfig();
  const requestType = 'captureWallet';
  // Mã hóa Base64 dữ liệu mở rộng để mang theo ngữ cảnh đơn hàng qua IPN callback
  const encodedExtra = extraData ? Buffer.from(JSON.stringify(extraData)).toString('base64') : '';

  // Ghép chuỗi rawSignature đúng thứ tự khóa quy định bởi MoMo API v2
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
 *
 * @param {object} body - Payload JSON nhận được từ webhook IPN của MoMo.
 * @returns {boolean} `true` nếu chữ ký hợp lệ khớp với chữ ký tính lại bằng secretKey.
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
 *
 * @param {object} params - Thông tin giao dịch cần hoàn tiền.
 * @param {string} params.orderId - Mã đơn hoàn tiền gửi sang MoMo.
 * @param {string} params.requestId - Mã yêu cầu duy nhất cho giao dịch hoàn.
 * @param {number|string} params.amount - Số tiền cần hoàn trả (VNĐ).
 * @param {number|string} params.transId - Mã giao dịch gốc (`transId`) của MoMo.
 * @param {string} params.description - Lý do hoàn tiền.
 * @returns {Promise<object>} Kết quả phản hồi từ API hoàn tiền MoMo.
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
