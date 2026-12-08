const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth } = require('../middlewares/auth.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT gh.ma_muc_gio_hang, gh.ma_san_pham, gh.so_luong, gh.ngay_cap_nhat,
              sp.ten_san_pham, sp.duong_dan_slug, sp.gia_niem_yet, sp.gia_khuyen_mai,
              sp.so_luong_kha_dung, sp.trang_thai_hang, sp.la_pre_order, sp.tien_coc_pre_order,
              sp.so_slot_pre_order, sp.cap_do_grade, sp.gia_flash_sale,
              (sp.gia_flash_sale IS NOT NULL
               AND sp.flash_sale_bat_dau <= NOW()
               AND sp.flash_sale_ket_thuc >= NOW()
               AND sp.flash_sale_so_luong > 0) AS dang_flash_sale,
              (SELECT ha.duong_dan_anh FROM hinh_anh_san_pham ha
               WHERE ha.ma_san_pham = sp.ma_san_pham
               ORDER BY ha.la_anh_chinh DESC LIMIT 1) AS anh_chinh
       FROM gio_hang gh
       JOIN san_pham sp ON sp.ma_san_pham = gh.ma_san_pham
       WHERE gh.ma_nguoi_dung = $1 AND sp.da_xoa = false
       ORDER BY gh.ngay_cap_nhat DESC`,
      [req.user.ma_nguoi_dung]
    );
    return sendSuccess(res, rows, 'Lấy giỏ hàng thành công.');
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { ma_san_pham, so_luong = 1 } = req.body;
    const qty = Number(so_luong);
    if (!ma_san_pham || qty <= 0) {
      return sendError(res, 'Sản phẩm hoặc số lượng không hợp lệ.', 400);
    }

    const spRes = await db.query(
      `SELECT ma_san_pham, la_pre_order, so_luong_kha_dung, so_slot_pre_order
       FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [ma_san_pham]
    );
    if (spRes.rows.length === 0) return sendError(res, 'Sản phẩm không tồn tại.', 404);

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

router.patch('/:maSanPham', async (req, res, next) => {
  try {
    const qty = Number(req.body.so_luong);
    if (qty <= 0) {
      await db.query(`DELETE FROM gio_hang WHERE ma_nguoi_dung = $1 AND ma_san_pham = $2`, [
        req.user.ma_nguoi_dung,
        req.params.maSanPham,
      ]);
      return sendSuccess(res, null, 'Đã xóa sản phẩm khỏi giỏ hàng.');
    }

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

router.delete('/', async (req, res, next) => {
  try {
    await db.query(`DELETE FROM gio_hang WHERE ma_nguoi_dung = $1`, [req.user.ma_nguoi_dung]);
    return sendSuccess(res, null, 'Đã làm trống giỏ hàng.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
