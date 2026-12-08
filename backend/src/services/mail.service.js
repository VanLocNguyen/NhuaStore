const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    throw new Error('Thiếu cấu hình SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS) trong file .env');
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

module.exports = {
  sendOtpEmail,
  sendPreOrderReminderEmail,
};
