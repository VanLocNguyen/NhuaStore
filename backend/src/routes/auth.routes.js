const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { ACCOUNT_STATUS, ROLES, RULES } = require('../config/constants');
const { requireAuth } = require('../middlewares/auth.middleware');
const { sendSuccess, sendError } = require('../utils/response');
const { sendOtpEmail } = require('../services/mail.service');

const router = express.Router();

function generate6DigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function signTokens(user) {
  const accessToken = jwt.sign(
    { sub: user.ma_nguoi_dung, role: user.vai_tro },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' }
  );
  const refreshToken = jwt.sign(
    { sub: user.ma_nguoi_dung, type: 'refresh' },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );
  return { accessToken, refreshToken };
}

/**
 * Helper xác thực OTP dùng chung (Đăng ký 2.5.1, Đổi TT nhạy cảm, Xác nhận COD > 3tr 2.5.3)
 */
async function verifyUserOtp({ client, userId, otpCode, expectedType }) {
  const { rows } = await client.query(
    `SELECT ma_nguoi_dung, otp_code_hash, otp_loai, otp_het_han, otp_so_lan_sai, otp_khoa_den
     FROM nguoi_dung WHERE ma_nguoi_dung = $1 FOR UPDATE`,
    [userId]
  );
  if (rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy tài khoản.' };

  const user = rows[0];
  if (user.otp_khoa_den && new Date(user.otp_khoa_den) > new Date()) {
    return { ok: false, status: 423, message: 'Bạn đã nhập sai OTP quá 5 lần. Tạm khóa xác thực trong 15 phút.' };
  }
  if (!user.otp_code_hash || !user.otp_het_han || new Date(user.otp_het_han) < new Date()) {
    return { ok: false, status: 400, message: 'Mã OTP đã hết hạn (5 phút). Vui lòng gửi lại mã mới.' };
  }
  if (expectedType && user.otp_loai !== expectedType) {
    return { ok: false, status: 400, message: 'Mã OTP không khớp mục đích xác thực.' };
  }

  const isMatch = await bcrypt.compare(String(otpCode), user.otp_code_hash);
  if (!isMatch) {
    const nextAttempts = (user.otp_so_lan_sai || 0) + 1;
    const lockUntil =
      nextAttempts >= RULES.MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + RULES.LOCKOUT_MINUTES * 60 * 1000)
        : null;

    await client.query(
      `UPDATE nguoi_dung SET otp_so_lan_sai = $1, otp_khoa_den = $2 WHERE ma_nguoi_dung = $3`,
      [lockUntil ? 0 : nextAttempts, lockUntil, user.ma_nguoi_dung]
    );

    if (lockUntil) {
      return { ok: false, status: 423, message: 'Nhập sai OTP 5 lần liên tiếp. Đã tạm khóa xác thực 15 phút.' };
    }
    return {
      ok: false,
      status: 400,
      message: `Mã OTP không chính xác (${nextAttempts}/${RULES.MAX_FAILED_ATTEMPTS} lần).`,
    };
  }

  await client.query(
    `UPDATE nguoi_dung
     SET otp_code_hash = NULL, otp_loai = NULL, otp_het_han = NULL, otp_so_lan_sai = 0, otp_khoa_den = NULL
     WHERE ma_nguoi_dung = $1`,
    [user.ma_nguoi_dung]
  );

  return { ok: true };
}

/**
 * 2.5.1 — Đăng ký tài khoản & gửi OTP 6 số (hiệu lực 5 phút)
 */
