const { Pool } = require('pg');
require('dotenv').config();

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

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]', err.message);
});

/**
 * Thực thi nghiệp vụ trong 1 Database Transaction nguyên tử (BEGIN/COMMIT/ROLLBACK).
 * Bắt buộc dùng cho các luồng trừ/hoàn tồn kho 2 lớp với SELECT ... FOR UPDATE.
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
    client.release();
  }
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  withTransaction,
};
