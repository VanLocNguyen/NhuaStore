/**
 * @fileoverview Tuyến đường (Routes) quản lý đánh giá sản phẩm sau khi mua hàng.
 * Mount tại `/api/reviews`. Toàn bộ route yêu cầu đăng nhập (`requireAuth`).
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { ORDER_STATUS, PAYMENT_STATUS } = require('../config/constants');
const { requireAuth } = require('../middlewares/auth.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth);

/**
 * GET /api/reviews/eligible
 * Lấy danh sách chi tiết sản phẩm thuộc các đơn hàng đã HOÀN_THÀNH (và không bị hoàn tiền)
 * của người dùng hiện tại nhưng chưa được đánh giá.
 * Yêu cầu đăng nhập (`requireAuth`).
 */
router.get('/eligible', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ctdh.ma_chi_tiet_don, ctdh.ma_don_hang, ctdh.ma_san_pham, ctdh.so_luong,
              dh.ma_hien_thi, dh.ngay_hoan_thanh, sp.ten_san_pham, sp.duong_dan_slug
       FROM chi_tiet_don_hang ctdh
       JOIN don_hang dh ON dh.ma_don_hang = ctdh.ma_don_hang
       JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
       LEFT JOIN danh_gia_san_pham dg ON dg.ma_chi_tiet_don = ctdh.ma_chi_tiet_don
       WHERE dh.ma_nguoi_dung = $1
         AND dh.trang_thai_don_hang = $2
         AND dh.trang_thai_thanh_toan <> $3
         AND dg.ma_danh_gia IS NULL
       ORDER BY dh.ngay_hoan_thanh DESC`,
      [req.user.ma_nguoi_dung, ORDER_STATUS.COMPLETED, PAYMENT_STATUS.REFUNDED]
    );
    return sendSuccess(res, rows, 'Lấy danh sách sản phẩm đủ điều kiện đánh giá thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/reviews
 * Gửi đánh giá sản phẩm (1–5 sao, nhận xét, ảnh thành phẩm tùy chọn).
 * Yêu cầu đăng nhập (`requireAuth`).
 * Nghiệp vụ:
 * - Mỗi chi tiết đơn hàng đã HOÀN_THÀNH và chưa hoàn tiền chỉ được đánh giá duy nhất 1 lần.
 * - Đánh giá mới lưu ở trạng thái `CHO_DUYET` để Quản trị viên kiểm duyệt trước khi hiển thị.
 */
router.post('/', async (req, res, next) => {
  try {
    // Kiểm tra dữ liệu đầu vào: mã chi tiết đơn và số sao nguyên từ 1 đến 5
    const { ma_chi_tiet_don, so_sao, noi_dung_nhan_xet, link_anh_thanh_pham } = req.body;
    const rating = Number(so_sao);
    if (!ma_chi_tiet_don || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return sendError(res, 'Vui lòng chọn chi tiết đơn hàng và số sao hợp lệ từ 1 đến 5.', 400);
    }

    // Truy vấn xác minh quyền sở hữu và trạng thái đơn hàng của chi tiết đơn
    const verifyRes = await db.query(
      `SELECT ctdh.ma_chi_tiet_don, dh.ma_nguoi_dung, dh.trang_thai_don_hang, dh.trang_thai_thanh_toan
       FROM chi_tiet_don_hang ctdh
       JOIN don_hang dh ON dh.ma_don_hang = ctdh.ma_don_hang
       WHERE ctdh.ma_chi_tiet_don = $1`,
      [ma_chi_tiet_don]
    );

    if (verifyRes.rows.length === 0) {
      return sendError(res, 'Không tìm thấy sản phẩm đã mua.', 404);
    }
    const item = verifyRes.rows[0];
    if (item.ma_nguoi_dung !== req.user.ma_nguoi_dung) {
      return sendError(res, 'Bạn không phải chủ sở hữu đơn hàng này.', 403);
    }
    if (item.trang_thai_don_hang !== ORDER_STATUS.COMPLETED) {
      return sendError(res, 'Chỉ được đánh giá sau khi đơn hàng đạt trạng thái HOÀN_THÀNH.', 400);
    }
    if (item.trang_thai_thanh_toan === PAYMENT_STATUS.REFUNDED) {
      return sendError(res, 'Không thể đánh giá sản phẩm thuộc đơn hàng đã hoàn tiền.', 400);
    }

    // Đảm bảo mỗi chi tiết đơn hàng chưa từng có đánh giá trước đó
    const dup = await db.query(`SELECT ma_danh_gia FROM danh_gia_san_pham WHERE ma_chi_tiet_don = $1`, [
      ma_chi_tiet_don,
    ]);
    if (dup.rows.length > 0) {
      return sendError(res, 'Sản phẩm trong đơn hàng này chỉ được đánh giá duy nhất 1 lần.', 409);
    }

    // Lưu đánh giá mới ở trạng thái chờ duyệt
    const { rows } = await db.query(
      `INSERT INTO danh_gia_san_pham (
         ma_danh_gia, ma_chi_tiet_don, ma_nguoi_dung, so_sao, noi_dung_nhan_xet, link_anh_thanh_pham, trang_thai_duyet
       ) VALUES ($1, $2, $3, $4, $5, $6, 'CHO_DUYET')
       RETURNING *`,
      [
        uuidv4(),
        ma_chi_tiet_don,
        req.user.ma_nguoi_dung,
        rating,
        String(noi_dung_nhan_xet || '').trim(),
        link_anh_thanh_pham ? String(link_anh_thanh_pham).trim() : null,
      ]
    );

    return sendSuccess(
      res,
      rows[0],
      'Cảm ơn bạn đã đánh giá! Đánh giá đang chờ Quản trị viên kiểm duyệt hiển thị.',
      201
    );
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
