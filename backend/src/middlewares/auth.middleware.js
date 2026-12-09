/**
 * Middleware xác thực JWT Access Token và phân quyền theo vai trò (RBAC).
 * Đảm bảo chỉ người dùng có phiên đăng nhập hợp lệ, tài khoản đang hoạt động
 * và đúng vai trò mới được phép truy cập các endpoint được bảo vệ.
 */
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { ACCOUNT_STATUS } = require('../config/constants');
const { sendError } = require('../utils/response');

/**
 * Middleware bắt buộc đăng nhập: kiểm tra Bearer JWT từ header Authorization,
 * truy vấn thông tin người dùng mới nhất trong CSDL, xác minh trạng thái tài khoản
 * và gán đối tượng người dùng vào `req.user`.
 *
 * @param {import('express').Request} req - Đối tượng request của Express.
 * @param {import('express').Response} res - Đối tượng response của Express.
 * @param {import('express').NextFunction} next - Hàm chuyển tiếp sang middleware tiếp theo.
 * @returns {Promise<any>}
 */
async function requireAuth(req, res, next) {
  try {
    // 1. Trích xuất và kiểm tra định dạng Bearer token trong header Authorization
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return sendError(res, 'Vui lòng đăng nhập để tiếp tục.', 401);
    }

    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

    // 2. Truy vấn CSDL theo `sub` (ma_nguoi_dung) để luôn phản ánh trạng thái khóa/vai trò mới nhất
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
    // 3. Từ chối nếu tài khoản chưa xác thực email hoặc đã bị quản trị viên khóa
    if (user.trang_thai_tai_khoan !== ACCOUNT_STATUS.ACTIVE) {
      return sendError(res, 'Tài khoản chưa kích hoạt hoặc đang bị khóa.', 403);
    }

    // 4. Từ chối nếu tài khoản đang trong thời gian tạm khóa do nhập sai mật khẩu/OTP quá giới hạn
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

/**
 * Factory tạo middleware kiểm tra phân quyền theo danh sách vai trò cho phép.
 * Phải được sử dụng sau `requireAuth` để `req.user` đã được gán sẵn.
 *
 * @param {...string} allowedRoles - Danh sách mã vai trò hợp lệ (ví dụ: ROLES.ADMIN, ROLES.STAFF).
 * @returns {import('express').RequestHandler} Middleware kiểm tra quyền truy cập.
 */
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
