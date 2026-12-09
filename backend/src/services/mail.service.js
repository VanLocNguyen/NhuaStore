/**
 * Dịch vụ gửi email qua giao thức SMTP (sử dụng Nodemailer).
 * Phục vụ các luồng gửi mã OTP xác thực/khôi phục mật khẩu/COD giá trị cao,
 * gửi thông báo nhắc tất toán đơn Pre-order về kho và cảnh báo tồn kho thấp cho nội bộ.
 */
const nodemailer = require('nodemailer');

// Bộ nhớ đệm singleton cho đối tượng transporter để tái sử dụng kết nối SMTP
let transporter = null;

/**
 * Khởi tạo (lười) và trả về đối tượng Nodemailer transporter từ biến môi trường SMTP.
 * Ném lỗi 503 nếu chưa cấu hình đầy đủ thông số SMTP hoặc vẫn để giá trị mẫu (placeholder).
 *
 * @returns {import('nodemailer').Transporter} Đối tượng transporter sẵn sàng gửi email.
 */
function getTransporter() {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  // Phát hiện trường hợp quên cấu hình hoặc vẫn giữ nguyên giá trị mẫu trong .env
  const isPlaceholder =
    !SMTP_HOST ||
    !SMTP_USER ||
    !SMTP_PASS ||
    String(SMTP_USER).includes('your_email') ||
    String(SMTP_PASS).includes('your_app_password');
  if (isPlaceholder) {
    const err = new Error(
      'Chưa cấu hình SMTP Email (SMTP_HOST, SMTP_USER, SMTP_PASS) trong biến môi trường để gửi mã OTP.'
    );
    err.statusCode = 503;
    throw err;
  }

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: String(SMTP_SECURE) === 'true',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });

  return transporter;
}

/**
 * Gửi email chứa mã OTP 6 chữ số cho người dùng (đăng ký, quên mật khẩu hoặc xác nhận COD).
 *
 * @param {object} params - Thông tin gửi email OTP.
 * @param {string} params.to - Địa chỉ email người nhận.
 * @param {string} [params.fullName] - Họ tên hiển thị trong lời chào.
 * @param {string} params.otpCode - Mã OTP 6 chữ số cần gửi.
 * @param {string} [params.purpose='Xác thực tài khoản'] - Mục đích sử dụng mã OTP.
 * @returns {Promise<void>}
 */
async function sendOtpEmail({ to, fullName, otpCode, purpose = 'Xác thực tài khoản' }) {
  const mailer = getTransporter();
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  await mailer.sendMail({
    from,
    to,
    subject: `[Nhựa Store] Mã OTP ${purpose}: ${otpCode}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0f172a; margin-top: 0;">Nhựa Store — ${purpose}</h2>
        <p>Xin chào <strong>${fullName || 'bạn'}</strong>,</p>
        <p>Mã OTP 6 số của bạn là:</p>
        <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2563eb; background: #eff6ff; padding: 14px; text-align: center; border-radius: 6px;">
          ${otpCode}
        </div>
        <p style="margin-top: 16px; color: #475569; font-size: 13px;">
          Mã có hiệu lực trong <strong>5 phút</strong>. Nhập sai quá <strong>5 lần</strong> sẽ bị tạm khóa <strong>15 phút</strong>.
        </p>
      </div>
    `,
  });
}

/**
 * Gửi email thông báo hàng Pre-order đã về kho và nhắc khách hàng tất toán phần tiền còn lại trong 7 ngày.
 *
 * @param {object} params - Thông tin đơn Pre-order cần nhắc tất toán.
 * @param {string} params.to - Email khách hàng.
 * @param {string} params.fullName - Họ tên khách hàng.
 * @param {string} params.orderCode - Mã hiển thị đơn hàng.
 * @param {number|string} params.remainingAmount - Số tiền còn lại cần tất toán (VNĐ).
 * @param {string|Date} params.deadline - Thời hạn chót để hoàn tất thanh toán.
 * @returns {Promise<void>}
 */
async function sendPreOrderReminderEmail({ to, fullName, orderCode, remainingAmount, deadline }) {
  const mailer = getTransporter();
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  await mailer.sendMail({
    from,
    to,
    subject: `[Nhựa Store] Hàng Pre-order ${orderCode} đã về kho — Nhắc tất toán trong 7 ngày`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0f172a; margin-top: 0;">Mô hình Pre-order của bạn đã về kho!</h2>
        <p>Xin chào <strong>${fullName}</strong>,</p>
        <p>Đơn đặt trước <strong>${orderCode}</strong> đã về kho Nhựa Store. Vui lòng thanh toán phần tiền còn lại <strong>${Number(remainingAmount).toLocaleString('vi-VN')} VNĐ</strong> trước ngày <strong>${new Date(deadline).toLocaleString('vi-VN')}</strong>.</p>
        <p style="color: #b91c1c; font-size: 13px;">Lưu ý: Sau 7 ngày không tất toán, hệ thống sẽ tự động hủy đơn cọc theo chính sách Pre-order.</p>
      </div>
    `,
  });
}

/**
 * Gửi email bảng tổng hợp cảnh báo các sản phẩm chạm ngưỡng tồn kho khả dụng thấp cho Staff/Admin.
 *
 * @param {object} params - Dữ liệu gửi cảnh báo tồn kho.
 * @param {string} params.to - Địa chỉ email nhân viên/quản trị viên nhận cảnh báo.
 * @param {Array<{ten_san_pham: string, so_luong_kha_dung: number, so_luong_ton_kho: number}>} params.items - Danh sách sản phẩm sắp hết hàng.
 * @returns {Promise<void>}
 */
async function sendLowStockAlertEmail({ to, items }) {
  const mailer = getTransporter();
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  // Dựng các dòng bảng HTML cho từng sản phẩm tồn kho thấp
  const rowsHtml = items
    .map(
      (p) =>
        `<tr><td style="padding:6px 10px;border:1px solid #e2e8f0;">${p.ten_san_pham}</td><td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right;font-weight:bold;color:#dc2626;">${p.so_luong_kha_dung}</td><td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right;">${p.so_luong_ton_kho}</td></tr>`
    )
    .join('');

  await mailer.sendMail({
    from,
    to,
    subject: `[Nhựa Store] Cảnh báo ${items.length} sản phẩm chạm ngưỡng tồn kho thấp`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0f172a; margin-top: 0;">Cảnh báo tồn kho dưới ngưỡng an toàn</h2>
        <p>Hệ thống ghi nhận <strong>${items.length}</strong> sản phẩm đang ở mức tồn khả dụng thấp:</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f8fafc;">
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left;">Sản phẩm</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right;">Khả dụng</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right;">Vật lý</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `,
  });
}

module.exports = {
  sendOtpEmail,
  sendPreOrderReminderEmail,
  sendLowStockAlertEmail,
};
