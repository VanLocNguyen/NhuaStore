/**
 * Script khởi tạo và kiểm tra tính sẵn sàng của cơ sở dữ liệu PostgreSQL.
 * Có thể chạy trực tiếp qua CLI (`node src/scripts/initDb.js`) hoặc được gọi tự động từ `server.js`
 * để nạp `database/schema.sql` (nếu chưa có bảng) và `database/seed.sql` (nếu chưa có dữ liệu mẫu).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

/**
 * Kiểm tra cấu trúc bảng và dữ liệu ban đầu trong PostgreSQL; tự động nạp `schema.sql`
 * và `seed.sql` khi cần thiết, sau đó trả về thống kê số lượng bản ghi các bảng cốt lõi.
 *
 * @param {object} [options={}] - Tùy chọn khởi tạo.
 * @param {boolean} [options.forceSeed=false] - Nếu `true`, ép chạy lại `seed.sql` kể cả khi đã có sản phẩm.
 * @returns {Promise<{users: number, categories: number, brands: number, products: number, orders: number}>}
 */
async function ensureDatabaseReady({ forceSeed = false } = {}) {
  const schemaPath = path.join(__dirname, '../../../database/schema.sql');
  const seedPath = path.join(__dirname, '../../../database/seed.sql');

  const client = await pool.connect();
  try {
    // 1. Kiểm tra sự tồn tại của bảng `san_pham`; nếu chưa có thì nạp toàn bộ schema
    const tblCheck = await client.query(`SELECT to_regclass('public.san_pham') AS tbl`);
    if (!tblCheck.rows[0]?.tbl) {
      console.log('[db:init] Chưa có bảng dữ liệu — đang nạp database/schema.sql...');
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await client.query(schemaSql);
      console.log('[db:init] Nạp schema.sql thành công!');
    }

    // 2. Nếu chưa có sản phẩm nào hoặc bật `forceSeed` thì nạp dữ liệu mẫu ban đầu
    const prodCheck = await client.query(`SELECT COUNT(*)::int AS cnt FROM san_pham`);
    if (prodCheck.rows[0].cnt === 0 || forceSeed) {
      console.log('[db:init] Đang nạp database/seed.sql (68 sản phẩm & tài khoản mẫu)...');
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      await client.query(seedSql);
      console.log('[db:init] Nạp seed.sql thành công!');
    } else {
      console.log(`[db:init] CSDL đã sẵn sàng (${prodCheck.rows[0].cnt} sản phẩm).`);
    }

    // 3. Truy vấn số lượng bản ghi tổng quan để xác nhận trạng thái CSDL
    const summary = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM nguoi_dung) AS users,
        (SELECT COUNT(*)::int FROM danh_muc) AS categories,
        (SELECT COUNT(*)::int FROM thuong_hieu) AS brands,
        (SELECT COUNT(*)::int FROM san_pham) AS products,
        (SELECT COUNT(*)::int FROM don_hang) AS orders
    `);
    return summary.rows[0];
  } finally {
    client.release();
  }
}

// Chỉ thực thi trực tiếp và đóng pool khi file được chạy như script độc lập qua Node CLI
if (require.main === module) {
  ensureDatabaseReady({ forceSeed: process.env.FORCE_SEED === 'true' })
    .then((stats) => {
      console.log('[db:init] Hoàn tất! Thống kê dữ liệu:', stats);
      return pool.end();
    })
    .catch((err) => {
      console.error('[db:init] Lỗi khởi tạo CSDL:', err.message);
      pool.end().finally(() => process.exit(1));
    });
}

module.exports = { ensureDatabaseReady };
