/**
 * @fileoverview Tuyến đường (Routes) tải lên tệp hình ảnh cho hệ thống Nhựa Store.
 * Mount tại `/api/uploads`. Yêu cầu xác thực người dùng khi tải tệp.
 */

const express = require('express');
const { requireAuth } = require('../middlewares/auth.middleware');
const { uploadImage } = require('../middlewares/upload.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * POST /api/uploads/image
 * Tải lên 1 tệp hình ảnh (ảnh đại diện, ảnh đánh giá, ảnh sản phẩm, ảnh bìa bài viết).
 * Yêu cầu đăng nhập (`requireAuth`). Sử dụng middleware Multer `uploadImage.single('image')`
 * để kiểm tra định dạng và lưu tệp vào thư mục `/uploads/images/`.
 */
router.post('/image', requireAuth, uploadImage.single('image'), (req, res) => {
  if (!req.file) {
    return sendError(res, 'Vui lòng chọn tệp ảnh hợp lệ (JPG, PNG, WEBP, GIF).', 400);
  }
  return sendSuccess(
    res,
    { url: `/uploads/images/${req.file.filename}`, filename: req.file.filename },
    'Tải ảnh lên thành công.',
    201
  );
});

module.exports = router;
