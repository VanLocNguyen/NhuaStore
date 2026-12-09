/**
 * @fileoverview Tuyến đường (Routes) quản lý sổ địa chỉ giao hàng của người dùng.
 * Mount tại `/api/addresses`. Toàn bộ route yêu cầu đăng nhập (`requireAuth`).
 * Đảm bảo tính nhất quán địa chỉ mặc định thông qua transaction và xóa mềm (`da_xoa = true`).
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth } = require('../middlewares/auth.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth);

/**
 * GET /api/addresses
 * Lấy danh sách địa chỉ giao hàng chưa bị xóa mềm của người dùng hiện tại.
 * Yêu cầu đăng nhập (`requireAuth`). Địa chỉ mặc định được sắp xếp lên đầu.
 */
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM dia_chi_giao_hang
       WHERE ma_nguoi_dung = $1 AND da_xoa = false
       ORDER BY la_dia_chi_mac_dinh DESC, ma_dia_chi ASC`,
      [req.user.ma_nguoi_dung]
    );
    return sendSuccess(res, rows, 'Lấy sổ địa chỉ thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/addresses
 * Thêm mới địa chỉ nhận hàng cho người dùng hiện tại.
 * Yêu cầu đăng nhập (`requireAuth`).
 * Trong transaction: nếu đây là địa chỉ đầu tiên hoặc được đánh dấu mặc định,
 * hệ thống tự động bỏ cờ mặc định ở các địa chỉ cũ rồi thêm địa chỉ mới.
 */
router.post('/', async (req, res, next) => {
  try {
    const {
      ten_nguoi_nhan,
      sdt_nguoi_nhan,
      dia_chi_chi_tiet,
      phuong_xa,
      tinh_thanh_pho,
      ma_tinh_ghn,
      ma_quan_ghn,
      ma_phuong_ghn,
      la_dia_chi_mac_dinh = false,
    } = req.body;

    // Kiểm tra các trường thông tin giao hàng bắt buộc
    if (!ten_nguoi_nhan || !sdt_nguoi_nhan || !dia_chi_chi_tiet || !phuong_xa || !tinh_thanh_pho) {
      return sendError(res, 'Vui lòng nhập đầy đủ thông tin người nhận, địa chỉ chi tiết, phường/xã và tỉnh/thành phố.', 400);
    }

    const created = await db.withTransaction(async (client) => {
      // Đếm số địa chỉ hiện có để tự động đặt mặc định nếu là địa chỉ đầu tiên
      const existing = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM dia_chi_giao_hang WHERE ma_nguoi_dung = $1 AND da_xoa = false`,
        [req.user.ma_nguoi_dung]
      );
      const shouldBeDefault = Boolean(la_dia_chi_mac_dinh) || existing.rows[0].cnt === 0;

      // Bỏ cờ mặc định ở các địa chỉ trước đó nếu địa chỉ mới là mặc định
      if (shouldBeDefault) {
        await client.query(
          `UPDATE dia_chi_giao_hang SET la_dia_chi_mac_dinh = false WHERE ma_nguoi_dung = $1`,
          [req.user.ma_nguoi_dung]
        );
      }

      // Chèn bản ghi địa chỉ giao hàng mới (hỗ trợ cả mã khu vực GHN tùy chọn)
      const { rows } = await client.query(
        `INSERT INTO dia_chi_giao_hang (
           ma_dia_chi, ma_nguoi_dung, ten_nguoi_nhan, sdt_nguoi_nhan, dia_chi_chi_tiet,
           phuong_xa, tinh_thanh_pho, ma_tinh_ghn, ma_quan_ghn, ma_phuong_ghn, la_dia_chi_mac_dinh
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
          uuidv4(),
          req.user.ma_nguoi_dung,
          ten_nguoi_nhan.trim(),
          sdt_nguoi_nhan.trim(),
          dia_chi_chi_tiet.trim(),
          phuong_xa.trim(),
          tinh_thanh_pho.trim(),
          ma_tinh_ghn || null,
          ma_quan_ghn || null,
          ma_phuong_ghn || null,
          shouldBeDefault,
        ]
      );
      return rows[0];
    });

    return sendSuccess(res, created, 'Thêm địa chỉ nhận hàng thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/addresses/:id
 * Cập nhật thông tin một địa chỉ nhận hàng thuộc sở hữu của người dùng hiện tại.
 * Yêu cầu đăng nhập (`requireAuth`). Sử dụng `FOR UPDATE` trong transaction để tránh race condition
 * khi chuyển đổi địa chỉ mặc định; các trường không truyền lên sẽ giữ nguyên giá trị cũ (`COALESCE`).
 */
router.put('/:id', async (req, res, next) => {
  try {
    const {
      ten_nguoi_nhan,
      sdt_nguoi_nhan,
      dia_chi_chi_tiet,
      phuong_xa,
      tinh_thanh_pho,
      ma_tinh_ghn,
      ma_quan_ghn,
      ma_phuong_ghn,
      la_dia_chi_mac_dinh,
    } = req.body;

    const updated = await db.withTransaction(async (client) => {
      // Khóa bản ghi địa chỉ cần sửa để đảm bảo quyền sở hữu và đồng bộ
      const checkRes = await client.query(
        `SELECT ma_dia_chi FROM dia_chi_giao_hang
         WHERE ma_dia_chi = $1 AND ma_nguoi_dung = $2 AND da_xoa = false FOR UPDATE`,
        [req.params.id, req.user.ma_nguoi_dung]
      );
      if (checkRes.rows.length === 0) return null;

      // Nếu bật làm địa chỉ mặc định thì gỡ cờ mặc định khỏi các địa chỉ còn lại
      if (la_dia_chi_mac_dinh === true) {
        await client.query(
          `UPDATE dia_chi_giao_hang SET la_dia_chi_mac_dinh = false WHERE ma_nguoi_dung = $1 AND da_xoa = false`,
          [req.user.ma_nguoi_dung]
        );
      }

      // Cập nhật từng phần các trường có truyền lên
      const { rows } = await client.query(
        `UPDATE dia_chi_giao_hang
         SET ten_nguoi_nhan = COALESCE($1, ten_nguoi_nhan),
             sdt_nguoi_nhan = COALESCE($2, sdt_nguoi_nhan),
             dia_chi_chi_tiet = COALESCE($3, dia_chi_chi_tiet),
             phuong_xa = COALESCE($4, phuong_xa),
             tinh_thanh_pho = COALESCE($5, tinh_thanh_pho),
             ma_tinh_ghn = COALESCE($6, ma_tinh_ghn),
             ma_quan_ghn = COALESCE($7, ma_quan_ghn),
             ma_phuong_ghn = COALESCE($8, ma_phuong_ghn),
             la_dia_chi_mac_dinh = COALESCE($9, la_dia_chi_mac_dinh)
         WHERE ma_dia_chi = $10 AND ma_nguoi_dung = $11 AND da_xoa = false
         RETURNING *`,
        [
          ten_nguoi_nhan ? String(ten_nguoi_nhan).trim() : null,
          sdt_nguoi_nhan ? String(sdt_nguoi_nhan).trim() : null,
          dia_chi_chi_tiet ? String(dia_chi_chi_tiet).trim() : null,
          phuong_xa ? String(phuong_xa).trim() : null,
          tinh_thanh_pho ? String(tinh_thanh_pho).trim() : null,
          ma_tinh_ghn ?? null,
          ma_quan_ghn ?? null,
          ma_phuong_ghn ?? null,
          la_dia_chi_mac_dinh ?? null,
          req.params.id,
          req.user.ma_nguoi_dung,
        ]
      );
      return rows[0] || null;
    });

    if (!updated) return sendError(res, 'Không tìm thấy địa chỉ.', 404);
    return sendSuccess(res, updated, 'Cập nhật địa chỉ thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/addresses/:id
 * Xóa mềm một địa chỉ nhận hàng (`da_xoa = true`, `thoi_gian_xoa = NOW()`, gỡ cờ mặc định).
 * Yêu cầu đăng nhập (`requireAuth`). Nếu sau khi xóa người dùng không còn địa chỉ mặc định nào,
 * tự động chọn 1 địa chỉ còn lại làm địa chỉ mặc định mới trong cùng transaction.
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await db.withTransaction(async (client) => {
      // Đánh dấu xóa mềm và gỡ trạng thái mặc định của địa chỉ bị xóa
      const { rows } = await client.query(
        `UPDATE dia_chi_giao_hang
         SET da_xoa = true, thoi_gian_xoa = NOW(), la_dia_chi_mac_dinh = false
         WHERE ma_dia_chi = $1 AND ma_nguoi_dung = $2 AND da_xoa = false
         RETURNING ma_dia_chi`,
        [req.params.id, req.user.ma_nguoi_dung]
      );
      if (rows.length === 0) return false;

      // Kiểm tra xem còn địa chỉ mặc định nào khác không; nếu không thì nâng 1 địa chỉ còn lại lên mặc định
      const defaultCheck = await client.query(
        `SELECT ma_dia_chi FROM dia_chi_giao_hang
         WHERE ma_nguoi_dung = $1 AND da_xoa = false AND la_dia_chi_mac_dinh = true
         LIMIT 1`,
        [req.user.ma_nguoi_dung]
      );
      if (defaultCheck.rows.length === 0) {
        await client.query(
          `UPDATE dia_chi_giao_hang
           SET la_dia_chi_mac_dinh = true
           WHERE ma_dia_chi = (
             SELECT ma_dia_chi FROM dia_chi_giao_hang
             WHERE ma_nguoi_dung = $1 AND da_xoa = false
             ORDER BY ma_dia_chi ASC LIMIT 1
           )`,
          [req.user.ma_nguoi_dung]
        );
      }
      return true;
    });
    if (!deleted) return sendError(res, 'Không tìm thấy địa chỉ để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa địa chỉ khỏi sổ địa chỉ.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