router.post('/register', async (req, res, next) => {
  try {
    const { email, mat_khau, ho_ten, so_dien_thoai } = req.body;
    if (!email || !mat_khau || !ho_ten) {
      return sendError(res, 'Vui lòng nhập đầy đủ email, mật khẩu và họ tên.', 400);
    }
    if (String(mat_khau).length < 6) {
      return sendError(res, 'Mật khẩu phải có ít nhất 6 ký tự.', 400);
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return sendError(res, 'Định dạng email không hợp lệ.', 400);
    }

    const existing = await db.query(
      `SELECT ma_nguoi_dung FROM nguoi_dung WHERE LOWER(email) = LOWER($1) OR ($2::text IS NOT NULL AND so_dien_thoai = $2)`,
      [email.trim(), so_dien_thoai ? so_dien_thoai.trim() : null]
    );
    if (existing.rows.length > 0) {
      return sendError(res, 'Email hoặc số điện thoại đã được sử dụng.', 409);
    }

    const passwordHash = await bcrypt.hash(mat_khau, 10);
    const otpCode = generate6DigitOtp();
    const otpHash = await bcrypt.hash(otpCode, 10);
    const otpExpireAt = new Date(Date.now() + RULES.OTP_EXPIRE_MINUTES * 60 * 1000);
    const userId = uuidv4();

    await db.query(
      `INSERT INTO nguoi_dung (
        ma_nguoi_dung, email, mat_khau_hash, ho_ten, so_dien_thoai,
        vai_tro, trang_thai_tai_khoan, otp_code_hash, otp_loai, otp_het_han, otp_so_lan_sai
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'DANG_KY', $9, 0)`,
      [
        userId,
        email.trim().toLowerCase(),
        passwordHash,
        ho_ten.trim(),
        so_dien_thoai ? so_dien_thoai.trim() : null,
        ROLES.CUSTOMER,
        ACCOUNT_STATUS.UNVERIFIED,
        otpHash,
        otpExpireAt,
      ]
    );

    await sendOtpEmail({ to: email.trim(), fullName: ho_ten.trim(), otpCode, purpose: 'Đăng ký tài khoản' });

    return sendSuccess(
      res,
      { ma_nguoi_dung: userId, email: email.trim().toLowerCase() },
      'Đăng ký thành công. Mã OTP 6 số đã được gửi tới email của bạn (hiệu lực 5 phút).',
      201
    );
  } catch (err) {
    return next(err);
  }
});

/**
 * Gửi lại OTP đăng ký
 */
router.post('/resend-otp', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return sendError(res, 'Vui lòng cung cấp email.', 400);

    const { rows } = await db.query(
      `SELECT ma_nguoi_dung, email, ho_ten, trang_thai_tai_khoan, otp_khoa_den
       FROM nguoi_dung WHERE LOWER(email) = LOWER($1)`,
      [email.trim()]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy tài khoản.', 404);

    const user = rows[0];
    if (user.trang_thai_tai_khoan === ACCOUNT_STATUS.ACTIVE) {
      return sendError(res, 'Tài khoản đã được xác thực trước đó.', 400);
    }
    if (user.otp_khoa_den && new Date(user.otp_khoa_den) > new Date()) {
      return sendError(res, 'Tài khoản đang tạm khóa xác thực OTP trong 15 phút.', 423);
    }

    const otpCode = generate6DigitOtp();
    const otpHash = await bcrypt.hash(otpCode, 10);
    const otpExpireAt = new Date(Date.now() + RULES.OTP_EXPIRE_MINUTES * 60 * 1000);

    await db.query(
      `UPDATE nguoi_dung SET otp_code_hash = $1, otp_loai = 'DANG_KY', otp_het_han = $2, otp_so_lan_sai = 0
       WHERE ma_nguoi_dung = $3`,
      [otpHash, otpExpireAt, user.ma_nguoi_dung]
    );

    await sendOtpEmail({ to: user.email, fullName: user.ho_ten, otpCode, purpose: 'Đăng ký tài khoản' });
    return sendSuccess(res, null, 'Đã gửi lại mã OTP 6 số mới (hiệu lực 5 phút).');
  } catch (err) {
    return next(err);
  }
});

/**
 * 2.5.1 — Xác thực OTP đăng ký (sai 5 lần -> tạm khóa 15 phút)
 */
router.post('/verify-otp', async (req, res, next) => {
  try {
    const { email, otp_code } = req.body;
    if (!email || !otp_code) {
      return sendError(res, 'Vui lòng nhập email và mã OTP 6 số.', 400);
    }

    const userLookup = await db.query(
      `SELECT ma_nguoi_dung FROM nguoi_dung WHERE LOWER(email) = LOWER($1)`,
      [email.trim()]
    );
    if (userLookup.rows.length === 0) {
      return sendError(res, 'Không tìm thấy tài khoản.', 404);
    }

    const result = await db.withTransaction(async (client) => {
      const check = await verifyUserOtp({
        client,
        userId: userLookup.rows[0].ma_nguoi_dung,
        otpCode: otp_code,
        expectedType: 'DANG_KY',
      });
      if (!check.ok) return check;

      await client.query(
        `UPDATE nguoi_dung SET trang_thai_tai_khoan = $1 WHERE ma_nguoi_dung = $2`,
        [ACCOUNT_STATUS.ACTIVE, userLookup.rows[0].ma_nguoi_dung]
      );
      return { ok: true };
    });

    if (!result.ok) {
      return sendError(res, result.message, result.status);
    }

    return sendSuccess(res, null, 'Xác thực OTP thành công. Tài khoản đã chuyển sang trạng thái HOẠT_ĐỘNG.');
  } catch (err) {
    return next(err);
  }
});

