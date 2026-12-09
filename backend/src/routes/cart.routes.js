/**
 * @fileoverview Tuyến đường (Routes) quản lý giỏ hàng của người dùng đã đăng nhập.
 * Mount tại `/api/cart`. Toàn bộ route yêu cầu xác thực (`requireAuth`).
 * Hỗ trợ cả sản phẩm có sẵn (tồn kho khả dụng) lẫn sản phẩm Pre-order (slot đặt cọc).
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth } = require('../middlewares/auth.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth);

/**
 * GET /api/cart
 * Lấy danh sách sản phẩm trong giỏ hàng của người dùng hiện tại, sắp xếp theo thời gian cập nhật mới nhất.
 * Yêu cầu đăng nhập (`requireAuth`). Trả về kèm thông tin giá, tồn kho/slot Pre-order, trạng thái Flash Sale và ảnh chính.
 */
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT gh.ma_muc_gio_hang, gh.ma_san_pham, gh.so_luong, gh.ngay_cap_nhat,
              sp.ten_san_pham, sp.duong_dan_slug, sp.gia_niem_yet, sp.gia_khuyen_mai,
              sp.so_luong_kha_dung, sp.trang_thai_hang, sp.la_pre_order,
              sp.tien_coc_pre_order, sp.ty_le_coc_pre_order,
              sp.so_slot_pre_order, sp.cap_do_grade, sp.gia_flash_sale,
              th.ten_thuong_hieu,
              (sp.gia_flash_sale IS NOT NULL
               AND sp.flash_sale_bat_dau <= NOW()
               AND sp.flash_sale_ket_thuc >= NOW()
               AND sp.flash_sale_so_luong > 0) AS dang_flash_sale,
              (SELECT ha.duong_dan_anh FROM hinh_anh_san_pham ha
               WHERE ha.ma_san_pham = sp.ma_san_pham
               ORDER BY ha.la_anh_chinh DESC LIMIT 1) AS anh_chinh
       FROM gio_hang gh
       JOIN san_pham sp ON sp.ma_san_pham = gh.ma_san_pham
       JOIN thuong_hieu th ON th.ma_thuong_hieu = sp.ma_thuong_hieu
       WHERE gh.ma_nguoi_dung = $1 AND sp.da_xoa = false
       ORDER BY gh.ngay_cap_nhat DESC`,
      [req.user.ma_nguoi_dung]
    );
    return sendSuccess(res, rows, 'Lấy giỏ hàng thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/cart
 * Thêm sản phẩm vào giỏ hàng (hoặc cộng dồn số lượng nếu sản phẩm đã có trong giỏ).
 * Yêu cầu đăng nhập (`requireAuth`). Kiểm tra tồn kho khả dụng / slot Pre-order trước khi ghi CSDL.
 */
router.post('/', async (req, res, next) => {
  try {
    // Kiểm tra mã sản phẩm và số lượng nguyên dương
    const { ma_san_pham, so_luong = 1 } = req.body;
    const qty = Number(so_luong);
    if (!ma_san_pham || !Number.isInteger(qty) || qty <= 0) {
      return sendError(res, 'Sản phẩm hoặc số lượng không hợp lệ.', 400);
    }

    // Truy vấn sản phẩm và xác định giới hạn số lượng tối đa theo loại hàng (Pre-order hoặc hàng có sẵn)
    const spRes = await db.query(
      `SELECT ma_san_pham, ten_san_pham, la_pre_order, trang_thai_hang, so_luong_kha_dung, so_slot_pre_order
       FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [ma_san_pham]
    );
    if (spRes.rows.length === 0) return sendError(res, 'Sản phẩm không tồn tại.', 404);
    const sp = spRes.rows[0];
    const maxAvail = sp.la_pre_order ? Number(sp.so_slot_pre_order || 0) : Number(sp.so_luong_kha_dung || 0);
    if (maxAvail <= 0 || (!sp.la_pre_order && sp.trang_thai_hang === 'HET_HANG')) {
      return sendError(
        res,
        sp.la_pre_order ? 'Sản phẩm Pre-order đã hết slot đặt cọc.' : 'Sản phẩm hiện đã hết hàng.',
        409
      );
    }

    // Kiểm tra tổng số lượng sau khi cộng dồn không vượt quá số lượng khả dụng
    const curCart = await db.query(
      `SELECT so_luong FROM gio_hang WHERE ma_nguoi_dung = $1 AND ma_san_pham = $2`,
      [req.user.ma_nguoi_dung, ma_san_pham]
    );
    const currentQty = Number(curCart.rows[0]?.so_luong || 0);
    if (currentQty + qty > maxAvail) {
      return sendError(
        res,
        `Số lượng tối đa có thể đặt cho "${sp.ten_san_pham}" là ${maxAvail}.`,
        409
      );
    }

    // Thêm mới hoặc cộng dồn số lượng bằng UPSERT (ON CONFLICT)
    await db.query(
      `INSERT INTO gio_hang (ma_muc_gio_hang, ma_nguoi_dung, ma_san_pham, so_luong)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (ma_nguoi_dung, ma_san_pham)
       DO UPDATE SET so_luong = gio_hang.so_luong + EXCLUDED.so_luong, ngay_cap_nhat = NOW()`,
      [uuidv4(), req.user.ma_nguoi_dung, ma_san_pham, qty]
    );

    return sendSuccess(res, null, 'Đã thêm sản phẩm vào giỏ hàng.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/cart/:maSanPham
 * Cập nhật số lượng trực tiếp cho một sản phẩm trong giỏ hàng.
 * Yêu cầu đăng nhập (`requireAuth`). Nếu `so_luong <= 0` sẽ tự động xóa sản phẩm khỏi giỏ;
 * ngược lại sẽ kiểm tra giới hạn tồn kho / slot Pre-order trước khi cập nhật.
 */
router.patch('/:maSanPham', async (req, res, next) => {
  try {
    const qty = Number(req.body.so_luong);
    if (!Number.isInteger(qty)) {
      return sendError(res, 'Số lượng phải là số nguyên hợp lệ.', 400);
    }
    // Số lượng <= 0 tương đương xóa sản phẩm khỏi giỏ
    if (qty <= 0) {
      await db.query(`DELETE FROM gio_hang WHERE ma_nguoi_dung = $1 AND ma_san_pham = $2`, [
        req.user.ma_nguoi_dung,
        req.params.maSanPham,
      ]);
      return sendSuccess(res, null, 'Đã xóa sản phẩm khỏi giỏ hàng.');
    }

    // Kiểm tra tồn kho khả dụng / slot Pre-order hiện tại của sản phẩm
    const spRes = await db.query(
      `SELECT ten_san_pham, la_pre_order, so_luong_kha_dung, so_slot_pre_order
       FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [req.params.maSanPham]
    );
    if (spRes.rows.length === 0) return sendError(res, 'Sản phẩm không tồn tại.', 404);
    const sp = spRes.rows[0];
    const maxAvail = sp.la_pre_order ? Number(sp.so_slot_pre_order || 0) : Number(sp.so_luong_kha_dung || 0);
    if (qty > maxAvail) {
      return sendError(res, `Chỉ còn tối đa ${maxAvail} suất/hộp cho "${sp.ten_san_pham}".`, 409);
    }

    // Cập nhật số lượng mới trong bảng gio_hang
    const { rowCount } = await db.query(
      `UPDATE gio_hang SET so_luong = $1, ngay_cap_nhat = NOW()
       WHERE ma_nguoi_dung = $2 AND ma_san_pham = $3`,
      [qty, req.user.ma_nguoi_dung, req.params.maSanPham]
    );
    if (rowCount === 0) return sendError(res, 'Sản phẩm không có trong giỏ hàng.', 404);
    return sendSuccess(res, null, 'Đã cập nhật số lượng.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/cart/:maSanPham
 * Xóa một sản phẩm cụ thể khỏi giỏ hàng của người dùng hiện tại.
 * Yêu cầu đăng nhập (`requireAuth`).
 */
router.delete('/:maSanPham', async (req, res, next) => {
  try {
    await db.query(`DELETE FROM gio_hang WHERE ma_nguoi_dung = $1 AND ma_san_pham = $2`, [
      req.user.ma_nguoi_dung,
      req.params.maSanPham,
    ]);
    return sendSuccess(res, null, 'Đã xóa sản phẩm khỏi giỏ hàng.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/cart
 * Xóa toàn bộ sản phẩm (làm trống giỏ hàng) của người dùng hiện tại.
 * Yêu cầu đăng nhập (`requireAuth`).
 */
router.delete('/', async (req, res, next) => {
  try {
    await db.query(`DELETE FROM gio_hang WHERE ma_nguoi_dung = $1`, [req.user.ma_nguoi_dung]);
    return sendSuccess(res, null, 'Đã làm trống giỏ hàng.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
