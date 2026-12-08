const express = require('express');
const db = require('../config/db');
const { RULES } = require('../config/constants');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * GET /api/products
 * Tra cứu, tìm kiếm từ khóa, lọc đa tiêu chí (danh mục, thương hiệu, grade, khoảng giá, trạng thái) & sắp xếp
 */
router.get('/', async (req, res, next) => {
  try {
    const {
      q,
      danh_muc,
      thuong_hieu,
      grade,
      trang_thai,
      gia_tu,
      gia_den,
      sort = 'newest',
      page = 1,
      limit = 12,
    } = req.query;

    const conditions = ['sp.da_xoa = false'];
    const params = [];

    if (q) {
      params.push(`%${q.trim()}%`);
      conditions.push(`(sp.ten_san_pham ILIKE $${params.length} OR sp.dong_san_pham ILIKE $${params.length})`);
    }
    if (danh_muc) {
      params.push(danh_muc);
      conditions.push(`(dm.duong_dan_slug = $${params.length} OR sp.ma_danh_muc = $${params.length})`);
    }
    if (thuong_hieu) {
      params.push(thuong_hieu);
      conditions.push(`sp.ma_thuong_hieu = $${params.length}`);
    }
    if (grade) {
      params.push(grade);
      conditions.push(`sp.cap_do_grade = $${params.length}`);
    }
    if (trang_thai) {
      params.push(trang_thai);
      conditions.push(`sp.trang_thai_hang = $${params.length}`);
    }
    if (gia_tu) {
      params.push(Number(gia_tu));
      conditions.push(`sp.gia_khuyen_mai >= $${params.length}`);
    }
    if (gia_den) {
      params.push(Number(gia_den));
      conditions.push(`sp.gia_khuyen_mai <= $${params.length}`);
    }

    const orderByMap = {
      newest: 'sp.ngay_tao DESC',
      price_asc: 'sp.gia_khuyen_mai ASC',
      price_desc: 'sp.gia_khuyen_mai DESC',
    };
    const orderBy = orderByMap[sort] || orderByMap.newest;

    const safeLimit = Math.min(48, Math.max(1, Number(limit) || 12));
    const offset = (Math.max(1, Number(page) || 1) - 1) * safeLimit;
    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const { rows: items } = await db.query(
      `SELECT sp.*,
              th.ten_thuong_hieu,
              dm.ten_danh_muc,
              (SELECT ha.duong_dan_anh FROM hinh_anh_san_pham ha
               WHERE ha.ma_san_pham = sp.ma_san_pham
               ORDER BY ha.la_anh_chinh DESC LIMIT 1) AS anh_chinh,
              (sp.gia_flash_sale IS NOT NULL
               AND sp.flash_sale_bat_dau <= NOW()
               AND sp.flash_sale_ket_thuc >= NOW()
               AND sp.flash_sale_so_luong > 0) AS dang_flash_sale
       FROM san_pham sp
       JOIN thuong_hieu th ON th.ma_thuong_hieu = sp.ma_thuong_hieu
       JOIN danh_muc dm ON dm.ma_danh_muc = sp.ma_danh_muc
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT ${safeLimit} OFFSET ${offset}`,
      params
    );

    const { rows: countRows } = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM san_pham sp
       JOIN danh_muc dm ON dm.ma_danh_muc = sp.ma_danh_muc
       ${whereClause}`,
      params
    );

    return sendSuccess(res, {
      items,
      pagination: {
        page: Number(page) || 1,
        limit: safeLimit,
        total: countRows[0].total,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/products/compare?ids=id1,id2,id3 (So sánh tối đa 3 sản phẩm)
 */
router.get('/compare', async (req, res, next) => {
  try {
    const ids = String(req.query.ids || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (ids.length === 0 || ids.length > RULES.MAX_COMPARE_PRODUCTS) {
      return sendError(res, `Chỉ được so sánh từ 1 đến tối đa ${RULES.MAX_COMPARE_PRODUCTS} sản phẩm.`, 400);
    }

    const { rows } = await db.query(
      `SELECT sp.*, th.ten_thuong_hieu, dm.ten_danh_muc,
              (SELECT ha.duong_dan_anh FROM hinh_anh_san_pham ha
               WHERE ha.ma_san_pham = sp.ma_san_pham
               ORDER BY ha.la_anh_chinh DESC LIMIT 1) AS anh_chinh
       FROM san_pham sp
       JOIN thuong_hieu th ON th.ma_thuong_hieu = sp.ma_thuong_hieu
       JOIN danh_muc dm ON dm.ma_danh_muc = sp.ma_danh_muc
       WHERE sp.ma_san_pham = ANY($1::varchar[]) AND sp.da_xoa = false`,
      [ids]
    );

    return sendSuccess(res, rows, 'Lấy danh sách so sánh sản phẩm thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/products/:slug — Chi tiết sản phẩm kèm thư viện ảnh & đánh giá đã duyệt
 */
router.get('/:slug', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { rows } = await db.query(
      `SELECT sp.*, th.ten_thuong_hieu, dm.ten_danh_muc,
              (sp.gia_flash_sale IS NOT NULL
               AND sp.flash_sale_bat_dau <= NOW()
               AND sp.flash_sale_ket_thuc >= NOW()
               AND sp.flash_sale_so_luong > 0) AS dang_flash_sale
       FROM san_pham sp
       JOIN thuong_hieu th ON th.ma_thuong_hieu = sp.ma_thuong_hieu
       JOIN danh_muc dm ON dm.ma_danh_muc = sp.ma_danh_muc
       WHERE (sp.duong_dan_slug = $1 OR sp.ma_san_pham = $1) AND sp.da_xoa = false`,
      [slug]
    );

    if (rows.length === 0) {
      return sendError(res, 'Không tìm thấy sản phẩm.', 404);
    }

    const product = rows[0];
    const [imagesRes, reviewsRes] = await Promise.all([
      db.query(
        `SELECT * FROM hinh_anh_san_pham
         WHERE ma_san_pham = $1
         ORDER BY
           la_anh_chinh DESC,
           CASE loai_hinh_anh
             WHEN 'ANH_HOP' THEN 1
             WHEN 'ANH_MO_HINH' THEN 2
             WHEN 'ANH_RUNNER' THEN 3
             WHEN 'ANH_PHU_KIEN' THEN 4
             ELSE 5
           END ASC,
           thu_tu ASC`,
        [product.ma_san_pham]
      ),
      db.query(
        `SELECT dg.*, nd.ho_ten, nd.hang_thanh_vien
         FROM danh_gia_san_pham dg
         JOIN chi_tiet_don_hang ctdh ON ctdh.ma_chi_tiet_don = dg.ma_chi_tiet_don
         JOIN nguoi_dung nd ON nd.ma_nguoi_dung = dg.ma_nguoi_dung
         WHERE ctdh.ma_san_pham = $1 AND dg.trang_thai_duyet = 'DA_DUYET'
         ORDER BY dg.ngay_danh_gia DESC`,
        [product.ma_san_pham]
      ),
    ]);

    const hinhAnh = imagesRes.rows;
    const hinh_anh_theo_nhom = {
      anh_hop: hinhAnh.filter((i) => i.loai_hinh_anh === 'ANH_HOP'),
      anh_mo_hinh: hinhAnh.filter((i) => i.loai_hinh_anh === 'ANH_MO_HINH'),
      anh_runner: hinhAnh.filter((i) => i.loai_hinh_anh === 'ANH_RUNNER'),
      anh_phu_kien: hinhAnh.filter((i) => i.loai_hinh_anh === 'ANH_PHU_KIEN'),
    };

    return sendSuccess(res, {
      ...product,
      hinh_anh: hinhAnh,
      hinh_anh_theo_nhom,
      danh_gia: reviewsRes.rows,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
