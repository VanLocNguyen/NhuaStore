const express = require('express');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth, requireRoles } = require('../middlewares/auth.middleware');
const { ROLES, RULES, ORDER_STATUS, ORDER_TYPE, PAYMENT_STATUS, GUNPLA_GRADES } = require('../config/constants');
const { refundPayment } = require('../services/momo.service');
const { sendPreOrderReminderEmail } = require('../services/mail.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth, requireRoles(ROLES.ADMIN));

// ============================================================================
// 1. DASHBOARD & XUẤT BÁO CÁO EXCEL / PDF
// ============================================================================
router.get('/dashboard', async (req, res, next) => {
  try {
    const [revenueRes, statusRes, lowStockRes, pendingReturnsRes] = await Promise.all([
      db.query(
        `SELECT
           COUNT(*)::int AS tong_don_hang,
           COALESCE(SUM(tong_thanh_toan) FILTER (WHERE trang_thai_don_hang = $1), 0)::numeric AS doanh_thu_hoan_thanh,
           COUNT(*) FILTER (WHERE loai_don_hang = 'PRE_ORDER')::int AS tong_don_preorder
         FROM don_hang`,
        [ORDER_STATUS.COMPLETED]
      ),
      db.query(
        `SELECT trang_thai_don_hang, COUNT(*)::int AS so_luong
         FROM don_hang GROUP BY trang_thai_don_hang`
      ),
      db.query(
        `SELECT ma_san_pham, ten_san_pham, so_luong_ton_kho, so_luong_kha_dung, so_luong_kho_loi
         FROM san_pham
         WHERE da_xoa = false AND la_pre_order = false AND so_luong_kha_dung <= $1
         ORDER BY so_luong_kha_dung ASC`,
        [RULES.LOW_STOCK_THRESHOLD]
      ),
      db.query(
        `SELECT COUNT(*)::int AS cho_duyet FROM yeu_cau_doi_tra WHERE trang_thai_yeu_cau = 'DANG_CHO_DUYET'`
      ),
    ]);

    return sendSuccess(res, {
      tong_quan: revenueRes.rows[0],
      thong_ke_trang_thai: statusRes.rows,
      canh_bao_ton_thap: lowStockRes.rows,
      doi_tra_cho_duyet: pendingReturnsRes.rows[0].cho_duyet,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/reports/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'excel').toLowerCase();
    const { rows: orders } = await db.query(
      `SELECT ma_hien_thi, loai_don_hang, ten_nguoi_nhan_snapshot, tong_thanh_toan,
              phuong_thuc_thanh_toan, trang_thai_don_hang, ngay_tao
       FROM don_hang ORDER BY ngay_tao DESC LIMIT 500`
    );

    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="nhua-store-report.pdf"');
      const doc = new PDFDocument({ margin: 40 });
      doc.pipe(res);
      doc.fontSize(18).text('NHUA STORE - BAO CAO DOANH THU & DON HANG', { align: 'center' });
      doc.moveDown();
      doc.fontSize(10).text(`Ngay xuat: ${new Date().toLocaleString('vi-VN')}`);
      doc.moveDown();

      orders.forEach((o, idx) => {
        doc
          .fontSize(9)
          .text(
            `${idx + 1}. ${o.ma_hien_thi} | ${o.loai_don_hang} | ${Number(o.tong_thanh_toan).toLocaleString('vi-VN')} VND | ${o.phuong_thuc_thanh_toan} | ${o.trang_thai_don_hang}`
          );
      });
      doc.end();
      return;
    }

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Bao Cao Don Hang');
    ws.columns = [
      { header: 'Mã đơn', key: 'ma_hien_thi', width: 22 },
      { header: 'Loại đơn', key: 'loai_don_hang', width: 14 },
      { header: 'Người nhận', key: 'ten_nguoi_nhan_snapshot', width: 24 },
      { header: 'Tổng thanh toán (VNĐ)', key: 'tong_thanh_toan', width: 20 },
      { header: 'Thanh toán', key: 'phuong_thuc_thanh_toan', width: 14 },
      { header: 'Trạng thái', key: 'trang_thai_don_hang', width: 20 },
      { header: 'Ngày tạo', key: 'ngay_tao', width: 22 },
    ];
    orders.forEach((o) => ws.addRow({ ...o, tong_thanh_toan: Number(o.tong_thanh_toan) }));

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="nhua-store-report.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 2. QUẢN LÝ TÀI KHOẢN & PHÂN QUYỀN RBAC
// ============================================================================
router.get('/users', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ma_nguoi_dung, email, ho_ten, so_dien_thoai, vai_tro, hang_thanh_vien,
              diem_tich_luy, tong_chi_tieu, trang_thai_tai_khoan, ngay_tao
       FROM nguoi_dung ORDER BY ngay_tao DESC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/users', async (req, res, next) => {
  try {
    const { email, mat_khau, ho_ten, so_dien_thoai, vai_tro = ROLES.STAFF } = req.body;
    if (!email || !mat_khau || !ho_ten || ![ROLES.STAFF, ROLES.ADMIN].includes(vai_tro)) {
      return sendError(res, 'Thông tin tài khoản nội bộ không hợp lệ.', 400);
    }
    const hash = await bcrypt.hash(mat_khau, 10);
    const { rows } = await db.query(
      `INSERT INTO nguoi_dung (ma_nguoi_dung, email, mat_khau_hash, ho_ten, so_dien_thoai, vai_tro, trang_thai_tai_khoan)
       VALUES ($1, $2, $3, $4, $5, $6, 'HOAT_DONG')
       RETURNING ma_nguoi_dung, email, ho_ten, vai_tro, trang_thai_tai_khoan`,
      [uuidv4(), email.trim().toLowerCase(), hash, ho_ten.trim(), so_dien_thoai || null, vai_tro]
    );
    return sendSuccess(res, rows[0], 'Tạo tài khoản nội bộ thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

router.patch('/users/:id/status', async (req, res, next) => {
  try {
    const { trang_thai_tai_khoan, vai_tro } = req.body;
    const { rows } = await db.query(
      `UPDATE nguoi_dung
       SET trang_thai_tai_khoan = COALESCE($1, trang_thai_tai_khoan),
           vai_tro = COALESCE($2, vai_tro),
           refresh_token_hash = CASE WHEN $1 = 'TAM_KHOA' THEN NULL ELSE refresh_token_hash END
       WHERE ma_nguoi_dung = $3
       RETURNING ma_nguoi_dung, email, ho_ten, vai_tro, trang_thai_tai_khoan`,
      [trang_thai_tai_khoan || null, vai_tro || null, req.params.id]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy tài khoản.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật quyền/trạng thái tài khoản thành công.');
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 3. SẢN PHẨM, DANH MỤC, THƯƠNG HIỆU, PRE-ORDER & FLASH SALE (SOFT DELETE)
// ============================================================================
// Helper kiểm tra quy tắc: Cấp độ (HG, RG, MG, PG...) chỉ áp dụng cho sản phẩm Gundam thuộc thương hiệu Bandai
async function validateBandaiGundamGrade({ maThuongHieu, maDanhMuc, tenSanPham = '', dongSanPham = '', capDoGrade }) {
  if (!capDoGrade) return { ok: true, normalizedGrade: null };

  const grade = String(capDoGrade).trim();
  if (!GUNPLA_GRADES.includes(grade)) {
    return {
      ok: false,
      message: `Cấp độ không hợp lệ. Chỉ chấp nhận các dòng Gunpla Bandai: ${GUNPLA_GRADES.join(', ')}.`,
    };
  }

  const brandRes = await db.query(`SELECT ten_thuong_hieu FROM thuong_hieu WHERE ma_thuong_hieu = $1`, [maThuongHieu]);
  const brandName = brandRes.rows[0]?.ten_thuong_hieu || '';
  if (!brandName.toLowerCase().includes('bandai')) {
    return {
      ok: false,
      message: 'Cấp độ (SD, EG, HG, RG, MG, PG...) chỉ áp dụng cho sản phẩm Gundam thuộc thương hiệu Bandai Spirits.',
    };
  }

  const catRes = await db.query(
    `SELECT dm.duong_dan_slug, parent.duong_dan_slug AS parent_slug
     FROM danh_muc dm
     LEFT JOIN danh_muc parent ON parent.ma_danh_muc = dm.ma_danh_muc_cha
     WHERE dm.ma_danh_muc = $1`,
    [maDanhMuc]
  );
  const cat = catRes.rows[0];
  const isGunplaCategory =
    cat &&
    (cat.duong_dan_slug === 'gunpla' ||
      cat.parent_slug === 'gunpla' ||
      (cat.duong_dan_slug === 'gunpla-mecha' &&
        (`${tenSanPham} ${dongSanPham}`).toLowerCase().includes('gundam')));

  if (!isGunplaCategory) {
    return {
      ok: false,
      message: 'Cấp độ (SD, EG, HG, RG, MG, PG...) chỉ áp dụng cho sản phẩm dòng Gundam (Gunpla) của Bandai.',
    };
  }

  return { ok: true, normalizedGrade: grade };
}

router.post('/products', async (req, res, next) => {
  try {
    const b = req.body;
    const gradeCheck = await validateBandaiGundamGrade({
      maThuongHieu: b.ma_thuong_hieu,
      maDanhMuc: b.ma_danh_muc,
      tenSanPham: b.ten_san_pham,
      dongSanPham: b.dong_san_pham,
      capDoGrade: b.cap_do_grade,
    });
    if (!gradeCheck.ok) return sendError(res, gradeCheck.message, 400);

    const id = uuidv4();
    const initStock = Number(b.so_luong_ton_kho || 0);
    const { rows } = await db.query(
      `INSERT INTO san_pham (
         ma_san_pham, ten_san_pham, duong_dan_slug, dong_san_pham, ma_thuong_hieu, ma_danh_muc,
         gia_niem_yet, gia_khuyen_mai, so_luong_ton_kho, so_luong_kha_dung, trang_thai_hang,
         la_pre_order, tien_coc_pre_order, ty_le_coc_pre_order, so_slot_pre_order, tien_do_pre_order,
         ngay_phat_hanh_du_kien, cap_do_grade, ti_le_scale, do_kho, chieu_cao_cm, chat_lieu_nhua,
         phu_kien_kem_theo, mo_ta_chi_tiet
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23
       ) RETURNING *`,
      [
        id,
        b.ten_san_pham,
        b.duong_dan_slug,
        b.dong_san_pham || null,
        b.ma_thuong_hieu,
        b.ma_danh_muc,
        Number(b.gia_niem_yet),
        Number(b.gia_khuyen_mai ?? b.gia_niem_yet),
        initStock,
        b.la_pre_order ? 'PRE_ORDER' : b.trang_thai_hang || 'CO_SAN',
        Boolean(b.la_pre_order),
        Number(b.tien_coc_pre_order || 0),
        Number(b.ty_le_coc_pre_order || 0),
        Number(b.so_slot_pre_order || 0),
        b.la_pre_order ? b.tien_do_pre_order || 'DAT_NSX' : null,
        b.ngay_phat_hanh_du_kien || null,
        gradeCheck.normalizedGrade,
        b.ti_le_scale || null,
        b.do_kho || 'TRUNG_BINH',
        b.chieu_cao_cm || null,
        b.chat_lieu_nhua || 'PS, ABS, PE',
        b.phu_kien_kem_theo || null,
        b.mo_ta_chi_tiet || null,
      ]
    );
    return sendSuccess(res, rows[0], 'Tạo sản phẩm mới thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

router.put('/products/:id', async (req, res, next) => {
  try {
    const b = req.body;
    const existingRes = await db.query(
      `SELECT ma_thuong_hieu, ma_danh_muc, ten_san_pham, dong_san_pham, cap_do_grade
       FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (existingRes.rows.length === 0) return sendError(res, 'Không tìm thấy sản phẩm.', 404);
    const cur = existingRes.rows[0];

    const targetBrand = b.ma_thuong_hieu || cur.ma_thuong_hieu;
    const targetCat = b.ma_danh_muc || cur.ma_danh_muc;
    const hasGradeField = Object.prototype.hasOwnProperty.call(b, 'cap_do_grade');
    const targetGrade = hasGradeField ? b.cap_do_grade : cur.cap_do_grade;

    const gradeCheck = await validateBandaiGundamGrade({
      maThuongHieu: targetBrand,
      maDanhMuc: targetCat,
      tenSanPham: b.ten_san_pham || cur.ten_san_pham,
      dongSanPham: b.dong_san_pham ?? cur.dong_san_pham,
      capDoGrade: targetGrade,
    });
    if (!gradeCheck.ok) return sendError(res, gradeCheck.message, 400);

    const { rows } = await db.query(
      `UPDATE san_pham
       SET ten_san_pham = COALESCE($1, ten_san_pham),
           ma_thuong_hieu = COALESCE($2, ma_thuong_hieu),
           ma_danh_muc = COALESCE($3, ma_danh_muc),
           gia_niem_yet = COALESCE($4, gia_niem_yet),
           gia_khuyen_mai = COALESCE($5, gia_khuyen_mai),
           trang_thai_hang = COALESCE($6, trang_thai_hang),
           la_pre_order = COALESCE($7, la_pre_order),
           tien_coc_pre_order = COALESCE($8, tien_coc_pre_order),
           ty_le_coc_pre_order = COALESCE($9, ty_le_coc_pre_order),
           so_slot_pre_order = COALESCE($10, so_slot_pre_order),
           ngay_phat_hanh_du_kien = COALESCE($11, ngay_phat_hanh_du_kien),
           cap_do_grade = $12,
           do_kho = COALESCE($13, do_kho),
           mo_ta_chi_tiet = COALESCE($14, mo_ta_chi_tiet)
       WHERE ma_san_pham = $15 AND da_xoa = false
       RETURNING *`,
      [
        b.ten_san_pham || null,
        b.ma_thuong_hieu || null,
        b.ma_danh_muc || null,
        b.gia_niem_yet ?? null,
        b.gia_khuyen_mai ?? null,
        b.trang_thai_hang || null,
        b.la_pre_order ?? null,
        b.tien_coc_pre_order ?? null,
        b.ty_le_coc_pre_order ?? null,
        b.so_slot_pre_order ?? null,
        b.ngay_phat_hanh_du_kien ?? null,
        gradeCheck.normalizedGrade,
        b.do_kho || null,
        b.mo_ta_chi_tiet ?? null,
        req.params.id,
      ]
    );
    return sendSuccess(res, rows[0], 'Cập nhật sản phẩm thành công.');
  } catch (err) {
    return next(err);
  }
});

router.delete('/products/:id', async (req, res, next) => {
  try {
    await db.query(`UPDATE san_pham SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_san_pham = $1`, [req.params.id]);
    return sendSuccess(res, null, 'Đã xóa mềm sản phẩm.');
  } catch (err) {
    return next(err);
  }
});

// Quản lý thư viện 4 nhóm ảnh sản phẩm (ANH_HOP, ANH_MO_HINH [4-5 hình], ANH_RUNNER [nếu có], ANH_PHU_KIEN)
router.get('/products/:id/images', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM hinh_anh_san_pham
       WHERE ma_san_pham = $1
       ORDER BY la_anh_chinh DESC,
         CASE loai_hinh_anh
           WHEN 'ANH_HOP' THEN 1
           WHEN 'ANH_MO_HINH' THEN 2
           WHEN 'ANH_RUNNER' THEN 3
           WHEN 'ANH_PHU_KIEN' THEN 4
           ELSE 5
         END ASC,
         thu_tu ASC`,
      [req.params.id]
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/products/:id/images', async (req, res, next) => {
  try {
    const validTypes = ['ANH_HOP', 'ANH_MO_HINH', 'ANH_RUNNER', 'ANH_PHU_KIEN'];
    const rawList = Array.isArray(req.body.images) ? req.body.images : [req.body];
    if (rawList.length === 0) return sendError(res, 'Vui lòng cung cấp ít nhất 1 ảnh.', 400);

    const inserted = await db.withTransaction(async (client) => {
      const results = [];
      for (let idx = 0; idx < rawList.length; idx += 1) {
        const img = rawList[idx];
        if (!img.duong_dan_anh || !validTypes.includes(img.loai_hinh_anh)) {
          throw Object.assign(
            new Error('Ảnh phải có đường dẫn và thuộc 1 trong 4 nhóm: ANH_HOP, ANH_MO_HINH, ANH_RUNNER, ANH_PHU_KIEN.'),
            { statusCode: 400 }
          );
        }
        const isMain = Boolean(img.la_anh_chinh);
        if (isMain) {
          await client.query(`UPDATE hinh_anh_san_pham SET la_anh_chinh = false WHERE ma_san_pham = $1`, [req.params.id]);
        }
        const { rows } = await client.query(
          `INSERT INTO hinh_anh_san_pham (ma_hinh_anh, ma_san_pham, duong_dan_anh, loai_hinh_anh, thu_tu, la_anh_chinh)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [uuidv4(), req.params.id, String(img.duong_dan_anh).trim(), img.loai_hinh_anh, Number(img.thu_tu ?? idx + 1), isMain]
        );
        results.push(rows[0]);
      }
      return results;
    });

    return sendSuccess(res, inserted, 'Đã thêm ảnh vào thư viện sản phẩm.', 201);
  } catch (err) {
    return next(err);
  }
});

// Hard Delete ảnh sản phẩm (theo đặc tả bảng hinh_anh_san_pham)
router.delete('/products/images/:imageId', async (req, res, next) => {
  try {
    await db.query(`DELETE FROM hinh_anh_san_pham WHERE ma_hinh_anh = $1`, [req.params.imageId]);
    return sendSuccess(res, null, 'Đã xóa vĩnh viễn hình ảnh sản phẩm.');
  } catch (err) {
    return next(err);
  }
});

// Cấu hình Flash Sale theo khung giờ real-time
router.patch('/products/:id/flash-sale', async (req, res, next) => {
  try {
    const { gia_flash_sale, flash_sale_bat_dau, flash_sale_ket_thuc, flash_sale_so_luong } = req.body;
    const { rows } = await db.query(
      `UPDATE san_pham
       SET gia_flash_sale = $1, flash_sale_bat_dau = $2, flash_sale_ket_thuc = $3, flash_sale_so_luong = $4
       WHERE ma_san_pham = $5 AND da_xoa = false
       RETURNING *`,
      [gia_flash_sale ?? null, flash_sale_bat_dau || null, flash_sale_ket_thuc || null, Number(flash_sale_so_luong || 0), req.params.id]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy sản phẩm.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật cấu hình Flash Sale thành công.');
  } catch (err) {
    return next(err);
  }
});

// Quy trình 2.5.4: Cập nhật tiến độ lô hàng Pre-order (DAT_NSX -> VAN_CHUYEN -> HANG_VE_KHO -> nhắc tất toán 7 ngày)
router.patch('/products/:id/preorder-progress', async (req, res, next) => {
  try {
    const { tien_do_pre_order } = req.body;
    if (!['DAT_NSX', 'VAN_CHUYEN', 'HANG_VE_KHO'].includes(tien_do_pre_order)) {
      return sendError(res, 'Tiến độ Pre-order phải là DAT_NSX, VAN_CHUYEN hoặc HANG_VE_KHO.', 400);
    }

    const deadline = new Date(Date.now() + RULES.PREORDER_SETTLEMENT_DAYS * 24 * 60 * 60 * 1000);
    const notifiedOrders = await db.withTransaction(async (client) => {
      await client.query(
        `UPDATE san_pham SET tien_do_pre_order = $1 WHERE ma_san_pham = $2`,
        [tien_do_pre_order, req.params.id]
      );

      if (tien_do_pre_order !== 'HANG_VE_KHO') return [];

      const { rows: preOrders } = await client.query(
        `SELECT DISTINCT dh.ma_don_hang, dh.ma_hien_thi, dh.tien_con_lai_phai_tra, nd.email, nd.ho_ten
         FROM don_hang dh
         JOIN chi_tiet_don_hang ctdh ON ctdh.ma_don_hang = dh.ma_don_hang
         JOIN nguoi_dung nd ON nd.ma_nguoi_dung = dh.ma_nguoi_dung
         WHERE ctdh.ma_san_pham = $1
           AND dh.loai_don_hang = $2
           AND dh.trang_thai_don_hang = $3`,
        [req.params.id, ORDER_TYPE.PRE_ORDER, ORDER_STATUS.DEPOSITED]
      );

      for (const po of preOrders) {
        const entry = {
          status: ORDER_STATUS.WAITING_SETTLEMENT,
          note: `Hàng Pre-order đã về kho — mở hạn tất toán 7 ngày (đến ${deadline.toLocaleDateString('vi-VN')})`,
          at: new Date().toISOString(),
        };
        await client.query(
          `UPDATE don_hang
           SET trang_thai_don_hang = $1,
               han_tat_toan_pre_order = $2,
               lich_su_trang_thai = lich_su_trang_thai || $3::jsonb,
               ngay_cap_nhat = NOW()
           WHERE ma_don_hang = $4`,
          [ORDER_STATUS.WAITING_SETTLEMENT, deadline, JSON.stringify([entry]), po.ma_don_hang]
        );
      }

      return preOrders;
    });

    // Gửi email nhắc tất toán 7 ngày cho từng khách hàng đặt cọc
    for (const po of notifiedOrders) {
      sendPreOrderReminderEmail({
        to: po.email,
        fullName: po.ho_ten,
        orderCode: po.ma_hien_thi,
        remainingAmount: po.tien_con_lai_phai_tra,
        deadline,
      }).catch((e) => console.error('[Pre-order Mail Error]', e.message));
    }

    return sendSuccess(
      res,
      { tien_do_pre_order, notifiedCount: notifiedOrders.length },
      'Cập nhật tiến độ Pre-order thành công.'
    );
  } catch (err) {
    return next(err);
  }
});

// CRUD Danh mục, Thương hiệu, Coupon (xóa mềm)
router.post('/categories', async (req, res, next) => {
  try {
    const { ten_danh_muc, duong_dan_slug, ma_danh_muc_cha } = req.body;
    const { rows } = await db.query(
      `INSERT INTO danh_muc (ma_danh_muc, ten_danh_muc, duong_dan_slug, ma_danh_muc_cha) VALUES ($1,$2,$3,$4) RETURNING *`,
      [uuidv4(), ten_danh_muc, duong_dan_slug, ma_danh_muc_cha || null]
    );
    return sendSuccess(res, rows[0], 'Tạo danh mục thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

router.delete('/categories/:id', async (req, res, next) => {
  try {
    await db.query(`UPDATE danh_muc SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_danh_muc = $1`, [req.params.id]);
    return sendSuccess(res, null, 'Đã xóa mềm danh mục.');
  } catch (err) {
    return next(err);
  }
});

router.post('/brands', async (req, res, next) => {
  try {
    const { ten_thuong_hieu, quoc_gia = 'Nhật Bản', logo_url } = req.body;
    const { rows } = await db.query(
      `INSERT INTO thuong_hieu (ma_thuong_hieu, ten_thuong_hieu, quoc_gia, logo_url) VALUES ($1,$2,$3,$4) RETURNING *`,
      [uuidv4(), ten_thuong_hieu, quoc_gia, logo_url || null]
    );
    return sendSuccess(res, rows[0], 'Tạo thương hiệu thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

router.delete('/brands/:id', async (req, res, next) => {
  try {
    await db.query(`UPDATE thuong_hieu SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_thuong_hieu = $1`, [req.params.id]);
    return sendSuccess(res, null, 'Đã xóa mềm thương hiệu.');
  } catch (err) {
    return next(err);
  }
});

router.post('/coupons', async (req, res, next) => {
  try {
    const { ma_code, loai_giam_gia, gia_tri_giam, don_hang_toi_thieu = 0, hang_ap_dung = 'TAT_CA', so_luong_con_lai = 100, ngay_het_han } = req.body;
    const { rows } = await db.query(
      `INSERT INTO ma_giam_gia (ma_voucher, ma_code, loai_giam_gia, gia_tri_giam, don_hang_toi_thieu, hang_ap_dung, so_luong_con_lai, ngay_het_han)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [uuidv4(), String(ma_code).toUpperCase().trim(), loai_giam_gia, Number(gia_tri_giam), Number(don_hang_toi_thieu), hang_ap_dung, Number(so_luong_con_lai), ngay_het_han]
    );
    return sendSuccess(res, rows[0], 'Tạo mã giảm giá thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

router.delete('/coupons/:id', async (req, res, next) => {
  try {
    await db.query(`UPDATE ma_giam_gia SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_voucher = $1`, [req.params.id]);
    return sendSuccess(res, null, 'Đã xóa mềm mã giảm giá.');
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 4. PHÊ DUYỆT ĐỔI TRẢ / HOÀN TIỀN MOMO (2.5.6) & KIỂM DUYỆT ĐÁNH GIÁ
// ============================================================================
router.patch('/returns/:id/approve', async (req, res, next) => {
  try {
    const { decision, ghi_chu_admin = '' } = req.body;
    if (!['DA_DUYET_DOI_HANG', 'DA_HOAN_TIEN', 'TU_CHOI'].includes(decision)) {
      return sendError(res, 'Quyết định không hợp lệ (DA_DUYET_DOI_HANG, DA_HOAN_TIEN, TU_CHOI).', 400);
    }

    const { rows } = await db.query(
      `SELECT yc.*, dh.ma_hien_thi, dh.ma_giao_dich_momo, dh.phuong_thuc_thanh_toan, dh.tong_thanh_toan
       FROM yeu_cau_doi_tra yc
       JOIN don_hang dh ON dh.ma_don_hang = yc.ma_don_hang
       WHERE yc.ma_yeu_cau = $1`,
      [req.params.id]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy phiếu đổi trả.', 404);
    const ret = rows[0];

    let momoRefundId = null;
    if (decision === 'DA_HOAN_TIEN' && ret.phuong_thuc_thanh_toan === 'MOMO' && ret.ma_giao_dich_momo) {
      const rfRes = await refundPayment({
        orderId: `${ret.ma_hien_thi}-RET-${Date.now()}`,
        requestId: `RET-${Date.now()}`,
        amount: Math.round(Number(ret.so_tien_hoan || ret.tong_thanh_toan)),
        transId: ret.ma_giao_dich_momo,
        description: `Hoàn tiền đổi trả đơn ${ret.ma_hien_thi}`,
      });
      momoRefundId = String(rfRes.transId || rfRes.requestId || '');
    }

    const { rows: updated } = await db.query(
      `UPDATE yeu_cau_doi_tra
       SET trang_thai_yeu_cau = $1,
           ma_hoan_tien_momo = COALESCE($2, ma_hoan_tien_momo),
           ghi_chu_admin = COALESCE($3, ghi_chu_admin),
           ngay_xu_ly = NOW()
       WHERE ma_yeu_cau = $4
       RETURNING *`,
      [decision, momoRefundId, ghi_chu_admin || null, req.params.id]
    );

    if (decision === 'DA_HOAN_TIEN') {
      await db.query(
        `UPDATE don_hang SET trang_thai_thanh_toan = $1, ngay_cap_nhat = NOW() WHERE ma_don_hang = $2`,
        [PAYMENT_STATUS.REFUNDED, ret.ma_don_hang]
      );
    }

    return sendSuccess(res, updated[0], 'Đã phê duyệt yêu cầu đổi trả / hoàn tiền.');
  } catch (err) {
    return next(err);
  }
});

router.get('/reviews', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT dg.*, nd.ho_ten, sp.ten_san_pham
       FROM danh_gia_san_pham dg
       JOIN nguoi_dung nd ON nd.ma_nguoi_dung = dg.ma_nguoi_dung
       JOIN chi_tiet_don_hang ctdh ON ctdh.ma_chi_tiet_don = dg.ma_chi_tiet_don
       JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
       ORDER BY dg.ngay_danh_gia DESC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

router.delete('/reviews/:id', async (req, res, next) => {
  try {
    await db.query(`DELETE FROM danh_gia_san_pham WHERE ma_danh_gia = $1`, [req.params.id]);
    return sendSuccess(res, null, 'Đã xóa đánh giá vi phạm / rác.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
