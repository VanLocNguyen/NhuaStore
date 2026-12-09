/**
 * Cấu hình Multer để xử lý tải lên tệp hình ảnh (sản phẩm, bài viết, đánh giá)
 * và video/ảnh minh chứng đổi trả (unboxing), lưu trữ trực tiếp trên đĩa cục bộ
 * kèm bộ lọc kiểm tra phần mở rộng + MIME type và hàm dọn dẹp tệp khi có lỗi.
 */
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Thư mục gốc chứa tệp tải lên; tự động tạo nếu chưa tồn tại
const uploadRoot = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadRoot)) {
  fs.mkdirSync(uploadRoot, { recursive: true });
}

// Danh sách phần mở rộng và MIME type hợp lệ cho ảnh và video
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska']);

/**
 * Cấu hình lưu trữ ổ đĩa cho Multer:
 * - Tách thư mục con `videos` cho trường `video_unboxing`, còn lại lưu vào `images`.
 * - Sinh tên tệp ngẫu nhiên theo timestamp để tránh trùng lặp.
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const subDir = path.join(uploadRoot, file.fieldname === 'video_unboxing' ? 'videos' : 'images');
    if (!fs.existsSync(subDir)) fs.mkdirSync(subDir, { recursive: true });
    cb(null, subDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

/**
 * Bộ lọc tệp cho luồng gửi yêu cầu đổi trả:
 * kiểm tra định dạng video cho trường `video_unboxing` và định dạng ảnh cho các trường còn lại.
 *
 * @param {import('express').Request} req - Đối tượng request.
 * @param {Express.Multer.File} file - Thông tin tệp đang được tải lên.
 * @param {import('multer').FileFilterCallback} cb - Callback báo kết quả chấp nhận hoặc từ chối tệp.
 */
function returnMediaFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (file.fieldname === 'video_unboxing') {
    if (VIDEO_EXTS.has(ext) && VIDEO_MIMES.has(mime)) return cb(null, true);
    const err = new Error('Video unboxing chỉ chấp nhận định dạng MP4, MOV, WEBM hoặc MKV.');
    err.statusCode = 400;
    return cb(err);
  }
  if (IMAGE_EXTS.has(ext) && IMAGE_MIMES.has(mime)) return cb(null, true);
  const err = new Error('Ảnh tải lên chỉ chấp nhận định dạng JPG, PNG, WEBP hoặc GIF.');
  err.statusCode = 400;
  return cb(err);
}

/**
 * Bộ lọc tệp chỉ cho phép tải lên hình ảnh (JPG, PNG, WEBP, GIF).
 *
 * @param {import('express').Request} req - Đối tượng request.
 * @param {Express.Multer.File} file - Thông tin tệp đang được tải lên.
 * @param {import('multer').FileFilterCallback} cb - Callback báo kết quả kiểm tra tệp.
 */
function imageOnlyFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (IMAGE_EXTS.has(ext) && IMAGE_MIMES.has(mime)) return cb(null, true);
  const err = new Error('Chỉ chấp nhận tệp ảnh JPG, PNG, WEBP hoặc GIF.');
  err.statusCode = 400;
  return cb(err);
}

// Middleware Multer dùng cho yêu cầu đổi trả (cho phép video unboxing tối đa 100MB)
const uploadReturnMedia = multer({
  storage,
  fileFilter: returnMediaFilter,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB cho video unboxing
});

// Middleware Multer dùng cho tải ảnh thông thường (tối đa 10MB mỗi tệp)
const uploadImage = multer({
  storage,
  fileFilter: imageOnlyFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB cho ảnh
});

/**
 * Xóa toàn bộ các tệp đã ghi tạm lên đĩa trong request (hỗ trợ cả `req.file`, mảng `req.files`
 * và object map `req.files`), thường gọi khi xử lý nghiệp vụ thất bại để tránh rác ổ đĩa.
 *
 * @param {import('express').Request} req - Đối tượng request chứa thông tin các tệp đã upload.
 * @returns {void}
 */
function cleanupUploadedFiles(req) {
  const files = [];
  if (req?.file) files.push(req.file);
  if (Array.isArray(req?.files)) {
    files.push(...req.files);
  } else if (req?.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((arr) => {
      if (Array.isArray(arr)) files.push(...arr);
    });
  }
  for (const f of files) {
    if (f?.path && fs.existsSync(f.path)) {
      try {
        fs.unlinkSync(f.path);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

module.exports = {
  uploadReturnMedia,
  uploadImage,
  cleanupUploadedFiles,
  uploadRoot,
};
