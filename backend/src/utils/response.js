/**
 * Tiện ích chuẩn hóa định dạng phản hồi JSON và lớp lỗi nghiệp vụ (`AppError`)
 * giúp toàn bộ API trả về cấu trúc thống nhất: `{ success, data, message }`.
 */

/**
 * Trả về phản hồi API thành công theo định dạng chuẩn.
 *
 * @param {import('express').Response} res - Đối tượng response của Express.
 * @param {any} [data=null] - Dữ liệu trả về cho client.
 * @param {string} [message='Thành công'] - Thông điệp mô tả kết quả.
 * @param {number} [statusCode=200] - Mã trạng thái HTTP.
 * @returns {import('express').Response}
 */
function sendSuccess(res, data = null, message = 'Thành công', statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
  });
}

/**
 * Trả về phản hồi API thất bại/lỗi theo định dạng chuẩn.
 *
 * @param {import('express').Response} res - Đối tượng response của Express.
 * @param {string} [message='Đã xảy ra lỗi hệ thống'] - Thông điệp lỗi hiển thị cho client.
 * @param {number} [statusCode=500] - Mã trạng thái HTTP.
 * @param {any} [data=null] - Dữ liệu bổ sung kèm theo lỗi (nếu có).
 * @returns {import('express').Response}
 */
function sendError(res, message = 'Đã xảy ra lỗi hệ thống', statusCode = 500, data = null) {
  return res.status(statusCode).json({
    success: false,
    data,
    message,
  });
}

/**
 * Lớp lỗi nghiệp vụ tùy chỉnh dùng để ném lỗi có chủ đích từ controller/service
 * và để `errorHandler` middleware xử lý trả về đúng mã HTTP.
 */
class AppError extends Error {
  /**
   * Khởi tạo một lỗi nghiệp vụ mới.
   *
   * @param {string} message - Thông báo lỗi nghiệp vụ.
   * @param {number} [statusCode=400] - Mã HTTP tương ứng (mặc định 400 Bad Request).
   * @param {any} [data=null] - Dữ liệu đính kèm lỗi (ví dụ danh sách lỗi validate).
   */
  constructor(message, statusCode = 400, data = null) {
    super(message);
    this.statusCode = statusCode;
    this.data = data;
  }
}

module.exports = {
  sendSuccess,
  sendError,
  AppError,
};
