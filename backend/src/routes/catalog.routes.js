/**
 * @fileoverview Tuyến đường (Routes) danh mục dùng chung (Catalog) cho storefront.
 * Mount tại `/api/catalog`. Cung cấp danh sách danh mục sản phẩm, thương hiệu và mã giảm giá khả dụng.
 */

const express = require('express');
const db = require('../config/db');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

/**
 * GET /api/catalog/categories
 * Lấy toàn bộ danh mục sản phẩm chưa bị xóa mềm.
 * Công khai (không yêu cầu đăng nhập). Sắp xếp danh mục gốc trước, sau đó theo tên tăng dần.
 */
router.get('/categories', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM danh_muc WHERE da_xoa = false ORDER BY ma_danh_muc_cha NULLS FIRST, ten_danh_muc ASC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/catalog/brands
 * Lấy toàn bộ thương hiệu chưa bị xóa mềm, sắp xếp theo tên thương hiệu tăng dần.
 * Công khai (không yêu cầu đăng nhập).
 */
router.get('/brands', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM thuong_hieu WHERE da_xoa = false ORDER BY ten_thuong_hieu ASC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/catalog/coupons
 * Lấy danh sách mã giảm giá (voucher) đang có hiệu lực (chưa xóa, còn lượt dùng và chưa hết hạn).
 * Công khai (không yêu cầu đăng nhập). Sắp xếp theo ngày hết hạn gần nhất trước.
 */
router.get('/coupons', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ma_voucher, ma_code, loai_giam_gia, gia_tri_giam, don_hang_toi_thieu,
              hang_ap_dung, so_luong_con_lai, ngay_het_han
       FROM ma_giam_gia
       WHERE da_xoa = false AND so_luong_con_lai > 0 AND ngay_het_han > NOW()
       ORDER BY ngay_het_han ASC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
