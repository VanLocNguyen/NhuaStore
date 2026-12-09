/**
 * @fileoverview Tuyến đường (Routes) công khai quản lý hiển thị bài viết & tin tức.
 * Mount tại `/api/articles`. Chỉ trả về các bài viết đã xuất bản và chưa bị xóa mềm.
 */

const express = require('express');
const db = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * GET /api/articles
 * Lấy danh sách bài viết tin tức đã xuất bản, sắp xếp mới nhất trước.
 * Công khai (không yêu cầu đăng nhập). Hỗ trợ lọc theo query `chuyen_muc`.
 */
router.get('/', async (req, res, next) => {
  try {
    const { chuyen_muc } = req.query;
    const params = [];
    const filter = chuyen_muc ? (params.push(chuyen_muc), 'AND bv.chuyen_muc = $1') : '';
    const { rows } = await db.query(
      `SELECT bv.ma_bai_viet, bv.tieu_de, bv.duong_dan_slug, bv.chuyen_muc,
              bv.anh_bia_url, bv.ngay_xuat_ban, nd.ho_ten AS ten_tac_gia
       FROM bai_viet_tin_tuc bv
       JOIN nguoi_dung nd ON nd.ma_nguoi_dung = bv.ma_tac_gia
       WHERE bv.da_xoa = false AND bv.da_xuat_ban = true ${filter}
       ORDER BY bv.ngay_xuat_ban DESC`,
      params
    );
    return sendSuccess(res, rows, 'Lấy danh sách bài viết thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/articles/:slug
 * Lấy chi tiết một bài viết đã xuất bản dựa trên đường dẫn slug kèm tên tác giả.
 * Công khai (không yêu cầu đăng nhập). Trả về 404 nếu không tìm thấy.
 */
router.get('/:slug', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT bv.*, nd.ho_ten AS ten_tac_gia
       FROM bai_viet_tin_tuc bv
       JOIN nguoi_dung nd ON nd.ma_nguoi_dung = bv.ma_tac_gia
       WHERE bv.duong_dan_slug = $1 AND bv.da_xoa = false AND bv.da_xuat_ban = true`,
      [req.params.slug]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy bài viết.', 404);
    return sendSuccess(res, rows[0]);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
