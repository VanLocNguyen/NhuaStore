/**
 * @fileoverview Tuyến đường (Routes) quản lý danh sách sản phẩm yêu thích (Wishlist) của người dùng.
 * Mount tại `/api/wishlist`. Toàn bộ route yêu cầu đăng nhập (`requireAuth`).
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth } = require('../middlewares/auth.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth);

/**
 * GET /api/wishlist
 * Lấy danh sách sản phẩm yêu thích của người dùng hiện tại.
 * Yêu cầu đăng nhập (`requireAuth`). Kèm thông tin thương hiệu, trạng thái Flash Sale và ảnh đại diện chính.
 */
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT wl.ma_yeu_thich, wl.ngay_luu, sp.*, th.ten_thuong_hieu,
              (sp.gia_flash_sale IS NOT NULL
               AND sp.flash_sale_bat_dau <= NOW()
               AND sp.flash_sale_ket_thuc >= NOW()
               AND sp.flash_sale_so_luong > 0) AS dang_flash_sale,
              (SELECT ha.duong_dan_anh FROM hinh_anh_san_pham ha
               WHERE ha.ma_san_pham = sp.ma_san_pham
               ORDER BY ha.la_anh_chinh DESC LIMIT 1) AS anh_chinh
       FROM danh_sach_yeu_thich wl
       JOIN san_pham sp ON sp.ma_san_pham = wl.ma_san_pham
       JOIN thuong_hieu th ON th.ma_thuong_hieu = sp.ma_thuong_hieu
       WHERE wl.ma_nguoi_dung = $1 AND sp.da_xoa = false
       ORDER BY wl.ngay_luu DESC`,
      [req.user.ma_nguoi_dung]
    );
    return sendSuccess(res, rows, 'Lấy danh sách yêu thích thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/wishlist/:maSanPham
 * Bật/tắt (toggle) trạng thái yêu thích đối với một sản phẩm:
 * - Nếu đã tồn tại trong danh sách: xóa cứng (Hard Delete) và trả về `{ liked: false }`.
 * - Nếu chưa tồn tại: kiểm tra sản phẩm hợp lệ rồi thêm mới và trả về `{ liked: true }`.
 * Yêu cầu đăng nhập (`requireAuth`).
 */
router.post('/:maSanPham', async (req, res, next) => {
  try {
    const { maSanPham } = req.params;
    // Kiểm tra xem người dùng đã lưu sản phẩm này vào wishlist trước đó chưa
    const existing = await db.query(
      `SELECT ma_yeu_thich FROM danh_sach_yeu_thich WHERE ma_nguoi_dung = $1 AND ma_san_pham = $2`,
      [req.user.ma_nguoi_dung, maSanPham]
    );

    if (existing.rows.length > 0) {
      // Đã yêu thích -> xóa cứng bản ghi để bỏ tim
      await db.query(`DELETE FROM danh_sach_yeu_thich WHERE ma_yeu_thich = $1`, [existing.rows[0].ma_yeu_thich]);
      return sendSuccess(res, { liked: false }, 'Đã bỏ khỏi danh sách yêu thích.');
    }

    // Xác minh sản phẩm tồn tại và chưa bị xóa mềm trước khi thêm vào wishlist
    const spRes = await db.query(
      `SELECT ma_san_pham FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [maSanPham]
    );
    if (spRes.rows.length === 0) {
      return sendError(res, 'Sản phẩm không tồn tại.', 404);
    }

    // Tạo bản ghi yêu thích mới
    await db.query(
      `INSERT INTO danh_sach_yeu_thich (ma_yeu_thich, ma_nguoi_dung, ma_san_pham) VALUES ($1, $2, $3)`,
      [uuidv4(), req.user.ma_nguoi_dung, maSanPham]
    );
    return sendSuccess(res, { liked: true }, 'Đã thêm vào danh sách yêu thích.', 201);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
