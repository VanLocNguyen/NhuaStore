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
    } else {
      // Dọn bỏ dữ liệu & các cột Blind Box cũ nếu vẫn tồn tại trên CSDL cũ
      const removedBlindBoxIds = [
        '40000000-0000-4000-8000-000000000016',
        '40000000-0000-4000-8000-000000000017',
        '40000000-0000-4000-8000-000000000018',
        '40000000-0000-4000-8000-000000000039',
        '40000000-0000-4000-8000-000000000040',
        '40000000-0000-4000-8000-000000000041',
        '40000000-0000-4000-8000-000000000042',
        '40000000-0000-4000-8000-000000000043',
        '40000000-0000-4000-8000-000000000044',
        '40000000-0000-4000-8000-000000000045',
        '40000000-0000-4000-8000-000000000046',
        '40000000-0000-4000-8000-000000000047',
        '40000000-0000-4000-8000-000000000048',
        '40000000-0000-4000-8000-000000000049',
        '40000000-0000-4000-8000-000000000050',
        '40000000-0000-4000-8000-000000000051',
        '40000000-0000-4000-8000-000000000052',
        '40000000-0000-4000-8000-000000000053',
        '40000000-0000-4000-8000-000000000054',
        '40000000-0000-4000-8000-000000000055',
        '40000000-0000-4000-8000-000000000069',
        '40000000-0000-4000-8000-000000000070',
      ];
      await client.query('BEGIN');
      try {
        await client.query(
          `DELETE FROM danh_gia_san_pham WHERE ma_chi_tiet_don IN (
             SELECT ma_chi_tiet_don FROM chi_tiet_don_hang WHERE ma_san_pham = ANY($1::varchar[])
           )`,
          [removedBlindBoxIds]
        );
        await client.query(`DELETE FROM chi_tiet_don_hang WHERE ma_san_pham = ANY($1::varchar[])`, [removedBlindBoxIds]);

        // Tạm tắt trigger khóa sửa/xóa audit log để dọn dữ liệu nhập kho của 22 mẫu Blind Box cũ
        await client.query(`ALTER TABLE "chi_tiet_nhap_kho" DISABLE TRIGGER trg_immutable_chi_tiet_nhap_kho`);
        await client.query(`ALTER TABLE "phieu_nhap_kho" DISABLE TRIGGER trg_immutable_phieu_nhap_kho`);
        try {
          await client.query(`DELETE FROM chi_tiet_nhap_kho WHERE ma_san_pham = ANY($1::varchar[])`, [removedBlindBoxIds]);
          await client.query(`DELETE FROM phieu_nhap_kho WHERE ma_phieu_nhap = 'a0000000-0000-4000-8000-000000000009'`);
          await client.query(
            `UPDATE phieu_nhap_kho
             SET tong_gia_tri = 5650000.00, ghi_chu = 'Nhập bổ sung 3 bộ Blokees Transformers'
             WHERE ma_phieu_nhap = 'a0000000-0000-4000-8000-000000000011' AND tong_gia_tri = 49000000.00`
          );
        } finally {
          await client.query(`ALTER TABLE "chi_tiet_nhap_kho" ENABLE TRIGGER trg_immutable_chi_tiet_nhap_kho`);
          await client.query(`ALTER TABLE "phieu_nhap_kho" ENABLE TRIGGER trg_immutable_phieu_nhap_kho`);
        }

        await client.query(`DELETE FROM gio_hang WHERE ma_san_pham = ANY($1::varchar[])`, [removedBlindBoxIds]);
        await client.query(`DELETE FROM danh_sach_yeu_thich WHERE ma_san_pham = ANY($1::varchar[])`, [removedBlindBoxIds]);
        await client.query(`DELETE FROM hinh_anh_san_pham WHERE ma_san_pham = ANY($1::varchar[])`, [removedBlindBoxIds]);
        await client.query(`DELETE FROM san_pham WHERE ma_san_pham = ANY($1::varchar[])`, [removedBlindBoxIds]);
        await client.query(
          `UPDATE don_hang
           SET tong_tien_hang = 858000.00, tong_thanh_toan = 888000.00,
               ghi_chu_don_hang = 'Đơn bộ sưu tập Blokees Marvel'
           WHERE ma_don_hang = '90000000-0000-4000-8000-000000000009' AND tong_tien_hang = 1454000.00`
        );
        await client.query(
          `UPDATE danh_muc SET ten_danh_muc = 'Blokees', duong_dan_slug = 'blokees'
           WHERE ma_danh_muc = '30000000-0000-4000-8000-000000000007' AND duong_dan_slug = 'blokees-blind-box'`
        );
        await client.query(
          `DELETE FROM danh_muc
           WHERE ma_danh_muc = '30000000-0000-4000-8000-000000000009'
             AND NOT EXISTS (SELECT 1 FROM san_pham WHERE ma_danh_muc = '30000000-0000-4000-8000-000000000009')`
        );
        // Đồng bộ nhóm Mecha Third-Party & tách chi tiết theo từng hãng (Motor Nuclear, SNAA, HEMOXIAN)
        await client.query(
          `UPDATE danh_muc SET ten_danh_muc = 'Mecha Third-Party', duong_dan_slug = 'mecha-third-party'
           WHERE ma_danh_muc = '30000000-0000-4000-8000-000000000006'`
        );
        await client.query(
          `UPDATE danh_muc SET ten_danh_muc = 'Motor Nuclear', duong_dan_slug = 'motor-nuclear'
           WHERE ma_danh_muc = '30000000-0000-4000-8000-000000000018'`
        );
        await client.query(`
          INSERT INTO "danh_muc" ("ma_danh_muc", "ten_danh_muc", "duong_dan_slug", "ma_danh_muc_cha", "da_xoa", "thoi_gian_xoa") VALUES
            ('30000000-0000-4000-8000-000000000019', 'SNAA (Supernova)', 'snaa-supernova', '30000000-0000-4000-8000-000000000006', false, NULL),
            ('30000000-0000-4000-8000-000000000020', 'HEMOXIAN / Nonzero Studio', 'hemoxian', '30000000-0000-4000-8000-000000000006', false, NULL)
          ON CONFLICT ("ma_danh_muc") DO UPDATE SET
            "ten_danh_muc" = EXCLUDED."ten_danh_muc",
            "duong_dan_slug" = EXCLUDED."duong_dan_slug",
            "ma_danh_muc_cha" = EXCLUDED."ma_danh_muc_cha";
        `);
        await client.query(
          `UPDATE san_pham SET ma_danh_muc = '30000000-0000-4000-8000-000000000019'
           WHERE ma_thuong_hieu = '20000000-0000-4000-8000-000000000005' AND ma_danh_muc = '30000000-0000-4000-8000-000000000018'`
        );
        await client.query(
          `UPDATE san_pham SET ma_danh_muc = '30000000-0000-4000-8000-000000000020'
           WHERE ma_thuong_hieu = '20000000-0000-4000-8000-000000000006' AND ma_danh_muc = '30000000-0000-4000-8000-000000000018'`
        );
        // Dọn các danh mục con rỗng cũ (không có sản phẩm) dưới Mecha Third-Party & Blokees
        await client.query(`
          DELETE FROM danh_muc
          WHERE ma_danh_muc_cha IN ('30000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000007')
            AND ma_danh_muc NOT IN (
              '30000000-0000-4000-8000-000000000008',
              '30000000-0000-4000-8000-000000000018',
              '30000000-0000-4000-8000-000000000019',
              '30000000-0000-4000-8000-000000000020',
              '30000000-0000-4000-8000-000000000023'
            )
            AND NOT EXISTS (SELECT 1 FROM san_pham WHERE san_pham.ma_danh_muc = danh_muc.ma_danh_muc)
            AND NOT EXISTS (SELECT 1 FROM danh_muc c2 WHERE c2.ma_danh_muc_cha = danh_muc.ma_danh_muc)
        `);

        await client.query(`
          ALTER TABLE "san_pham"
            DROP COLUMN IF EXISTS "la_blind_box",
            DROP COLUMN IF EXISTS "so_hop_moi_full_box",
            DROP COLUMN IF EXISTS "gia_hop_le_niem_yet",
            DROP COLUMN IF EXISTS "gia_hop_le_khuyen_mai",
            DROP COLUMN IF EXISTS "gia_full_box_niem_yet",
            DROP COLUMN IF EXISTS "gia_full_box_khuyen_mai";
          ALTER TABLE "gio_hang"
            DROP COLUMN IF EXISTS "hinh_thuc_mua";
          ALTER TABLE "chi_tiet_don_hang"
            DROP COLUMN IF EXISTS "hinh_thuc_mua";
        `);
        await client.query('COMMIT');
      } catch (migErr) {
        await client.query('ROLLBACK');
        throw migErr;
      }
    }

    // 2. Nạp seed.sql nếu CSDL trống, bật `forceSeed`, hoặc thiếu đợt dữ liệu Pre-order/Đánh giá mới nhất
    const seedStatus = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM san_pham) AS cnt,
        EXISTS (SELECT 1 FROM san_pham WHERE ma_san_pham = '40000000-0000-4000-8000-000000000079') AS has_latest_preorder,
        EXISTS (SELECT 1 FROM danh_gia_san_pham WHERE ma_danh_gia = '92000000-0000-4000-8000-000000000024') AS has_latest_reviews
    `);
    const { cnt, has_latest_preorder: hasLatestPreorder, has_latest_reviews: hasLatestReviews } = seedStatus.rows[0];
    if (cnt === 0 || forceSeed || !hasLatestPreorder || !hasLatestReviews) {
      console.log('[db:init] Đang nạp database/seed.sql (sản phẩm, Pre-order & đánh giá mẫu)...');
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      await client.query(seedSql);
      console.log('[db:init] Nạp seed.sql thành công!');
    } else {
      console.log(`[db:init] CSDL đã sẵn sàng (${cnt} sản phẩm).`);
    }

    // 3. Truy vấn số lượng bản ghi tổng quan để xác nhận trạng thái CSDL
    const summary = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM nguoi_dung) AS users,
        (SELECT COUNT(*)::int FROM danh_muc) AS categories,
        (SELECT COUNT(*)::int FROM thuong_hieu) AS brands,
        (SELECT COUNT(*)::int FROM san_pham) AS products,
        (SELECT COUNT(*)::int FROM san_pham WHERE la_pre_order = true) AS preorders,
        (SELECT COUNT(*)::int FROM don_hang) AS orders,
        (SELECT COUNT(*)::int FROM danh_gia_san_pham) AS reviews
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
