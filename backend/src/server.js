/**
 * Điểm khởi chạy chính (entry point) của Backend Nhựa Store.
 * Tạo HTTP server từ ứng dụng Express, tự động khởi tạo/kiểm tra CSDL (nếu bật AUTO_INIT_DB)
 * và kích hoạt các tiến trình chạy ngầm (cron jobs).
 */
require('dotenv').config();
const http = require('http');
const app = require('./app');
const { startCronJobs } = require('./jobs/cron.jobs');
const { ensureDatabaseReady } = require('./scripts/initDb');

const PORT = Number(process.env.PORT || 5000);
const server = http.createServer(app);

/**
 * Kiểm tra và khởi tạo cơ sở dữ liệu với cơ chế thử lại khi kết nối thất bại
 * (hữu ích khi container/cloud DB chưa sẵn sàng ngay lúc server khởi động).
 *
 * @param {number} [retries=5] - Số lần thử lại tối đa trước khi dừng.
 * @returns {Promise<void>}
 */
async function bootstrapDatabaseWithRetry(retries = 5) {
  const forceSeed = process.env.FORCE_SEED === 'true';
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const stats = await ensureDatabaseReady({ forceSeed });
      console.log('[Nhựa Store DB] Khởi tạo/kiểm tra CSDL thành công:', stats);
      return;
    } catch (err) {
      console.error(`[Nhựa Store DB] Lần thử ${attempt}/${retries} thất bại:`, err.message);
      // Chờ 3 giây trước khi thử kết nối lại ở lượt tiếp theo
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
}

// Lắng nghe kết nối HTTP và khởi động các tác vụ nền theo cấu hình môi trường
server.listen(PORT, () => {
  console.log(`[Nhựa Store Backend] Đang chạy tại http://localhost:${PORT}`);
  if (process.env.AUTO_INIT_DB === 'true') {
    bootstrapDatabaseWithRetry().then(() => startCronJobs());
  } else {
    startCronJobs();
  }
});
