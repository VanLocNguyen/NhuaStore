const express = require('express');
const { requireAuth } = require('../middlewares/auth.middleware');
const { uploadImage } = require('../middlewares/upload.middleware');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * Tải lên 1 ảnh (Avatar, ảnh đánh giá, ảnh sản phẩm, ảnh bìa bài viết)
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
