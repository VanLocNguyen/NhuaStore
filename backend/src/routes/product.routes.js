/**
 * @fileoverview Tuyến đường (Routes) công khai tra cứu, lọc, so sánh và xem chi tiết sản phẩm.
 * Mount tại `/api/products`. Hỗ trợ tìm kiếm tiếng Việt không dấu, lọc cây danh mục đệ quy,
 * tính giá hiệu lực theo Flash Sale và phân loại ảnh sản phẩm mô hình.
 */

const express = require('express');
const db = require('../config/db');
const { RULES } = require('../config/constants');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

// Bảng ánh xạ ký tự tiếng Việt có dấu -> không dấu phục vụ hàm SQL `translate()`
const VN_ACCENTED = 'áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵ';
const VN_PLAIN = 'aaaaaaaaaaaaaaaaadeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy';

/**
 * Chuẩn hóa chuỗi đầu vào về chữ thường, loại bỏ dấu tiếng Việt và khoảng trắng thừa.
 * Dùng để so khớp tìm kiếm không phân biệt dấu với dữ liệu trong PostgreSQL.
 *
 * @param {string} [input=''] - Chuỗi từ khóa tìm kiếm cần chuẩn hóa.
 * @returns {string} Chuỗi không dấu viết thường.
 */
function stripVietnameseDiacritics(input = '') {
  return String(input)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

/**
 * GET /api/products
 * Tra cứu danh sách sản phẩm công khai (không yêu cầu đăng nhập).
 * Hỗ trợ:
 * - Tìm kiếm từ khóa không dấu theo tên sản phẩm, dòng sản phẩm, thương hiệu (`q`).
 * - Lọc theo danh mục đệ quy cả danh mục con (`danh_muc`), thương hiệu, cấp độ grade,
 *   tỉ lệ scale, trạng thái hàng, Flash Sale đang diễn ra và khoảng giá hiệu lực (`gia_tu`, `gia_den`).
 * - Sắp xếp (`newest`, `price_asc`, `price_desc`, `bestseller`) và phân trang (`page`, `limit`).
 */
router.get('/', async (req, res, next) => {
  try {
    const {
      q,
      danh_muc,
      thuong_hieu,
      grade,
      ti_le,
      trang_thai,
      flash_sale,
      gia_tu,
      gia_den,
      sort = 'newest',
      page = 1,
      limit = 12,
    } = req.query;

    // Xây dựng mảng điều kiện WHERE và danh sách tham số động chống SQL Injection
    const conditions = ['sp.da_xoa = false'];
    const params = [];

    // Tìm kiếm không phân biệt dấu tiếng Việt trên tên sản phẩm, dòng sản phẩm và thương hiệu
    if (q && String(q).trim()) {
      const normalizedQuery = stripVietnameseDiacritics(q);
      params.push(`%${normalizedQuery}%`);
      const pIdx = params.length;
      conditions.push(
        `(translate(LOWER(sp.ten_san_pham), '${VN_ACCENTED}', '${VN_PLAIN}') LIKE $${pIdx}
          OR translate(LOWER(COALESCE(sp.dong_san_pham, '')), '${VN_ACCENTED}', '${VN_PLAIN}') LIKE $${pIdx}
          OR translate(LOWER(th.ten_thuong_hieu), '${VN_ACCENTED}', '${VN_PLAIN}') LIKE $${pIdx})`
      );
    }
    // Biểu thức SQL tính giá bán thực tế: ưu tiên giá Flash Sale khi đang trong khung giờ và còn suất
    const effectivePriceSql = `(CASE
      WHEN sp.gia_flash_sale IS NOT NULL
       AND sp.flash_sale_bat_dau <= NOW()
       AND sp.flash_sale_ket_thuc >= NOW()
       AND sp.flash_sale_so_luong > 0
      THEN sp.gia_flash_sale
      ELSE sp.gia_khuyen_mai
    END)`;

    // Lọc danh mục theo slug hoặc mã, mở rộng đệ quy lấy toàn bộ danh mục con bằng CTE
    if (danh_muc) {
      params.push(danh_muc);
      const pIdx = params.length;
      conditions.push(
        `sp.ma_danh_muc IN (
          WITH RECURSIVE dm_tree AS (
            SELECT ma_danh_muc FROM danh_muc WHERE duong_dan_slug = $${pIdx} OR ma_danh_muc = $${pIdx}
            UNION ALL
            SELECT c.ma_danh_muc FROM danh_muc c INNER JOIN dm_tree p ON c.ma_danh_muc_cha = p.ma_danh_muc
          )
          SELECT ma_danh_muc FROM dm_tree
        )`
      );
    }
    if (thuong_hieu) {
      params.push(thuong_hieu);
      conditions.push(`sp.ma_thuong_hieu = $${params.length}`);
    }
    if (grade) {
      params.push(grade);
      conditions.push(`sp.cap_do_grade = $${params.length}`);
    }
    if (ti_le) {
      params.push(ti_le);
      conditions.push(`sp.ti_le_scale = $${params.length}`);
    }
    if (trang_thai) {
      params.push(trang_thai);
      conditions.push(`sp.trang_thai_hang = $${params.length}`);
    }
    if (String(flash_sale) === 'true') {
      conditions.push(
        `(sp.gia_flash_sale IS NOT NULL
          AND sp.flash_sale_bat_dau <= NOW()
          AND sp.flash_sale_ket_thuc >= NOW()
          AND sp.flash_sale_so_luong > 0)`
      );
    }
    if (gia_tu !== undefined && gia_tu !== '' && !Number.isNaN(Number(gia_tu))) {
      params.push(Number(gia_tu));
      conditions.push(`${effectivePriceSql} >= $${params.length}`);
    }
    if (gia_den !== undefined && gia_den !== '' && !Number.isNaN(Number(gia_den))) {
      params.push(Number(gia_den));
      conditions.push(`${effectivePriceSql} <= $${params.length}`);
    }

    // Ánh xạ tiêu chí sắp xếp an toàn (whitelist) và giới hạn phân trang
    const orderByMap = {
      newest: 'sp.ngay_tao DESC',
      price_asc: `${effectivePriceSql} ASC`,
      price_desc: `${effectivePriceSql} DESC`,
      bestseller: 'so_luong_da_ban DESC, sp.ngay_tao DESC',
    };
    const orderBy = orderByMap[sort] || orderByMap.newest;

    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 12));
    const offset = (Math.max(1, Number(page) || 1) - 1) * safeLimit;
    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    // Truy vấn danh sách sản phẩm kèm tổng số lượng đã bán (loại trừ đơn đã hủy) và ảnh chính
    const { rows: items } = await db.query(
      `SELECT sp.*,
              th.ten_thuong_hieu,
              dm.ten_danh_muc,
              COALESCE(sales.so_luong_da_ban, 0)::int AS so_luong_da_ban,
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
       LEFT JOIN (
         SELECT ctdh.ma_san_pham, SUM(ctdh.so_luong) AS so_luong_da_ban
         FROM chi_tiet_don_hang ctdh
         JOIN don_hang dh ON dh.ma_don_hang = ctdh.ma_don_hang
         WHERE dh.trang_thai_don_hang <> 'DA_HUY'
         GROUP BY ctdh.ma_san_pham
       ) sales ON sales.ma_san_pham = sp.ma_san_pham
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT ${safeLimit} OFFSET ${offset}`,
      params
    );

    // Đếm tổng số sản phẩm khớp bộ lọc để trả về metadata phân trang
    const { rows: countRows } = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM san_pham sp
       JOIN thuong_hieu th ON th.ma_thuong_hieu = sp.ma_thuong_hieu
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
 * GET /api/products/compare?ids=id1,id2,id3
 * Lấy thông tin chi tiết của từ 1 đến tối đa `RULES.MAX_COMPARE_PRODUCTS` (3) sản phẩm để so sánh.
 * Công khai (không yêu cầu đăng nhập). Kèm thương hiệu, danh mục, trạng thái Flash Sale và ảnh chính.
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
              (sp.gia_flash_sale IS NOT NULL
               AND sp.flash_sale_bat_dau <= NOW()
               AND sp.flash_sale_ket_thuc >= NOW()
               AND sp.flash_sale_so_luong > 0) AS dang_flash_sale,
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
 * GET /api/products/:slug
 * Lấy chi tiết một sản phẩm theo đường dẫn `duong_dan_slug` hoặc `ma_san_pham`.
 * Công khai (không yêu cầu đăng nhập). Trả về kèm:
 * - Danh sách toàn bộ hình ảnh và phiên bản đã phân nhóm (`anh_hop`, `anh_mo_hinh`, `anh_runner`, `anh_phu_kien`).
 * - Danh sách đánh giá đã được duyệt (`DA_DUYET`) kèm tên và hạng thành viên của người đánh giá.
 */
router.get('/:slug', async (req, res, next) => {
  try {
    // Tìm sản phẩm theo slug hoặc mã sản phẩm (chưa bị xóa mềm)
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

    // Truy vấn song song thư viện ảnh (sắp theo ảnh chính -> loại ảnh -> thứ tự) và đánh giá đã duyệt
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

    // Gom nhóm hình ảnh theo từng tab hiển thị trên trang chi tiết sản phẩm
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