/**
 * 2.5.2 — Đăng nhập (sai 5 lần khóa 15p) & Đồng bộ cộng dồn giỏ hàng LocalStorage lên CSDL
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, mat_khau, guest_cart = [] } = req.body;
    if (!email || !mat_khau) {
      return sendError(res, 'Vui lòng nhập email và mật khẩu.', 400);
    }

    const { rows } = await db.query(
      `SELECT ma_nguoi_dung, email, mat_khau_hash, ho_ten, gioi_tinh, ngay_sinh, so_dien_thoai, vai_tro, hang_thanh_vien,
              diem_tich_luy, tong_chi_tieu, anh_dai_dien, trang_thai_tai_khoan,
              so_lan_dang_nhap_sai, khoa_den_thoi_gian
       FROM nguoi_dung WHERE LOWER(email) = LOWER($1)`,
      [email.trim()]
    );
    if (rows.length === 0) {
      return sendError(res, 'Email hoặc mật khẩu không chính xác.', 401);
    }

    const user = rows[0];
    if (user.trang_thai_tai_khoan === ACCOUNT_STATUS.UNVERIFIED) {
      return sendError(res, 'Tài khoản chưa xác thực OTP. Vui lòng xác thực trước khi đăng nhập.', 403);
    }
    if (user.trang_thai_tai_khoan === ACCOUNT_STATUS.LOCKED) {
      return sendError(res, 'Tài khoản đã bị Quản trị viên khóa.', 403);
    }
    if (user.khoa_den_thoi_gian && new Date(user.khoa_den_thoi_gian) > new Date()) {
      return sendError(res, 'Tài khoản đang tạm khóa 15 phút do đăng nhập sai 5 lần liên tiếp.', 423);
    }

    const validPassword = await bcrypt.compare(mat_khau, user.mat_khau_hash);
    if (!validPassword) {
      const nextFails = (user.so_lan_dang_nhap_sai || 0) + 1;
      const lockUntil =
        nextFails >= RULES.MAX_FAILED_ATTEMPTS
          ? new Date(Date.now() + RULES.LOCKOUT_MINUTES * 60 * 1000)
          : null;

      await db.query(
        `UPDATE nguoi_dung SET so_lan_dang_nhap_sai = $1, khoa_den_thoi_gian = $2 WHERE ma_nguoi_dung = $3`,
        [lockUntil ? 0 : nextFails, lockUntil, user.ma_nguoi_dung]
      );

      if (lockUntil) {
        return sendError(res, 'Đăng nhập sai 5 lần liên tiếp. Tài khoản đã bị tạm khóa 15 phút.', 423);
      }
      return sendError(res, `Email hoặc mật khẩu không chính xác (${nextFails}/${RULES.MAX_FAILED_ATTEMPTS}).`, 401);
    }

    const { accessToken, refreshToken } = signTokens(user);
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

    await db.withTransaction(async (client) => {
      await client.query(
        `UPDATE nguoi_dung
         SET so_lan_dang_nhap_sai = 0, khoa_den_thoi_gian = NULL, refresh_token_hash = $1
         WHERE ma_nguoi_dung = $2`,
        [refreshTokenHash, user.ma_nguoi_dung]
      );

      // Đồng bộ cộng dồn giỏ hàng tạm LocalStorage lên CSDL
      if (Array.isArray(guest_cart) && guest_cart.length > 0) {
        for (const item of guest_cart) {
          const qty = Number(item.so_luong || 0);
          if (!item.ma_san_pham || qty <= 0) continue;
          const spExists = await client.query(
            `SELECT ma_san_pham FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
            [item.ma_san_pham]
          );
          if (spExists.rows.length === 0) continue;

          await client.query(
            `INSERT INTO gio_hang (ma_muc_gio_hang, ma_nguoi_dung, ma_san_pham, so_luong)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (ma_nguoi_dung, ma_san_pham)
             DO UPDATE SET so_luong = gio_hang.so_luong + EXCLUDED.so_luong, ngay_cap_nhat = NOW()`,
            [uuidv4(), user.ma_nguoi_dung, item.ma_san_pham, qty]
          );
        }
      }
    });

    return sendSuccess(
      res,
      {
        accessToken,
        refreshToken,
        user: {
          ma_nguoi_dung: user.ma_nguoi_dung,
          email: user.email,
          ho_ten: user.ho_ten,
          gioi_tinh: user.gioi_tinh,
          ngay_sinh: user.ngay_sinh,
          so_dien_thoai: user.so_dien_thoai,
          vai_tro: user.vai_tro,
          hang_thanh_vien: user.hang_thanh_vien,
          diem_tich_luy: user.diem_tich_luy,
          tong_chi_tieu: user.tong_chi_tieu,
          anh_dai_dien: user.anh_dai_dien,
        },
      },
      'Đăng nhập thành công.'
    );
  } catch (err) {
    return next(err);
  }
});

/**
 * Cấp lại Access Token từ Refresh Token
 */
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return sendError(res, 'Thiếu refresh token.', 400);

    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const { rows } = await db.query(
      `SELECT ma_nguoi_dung, vai_tro, trang_thai_tai_khoan, refresh_token_hash
       FROM nguoi_dung WHERE ma_nguoi_dung = $1`,
      [decoded.sub]
    );
    if (rows.length === 0 || !rows[0].refresh_token_hash) {
      return sendError(res, 'Phiên đăng nhập không hợp lệ.', 401);
    }

    const user = rows[0];
    if (user.trang_thai_tai_khoan !== ACCOUNT_STATUS.ACTIVE) {
      return sendError(res, 'Tài khoản đang bị khóa.', 403);
    }

    const match = await bcrypt.compare(refreshToken, user.refresh_token_hash);
    if (!match) return sendError(res, 'Refresh token không khớp.', 401);

    const tokens = signTokens(user);
    const newHash = await bcrypt.hash(tokens.refreshToken, 10);
    await db.query(`UPDATE nguoi_dung SET refresh_token_hash = $1 WHERE ma_nguoi_dung = $2`, [
      newHash,
      user.ma_nguoi_dung,
    ]);

    return sendSuccess(res, tokens, 'Làm mới phiên đăng nhập thành công.');
  } catch (err) {
    return sendError(res, 'Refresh token đã hết hạn hoặc không hợp lệ.', 401);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await db.query(`UPDATE nguoi_dung SET refresh_token_hash = NULL WHERE ma_nguoi_dung = $1`, [
      req.user.ma_nguoi_dung,
    ]);
    return sendSuccess(res, null, 'Đăng xuất thành công.');
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ma_nguoi_dung, email, ho_ten, gioi_tinh, ngay_sinh, so_dien_thoai, vai_tro, hang_thanh_vien,
              diem_tich_luy, tong_chi_tieu, anh_dai_dien, trang_thai_tai_khoan, ngay_tao
       FROM nguoi_dung WHERE ma_nguoi_dung = $1`,
      [req.user.ma_nguoi_dung]
    );
    return sendSuccess(res, rows[0], 'Lấy thông tin tài khoản thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * Yêu cầu gửi OTP cho hành động nhạy cảm (DOI_THONG_TIN hoặc XAC_NHAN_COD > 3.000.000đ)
 */
router.post('/request-otp', requireAuth, async (req, res, next) => {
  try {
    const loai = req.body.loai === 'XAC_NHAN_COD' ? 'XAC_NHAN_COD' : 'DOI_THONG_TIN';
    const purpose =
      loai === 'XAC_NHAN_COD'
        ? 'Xác nhận đơn COD trên 3.000.000 VNĐ'
        : 'Thay đổi thông tin tài khoản nhạy cảm';

    const { rows } = await db.query(
      `SELECT otp_khoa_den FROM nguoi_dung WHERE ma_nguoi_dung = $1`,
      [req.user.ma_nguoi_dung]
    );
    if (rows[0]?.otp_khoa_den && new Date(rows[0].otp_khoa_den) > new Date()) {
      return sendError(res, 'Bạn đang bị tạm khóa xác thực OTP trong 15 phút.', 423);
    }

    const otpCode = generate6DigitOtp();
    const otpHash = await bcrypt.hash(otpCode, 10);
    const otpExpireAt = new Date(Date.now() + RULES.OTP_EXPIRE_MINUTES * 60 * 1000);

    await db.query(
      `UPDATE nguoi_dung
       SET otp_code_hash = $1, otp_loai = $2, otp_het_han = $3, otp_so_lan_sai = 0
       WHERE ma_nguoi_dung = $4`,
      [otpHash, loai, otpExpireAt, req.user.ma_nguoi_dung]
    );

    await sendOtpEmail({ to: req.user.email, fullName: req.user.ho_ten, otpCode, purpose });
    return sendSuccess(res, { loai }, `Đã gửi mã OTP 6 số (${purpose}) tới email của bạn.`);
  } catch (err) {
    return next(err);
  }
});

/**
 * Cập nhật hồ sơ (bắt buộc OTP nếu thay đổi SĐT)
 */
router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const { ho, ten, ho_ten, gioi_tinh, ngay_sinh, so_dien_thoai, anh_dai_dien, otp_code } = req.body;
    const mergedName =
      ho !== undefined || ten !== undefined
        ? [String(ho || '').trim(), String(ten || '').trim()].filter(Boolean).join(' ')
        : ho_ten;
    const isChangingPhone =
      so_dien_thoai !== undefined && so_dien_thoai !== req.user.so_dien_thoai;

    const result = await db.withTransaction(async (client) => {
      if (isChangingPhone) {
        if (!otp_code) {
          return { ok: false, status: 400, message: 'Đổi số điện thoại yêu cầu mã OTP xác thực.' };
        }
        const check = await verifyUserOtp({
          client,
          userId: req.user.ma_nguoi_dung,
          otpCode: otp_code,
          expectedType: 'DOI_THONG_TIN',
        });
        if (!check.ok) return check;
      }

      const { rows } = await client.query(
        `UPDATE nguoi_dung
         SET ho_ten = COALESCE($1, ho_ten),
             gioi_tinh = COALESCE($2, gioi_tinh),
             ngay_sinh = COALESCE($3, ngay_sinh),
             so_dien_thoai = COALESCE($4, so_dien_thoai),
             anh_dai_dien = CASE WHEN $5::boolean THEN $6 ELSE anh_dai_dien END
         WHERE ma_nguoi_dung = $7
         RETURNING ma_nguoi_dung, email, ho_ten, gioi_tinh, ngay_sinh, so_dien_thoai, vai_tro, hang_thanh_vien, diem_tich_luy, tong_chi_tieu, anh_dai_dien`,
        [
          mergedName || null,
          gioi_tinh || null,
          ngay_sinh || null,
          so_dien_thoai || null,
          anh_dai_dien !== undefined,
          anh_dai_dien || null,
          req.user.ma_nguoi_dung,
        ]
      );
      return { ok: true, user: rows[0] };
    });

    if (!result.ok) return sendError(res, result.message, result.status);
    return sendSuccess(res, result.user, 'Cập nhật thông tin cá nhân thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * Đổi mật khẩu
 */
router.put('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { mat_khau_cu, mat_khau_moi } = req.body;
    if (!mat_khau_cu || !mat_khau_moi || String(mat_khau_moi).length < 6) {
      return sendError(res, 'Mật khẩu mới phải có ít nhất 6 ký tự.', 400);
    }

    const { rows } = await db.query(
      `SELECT mat_khau_hash FROM nguoi_dung WHERE ma_nguoi_dung = $1`,
      [req.user.ma_nguoi_dung]
    );
    const valid = await bcrypt.compare(mat_khau_cu, rows[0].mat_khau_hash);
    if (!valid) return sendError(res, 'Mật khẩu hiện tại không chính xác.', 400);

    const nextHash = await bcrypt.hash(mat_khau_moi, 10);
    await db.query(
      `UPDATE nguoi_dung SET mat_khau_hash = $1, refresh_token_hash = NULL WHERE ma_nguoi_dung = $2`,
      [nextHash, req.user.ma_nguoi_dung]
    );

    return sendSuccess(res, null, 'Đổi mật khẩu thành công.');
  } catch (err) {
    return next(err);
  }
});

router.verifyUserOtp = verifyUserOtp;
module.exports = router;
