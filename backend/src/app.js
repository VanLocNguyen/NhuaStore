/**
 * Cấu hình ứng dụng Express trung tâm cho API Nhựa Store.
 * Thiết lập các middleware bảo mật (Helmet, CORS, Rate Limit), phân tích body,
 * phục vụ tệp tĩnh (uploads và bản build Frontend SPA), gắn toàn bộ API routes
 * và middleware xử lý lỗi tập trung.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { uploadRoot } = require('./middlewares/upload.middleware');

// Khai báo các module định tuyến API theo từng miền nghiệp vụ
const authRoutes = require('./routes/auth.routes');
const catalogRoutes = require('./routes/catalog.routes');
const productRoutes = require('./routes/product.routes');
const addressRoutes = require('./routes/address.routes');
const cartRoutes = require('./routes/cart.routes');
const wishlistRoutes = require('./routes/wishlist.routes');
const reviewRoutes = require('./routes/review.routes');
const orderRoutes = require('./routes/order.routes');
const articleRoutes = require('./routes/article.routes');
const staffRoutes = require('./routes/staff.routes');
const adminRoutes = require('./routes/admin.routes');
const webhookRoutes = require('./routes/webhook.routes');
const uploadRoutes = require('./routes/upload.routes');
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware');
const { sendSuccess } = require('./utils/response');

const app = express();
// Tin cậy reverse proxy (Render/Nginx) để lấy đúng IP client cho rate limit
app.set('trust proxy', 1);

// Thiết lập HTTP security headers; cho phép cross-origin tải ảnh/media từ /uploads
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);

// Danh sách origin được phép gọi API trong môi trường production
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.RENDER_EXTERNAL_URL,
  'http://localhost:5173',
].filter(Boolean);

// Cấu hình CORS: cho phép request cùng nguồn, không có origin (server-to-server) hoặc môi trường dev
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
        return cb(null, true);
      }
      return cb(null, false);
    },
    credentials: true,
  })
);
app.use(morgan('dev'));
// Giới hạn kích thước JSON payload và hỗ trợ dữ liệu form URL-encoded
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
// Phục vụ tệp ảnh và video đã tải lên tại đường dẫn /uploads
app.use('/uploads', express.static(uploadRoot));

/**
 * Bộ giới hạn tần suất (Rate Limiter) cho các endpoint xác thực nhạy cảm (/api/auth/*)
 * nhằm chống brute-force mật khẩu/OTP; bỏ qua các endpoint phiên thông thường (/me, /refresh, /logout).
 */
const authSensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/me' || req.path === '/refresh' || req.path === '/logout',
  message: { success: false, data: null, message: 'Quá nhiều yêu cầu xác thực, vui lòng thử lại sau 15 phút.' },
});

/**
 * GET /api/health
 * Kiểm tra trạng thái hoạt động (health check) của dịch vụ API.
 * Không yêu cầu xác thực.
 */
app.get('/api/health', (req, res) => {
  return sendSuccess(
    res,
    { service: 'nhua-store-api', env: process.env.NODE_ENV || 'development', timestamp: new Date().toISOString() },
    'Nhựa Store API đang hoạt động'
  );
});

// Gắn các nhóm route API theo chức năng
app.use('/api/auth', authSensitiveLimiter, authRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/products', productRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/articles', articleRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/webhooks', webhookRoutes);

// Phục vụ bản build Frontend React SPA khi triển khai gộp trên Render / Production
const frontendDistDir = path.join(__dirname, '../..', 'frontend', 'dist');
const frontendIndexHtml = path.join(frontendDistDir, 'index.html');
if (fs.existsSync(frontendIndexHtml)) {
  app.use(express.static(frontendDistDir));
  /**
   * GET *
   * Fallback cho React Router SPA: trả về index.html cho mọi route frontend,
   * bỏ qua các đường dẫn thuộc /api và /uploads để chuyển xuống notFoundHandler.
   */
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    return res.sendFile(frontendIndexHtml);
  });
}

// Middleware xử lý 404 và lỗi toàn cục (luôn đặt sau cùng)
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
