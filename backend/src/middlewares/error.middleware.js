const multer = require('multer');
const { sendError } = require('../utils/response');

function notFoundHandler(req, res) {
  return sendError(res, `Không tìm thấy đường dẫn: ${req.method} ${req.originalUrl}`, 404);
}

function errorHandler(err, req, res, next) {
  console.error('[API Error]', err);

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, 'Dung lượng tệp vượt quá giới hạn cho phép.', 413);
    }
    return sendError(res, `Lỗi tải tệp lên: ${err.message}`, 400);
  }

  // PostgreSQL error codes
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
