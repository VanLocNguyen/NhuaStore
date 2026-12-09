const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadRoot = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadRoot)) {
  fs.mkdirSync(uploadRoot, { recursive: true });
}

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska']);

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

function imageOnlyFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (IMAGE_EXTS.has(ext) && IMAGE_MIMES.has(mime)) return cb(null, true);
  const err = new Error('Chỉ chấp nhận tệp ảnh JPG, PNG, WEBP hoặc GIF.');
  err.statusCode = 400;
  return cb(err);
}

const uploadReturnMedia = multer({
  storage,
  fileFilter: returnMediaFilter,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB cho video unboxing
});

const uploadImage = multer({
  storage,
  fileFilter: imageOnlyFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB cho ảnh
});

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
