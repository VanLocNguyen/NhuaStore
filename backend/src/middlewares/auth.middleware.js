const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { ACCOUNT_STATUS } = require('../config/constants');
const { sendError } = require('../utils/response');

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return sendError(res, 'Vui lòng đăng nhập để tiếp tục.', 401);
    }

    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

    const { rows } = await db.query(
      `SELECT ma_nguoi_dung, email, ho_ten, so_dien_thoai, vai_tro, hang_thanh_vien,
              diem_tich_luy, trang_thai_tai_khoan, khoa_den_thoi_gian
       FROM nguoi_dung
       WHERE ma_nguoi_dung = $1`,
      [decoded.sub]
    );

    if (rows.length === 0) {
      return sendError(res, 'Tài khoản không tồn tại.', 401);
    }

    const user = rows[0];
    if (user.trang_thai_tai_khoan !== ACCOUNT_STATUS.ACTIVE) {
      return sendError(res, 'Tài khoản chưa kích hoạt hoặc đang bị khóa.', 403);
    }

    if (user.khoa_den_thoi_gian && new Date(user.khoa_den_thoi_gian) > new Date()) {
      return sendError(res, 'Tài khoản đang bị tạm khóa. Vui lòng thử lại sau.', 423);
    }

    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return sendError(res, 'Phiên đăng nhập đã hết hạn.', 401);
    }
    return sendError(res, 'Token xác thực không hợp lệ.', 401);
  }
}

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Chưa xác thực người dùng.', 401);
    }
    if (!allowedRoles.includes(req.user.vai_tro)) {
      return sendError(res, 'Bạn không có quyền truy cập chức năng này.', 403);
    }
    return next();
  };
}

module.exports = {
  requireAuth,
  requireRoles,
};
