const express = require('express');
const db = require('../config/db');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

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
