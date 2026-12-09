require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function ensureDatabaseReady({ forceSeed = false } = {}) {
  const schemaPath = path.join(__dirname, '../../../database/schema.sql');
  const seedPath = path.join(__dirname, '../../../database/seed.sql');

  const client = await pool.connect();
  try {
    const tblCheck = await client.query(`SELECT to_regclass('public.san_pham') AS tbl`);
    if (!tblCheck.rows[0]?.tbl) {
      console.log('[db:init] Chưa có bảng dữ liệu — đang nạp database/schema.sql...');
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await client.query(schemaSql);
      console.log('[db:init] Nạp schema.sql thành công!');
    }

    const prodCheck = await client.query(`SELECT COUNT(*)::int AS cnt FROM san_pham`);
    if (prodCheck.rows[0].cnt === 0 || forceSeed) {
      console.log('[db:init] Đang nạp database/seed.sql (68 sản phẩm & tài khoản mẫu)...');
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      await client.query(seedSql);
      console.log('[db:init] Nạp seed.sql thành công!');
    } else {
      console.log(`[db:init] CSDL đã sẵn sàng (${prodCheck.rows[0].cnt} sản phẩm).`);
    }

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
