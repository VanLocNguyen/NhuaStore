/**
 * Module cấu hình và quản lý kết nối PostgreSQL (Connection Pool).
 * Hỗ trợ kết nối qua DATABASE_URL (Render/Cloud) hoặc các biến PGHOST/PGPORT/PGDATABASE cục bộ,
 * đồng thời cung cấp tiện ích `query` và `withTransaction` để thực thi giao dịch nguyên tử.
 */
const { Pool } = require('pg');
require('dotenv').config();

/**
 * Xác định cấu hình SSL phù hợp cho chuỗi kết nối PostgreSQL dựa trên biến PGSSL,
 * tham số sslmode trong URL và tên miền của máy chủ CSDL.
 *
 * @param {string} connStr - Chuỗi kết nối PostgreSQL (DATABASE_URL).
 * @returns {boolean|{rejectUnauthorized: boolean}} Cấu hình SSL truyền cho `pg.Pool`.
 */
function resolveSslConfig(connStr) {
  if (process.env.PGSSL === 'false') return false;
  if (process.env.PGSSL === 'true') return { rejectUnauthorized: false };
  if (!connStr) return false;
  if (/sslmode=disable/i.test(connStr)) return false;
  if (/sslmode=require/i.test(connStr)) return { rejectUnauthorized: false };
  try {
    const host = new URL(connStr).hostname;
    // Render internal DB hostname (vd: dpg-xxxx-a) không dùng SSL; host có tên miền ngoài dùng SSL
    if (!host.includes('.') || host === 'localhost' || host === '127.0.0.1') {
      return false;
    }
  } catch {
    return { rejectUnauthorized: false };
  }
  return { rejectUnauthorized: false };
}

// Ưu tiên cấu hình qua DATABASE_URL (môi trường cloud), fallback sang thông số PG* cục bộ
const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: resolveSslConfig(process.env.DATABASE_URL),
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    }
  : {
      host: process.env.PGHOST || 'localhost',
      port: Number(process.env.PGPORT || 5432),
      database: process.env.PGDATABASE || 'nhua_store',
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || '',
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

const pool = new Pool(poolConfig);

// Ghi log khi có kết nối nhàn rỗi trong pool gặp sự cố bất ngờ để tránh crash tiến trình
pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]', err.message);
});

/**
 * Thực thi nghiệp vụ trong 1 Database Transaction nguyên tử (BEGIN/COMMIT/ROLLBACK).
 * Bắt buộc dùng cho các luồng trừ/hoàn tồn kho 2 lớp với SELECT ... FOR UPDATE.
 *
 * @template T
 * @param {(client: import('pg').PoolClient) => Promise<T>} callback - Hàm nghiệp vụ nhận `client` đang mở transaction.
 * @returns {Promise<T>} Kết quả trả về từ `callback` sau khi COMMIT thành công.
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    // Luôn giải phóng kết nối trả về pool dù thành công hay thất bại
    client.release();
  }
}

module.exports = {
  pool,
  /**
   * Thực thi nhanh một câu truy vấn SQL đơn lẻ qua connection pool.
   *
   * @param {string} text - Câu lệnh SQL có thể chứa tham số ($1, $2, ...).
   * @param {Array<any>} [params] - Danh sách giá trị tham số truyền vào câu lệnh SQL.
   * @returns {Promise<import('pg').QueryResult>}
   */
  query: (text, params) => pool.query(text, params),
  withTransaction,
};
