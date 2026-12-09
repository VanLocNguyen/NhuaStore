/**
 * Middleware xử lý lỗi tập trung cho ứng dụng Express.
 * Bao gồm `notFoundHandler` (404 khi không khớp route) và `errorHandler`
 * chuyên chuẩn hóa lỗi Multer, mã lỗi PostgreSQL và lỗi nghiệp vụ thành JSON nhất quán.
 */
const multer = require('multer');
const { sendError } = require('../utils/response');

/**
 * Middleware bắt các yêu cầu không khớp với bất kỳ route nào đã khai báo và trả về lỗi 404.
 *
 * @param {import('express').Request} req - Đối tượng request của Express.
 * @param {import('express').Response} res - Đối tượng response của Express.
 * @returns {import('express').Response}
 */
function notFoundHandler(req, res) {
  return sendError(res, `Không tìm thấy đường dẫn: ${req.method} ${req.originalUrl}`, 404);
}

/**
 * Middleware xử lý lỗi toàn cục (4 tham số theo chuẩn Express).
 * Ánh xạ lỗi upload tệp (Multer), mã lỗi CSDL PostgreSQL và `AppError`
 * sang mã trạng thái HTTP cùng thông báo tiếng Việt thân thiện.
 *
 * @param {any} err - Đối tượng lỗi được ném ra hoặc truyền qua `next(err)`.
 * @param {import('express').Request} req - Đối tượng request của Express.
 * @param {import('express').Response} res - Đối tượng response của Express.
 * @param {import('express').NextFunction} next - Hàm next của Express.
 * @returns {import('express').Response}
 */
function errorHandler(err, req, res, next) {
  console.error('[API Error]', err);

  // Xử lý lỗi phát sinh từ Multer trong quá trình tải lên ảnh/video
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, 'Dung lượng tệp vượt quá giới hạn cho phép.', 413);
    }
    return sendError(res, `Lỗi tải tệp lên: ${err.message}`, 400);
  }

  // Ánh xạ các mã lỗi thường gặp của PostgreSQL sang phản hồi HTTP phù hợp
  if (err && typeof err.code === 'string') {
    if (err.code === '23505') {
      return sendError(res, 'Dữ liệu đã tồn tại trong hệ thống (trùng khóa duy nhất).', 409);
    }
    if (err.code === '22P02') {
      return sendError(res, 'Định dạng mã định danh hoặc dữ liệu đầu vào không hợp lệ.', 400);
    }
    if (err.code === '23503') {
      return sendError(res, 'Dữ liệu tham chiếu không tồn tại hoặc không hợp lệ.', 400);
    }
    if (err.code === '23514') {
      return sendError(res, 'Dữ liệu vi phạm ràng buộc kiểm tra của hệ thống.', 400);
    }
    if (err.code === 'P0001') {
      return sendError(res, err.message || 'Thao tác bị từ chối bởi quy tắc nghiệp vụ CSDL.', 400);
    }
  }

  // Ẩn chi tiết lỗi nội bộ (5xx) trên môi trường production để tránh lộ thông tin hệ thống
  const statusCode = err.statusCode || 500;
  const isProd = process.env.NODE_ENV === 'production';
  const message =
    statusCode >= 500 && isProd
      ? 'Lỗi máy chủ nội bộ. Vui lòng thử lại sau.'
      : err.message || 'Lỗi máy chủ nội bộ.';

  return sendError(res, message, statusCode, err.data || null);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
