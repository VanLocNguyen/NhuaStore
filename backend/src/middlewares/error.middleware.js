const { sendError } = require('../utils/response');

function notFoundHandler(req, res) {
  return sendError(res, `Không tìm thấy đường dẫn: ${req.method} ${req.originalUrl}`, 404);
}

function errorHandler(err, req, res, next) {
  console.error('[API Error]', err);
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Lỗi máy chủ nội bộ.';
  return sendError(res, message, statusCode, err.data || null);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
