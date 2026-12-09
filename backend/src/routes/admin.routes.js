/**
 * @file admin.routes.js
 * @description Định nghĩa toàn bộ API quản trị hệ thống dành riêng cho Quản trị viên (`QUAN_TRI_VIEN`):
 * 1. Dashboard thống kê kinh doanh & Xuất báo cáo Excel / PDF
 * 2. Quản lý tài khoản nội bộ, phân quyền RBAC, khóa/mở tài khoản & điều chỉnh điểm/hạng thành viên
 * 3. Quản lý Sản phẩm, thư viện 4 nhóm ảnh, Flash Sale, tiến độ lô Pre-order, Danh mục, Thương hiệu và Mã giảm giá (Coupon)
 * 4. Phê duyệt yêu cầu đổi trả / hoàn tiền MoMo & Kiểm duyệt đánh giá sản phẩm
 */
const express = require('express');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth, requireRoles } = require('../middlewares/auth.middleware');
const {
  ROLES,
  ACCOUNT_STATUS,
  RULES,
  ORDER_STATUS,
  ORDER_TYPE,
  PAYMENT_STATUS,
  GUNPLA_GRADES,
} = require('../config/constants');
const { refundPayment } = require('../services/momo.service');
const { sendPreOrderReminderEmail } = require('../services/mail.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
// Toàn bộ endpoint trong file này chỉ cho phép người dùng có vai trò ADMIN truy cập
router.use(requireAuth, requireRoles(ROLES.ADMIN));

// Danh sách đường dẫn font TrueType hỗ trợ tiếng Việt có dấu trên Windows và Linux khi xuất PDF
const UNICODE_FONT_CANDIDATES = [
  'C:\\Windows\\Fonts\\arial.ttf',
  'C:\\Windows\\Fonts\\segoeui.ttf',
  'C:\\Windows\\Fonts\\tahoma.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
];

/**
 * Tìm đường dẫn font Unicode đầu tiên tồn tại trên máy chủ để nhúng vào file PDF (hiển thị đúng tiếng Việt có dấu).
 *
 * @returns {string|null} Đường dẫn file `.ttf` tìm thấy hoặc `null` nếu không có font nào khả dụng.
 */
function findUnicodeFontPath() {
  for (const fp of UNICODE_FONT_CANDIDATES) {
    if (fs.existsSync(fp)) return fp;
  }
  return null;
}

// ============================================================================
// 1. DASHBOARD & XUẤT BÁO CÁO EXCEL / PDF
// ============================================================================

/**
 * GET /api/admin/dashboard — Tổng hợp các chỉ số KPI kinh doanh và vận hành cho trang Quản trị.
 * - Yêu cầu quyền: ADMIN.
 * - Chạy song song 7 truy vấn SQL để lấy: tổng quan doanh thu/đơn hàng, thống kê theo trạng thái, cảnh báo tồn thấp,
 *   số phiếu đổi trả chờ duyệt, doanh thu 30 ngày gần nhất, doanh số theo 4 hạng thành viên và tỷ lệ hủy/đổi trả.
 */
router.get('/dashboard', async (req, res, next) => {
  try {
    // Thực thi đồng thời 7 truy vấn thống kê để tối ưu thời gian phản hồi
    const [revenueRes, statusRes, lowStockRes, pendingReturnsRes, dailyRes, tierRes, returnCountRes] = await Promise.all([
      db.query(
        `SELECT
           COUNT(*)::int AS tong_don_hang,
           COALESCE(SUM(tong_thanh_toan) FILTER (WHERE trang_thai_don_hang = $1 AND trang_thai_thanh_toan <> $3), 0)::numeric AS doanh_thu_hoan_thanh,
           COUNT(*) FILTER (WHERE loai_don_hang = 'PRE_ORDER')::int AS tong_don_preorder,
           COUNT(*) FILTER (WHERE trang_thai_don_hang = $1)::int AS tong_don_hoan_thanh,
           COUNT(*) FILTER (WHERE trang_thai_don_hang = $2)::int AS tong_don_da_huy
         FROM don_hang`,
        [ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED, PAYMENT_STATUS.REFUNDED]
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
      db.query(
        `SELECT ngay, so_don, doanh_thu FROM (
           SELECT TO_CHAR(DATE_TRUNC('day', ngay_tao), 'YYYY-MM-DD') AS ngay,
                  COUNT(*)::int AS so_don,
                  COALESCE(
                    SUM(tong_thanh_toan) FILTER (
                      WHERE trang_thai_don_hang NOT IN ($1, $2)
                        AND trang_thai_thanh_toan <> $3
                    ),
                    0
                  )::numeric AS doanh_thu
           FROM don_hang
           GROUP BY 1
           ORDER BY 1 DESC
           LIMIT 30
         ) recent
         ORDER BY ngay ASC`,
        [ORDER_STATUS.CANCELLED, ORDER_STATUS.PENDING_PAYMENT, PAYMENT_STATUS.REFUNDED]
      ),
      db.query(
        `SELECT nd.hang_thanh_vien,
                COUNT(DISTINCT dh.ma_don_hang) FILTER (
                  WHERE dh.trang_thai_don_hang NOT IN ($1, $2) AND dh.trang_thai_thanh_toan <> $3
                )::int AS so_don,
                COALESCE(
                  SUM(dh.tong_thanh_toan) FILTER (
                    WHERE dh.trang_thai_don_hang NOT IN ($1, $2) AND dh.trang_thai_thanh_toan <> $3
                  ),
                  0
                )::numeric AS doanh_so
         FROM nguoi_dung nd
         LEFT JOIN don_hang dh ON dh.ma_nguoi_dung = nd.ma_nguoi_dung
         WHERE nd.vai_tro = 'KHACH_HANG'
         GROUP BY nd.hang_thanh_vien`,
        [ORDER_STATUS.CANCELLED, ORDER_STATUS.PENDING_PAYMENT, PAYMENT_STATUS.REFUNDED]
      ),
      db.query(`SELECT COUNT(*)::int AS tong_doi_tra FROM yeu_cau_doi_tra`),
    ]);

    // Chuẩn hóa danh sách doanh số theo đủ 4 hạng thành viên (kể cả hạng chưa có đơn nào)
    const summary = revenueRes.rows[0];
    const totalOrders = Number(summary.tong_don_hang || 0);
    const totalReturns = Number(returnCountRes.rows[0]?.tong_doi_tra || 0);
    const tierOrder = ['NEWBIE', 'ME_NHUA', 'NGHIEN_NHUA', 'TRUM_NHUA'];
    const tierMap = new Map(tierRes.rows.map((r) => [r.hang_thanh_vien, r]));
    const doanh_so_theo_hang = tierOrder.map((code) => ({
      hang_thanh_vien: code,
      so_don: Number(tierMap.get(code)?.so_don || 0),
      doanh_so: Number(tierMap.get(code)?.doanh_so || 0),
    }));

    return sendSuccess(res, {
      tong_quan: summary,
      thong_ke_trang_thai: statusRes.rows,
      canh_bao_ton_thap: lowStockRes.rows,
      doi_tra_cho_duyet: pendingReturnsRes.rows[0].cho_duyet,
      doanh_thu_theo_ngay: dailyRes.rows.map((r) => ({
        ngay: r.ngay,
        so_don: r.so_don,
        doanh_thu: Number(r.doanh_thu || 0),
      })),
      doanh_so_theo_hang,
      ty_le_don_hang: {
        tong_don: totalOrders,
        hoan_thanh: Number(summary.tong_don_hoan_thanh || 0),
        da_huy: Number(summary.tong_don_da_huy || 0),
        doi_tra: totalReturns,
        ty_le_huy_pct: totalOrders > 0 ? Math.round((Number(summary.tong_don_da_huy || 0) / totalOrders) * 100) : 0,
        ty_le_doi_tra_pct: totalOrders > 0 ? Math.round((totalReturns / totalOrders) * 100) : 0,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/reports/export — Xuất báo cáo doanh thu & tối đa 500 đơn hàng gần nhất dưới dạng file Excel (`.xlsx`) hoặc PDF (`.pdf`).
 * - Yêu cầu quyền: ADMIN.
 * - Query `?format=pdf` xuất file PDF (tự động nhúng font Unicode tiếng Việt nếu có, ngược lại bỏ dấu để tránh lỗi font); mặc định xuất Excel.
 */
router.get('/reports/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'excel').toLowerCase();
    const { rows: orders } = await db.query(
      `SELECT ma_hien_thi, loai_don_hang, ten_nguoi_nhan_snapshot, tong_thanh_toan,
              phuong_thuc_thanh_toan, trang_thai_thanh_toan, trang_thai_don_hang, ngay_tao
       FROM don_hang ORDER BY ngay_tao DESC LIMIT 500`
    );

    // Chỉ tính doanh thu thực từ các đơn đã hoàn thành và không bị hoàn tiền
    const completedRevenue = orders
      .filter((o) => o.trang_thai_don_hang === ORDER_STATUS.COMPLETED && o.trang_thai_thanh_toan !== PAYMENT_STATUS.REFUNDED)
      .reduce((sum, o) => sum + Number(o.tong_thanh_toan || 0), 0);

    // Nhánh 1: Xuất báo cáo PDF stream trực tiếp về response
    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="nhua-store-report.pdf"');
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      doc.pipe(res);

      const fontPath = findUnicodeFontPath();
      if (fontPath) {
        doc.registerFont('VNFont', fontPath);
        doc.font('VNFont');
      }

      doc.fontSize(16).text(fontPath ? 'NHỰA STORE — BÁO CÁO DOANH THU & ĐƠN HÀNG' : 'NHUA STORE - BAO CAO DOANH THU & DON HANG', {
        align: 'center',
      });
      doc.moveDown(0.5);
      doc
        .fontSize(10)
        .text(
          fontPath
            ? `Ngày xuất: ${new Date().toLocaleString('vi-VN')} | Tổng số đơn: ${orders.length} | Doanh thu hoàn thành: ${completedRevenue.toLocaleString('vi-VN')} VNĐ`
            : `Ngay xuat: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} | Tong don: ${orders.length} | Doanh thu: ${completedRevenue.toLocaleString('en-US')} VND`
        );
      doc.moveDown();

      orders.forEach((o, idx) => {
        const amountStr = Number(o.tong_thanh_toan || 0).toLocaleString(fontPath ? 'vi-VN' : 'en-US');
        const recipient = fontPath
          ? o.ten_nguoi_nhan_snapshot || '—'
          : String(o.ten_nguoi_nhan_snapshot || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/đ/gi, 'd');
        doc
          .fontSize(9)
          .text(
            `${idx + 1}. ${o.ma_hien_thi} | ${recipient} | ${o.loai_don_hang} | ${amountStr} VND | ${o.phuong_thuc_thanh_toan} | ${o.trang_thai_don_hang}`
          );
      });
      doc.end();
      return;
    }

    // Nhánh 2: Xuất báo cáo bảng tính Excel (.xlsx) bằng ExcelJS
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Bao Cao Don Hang');
    ws.columns = [
      { header: 'Mã đơn', key: 'ma_hien_thi', width: 22 },
      { header: 'Loại đơn', key: 'loai_don_hang', width: 14 },
      { header: 'Người nhận', key: 'ten_nguoi_nhan_snapshot', width: 24 },
      { header: 'Tổng thanh toán (VNĐ)', key: 'tong_thanh_toan', width: 20 },
      { header: 'Thanh toán', key: 'phuong_thuc_thanh_toan', width: 14 },
      { header: 'Trạng thái TT', key: 'trang_thai_thanh_toan', width: 16 },
      { header: 'Trạng thái đơn', key: 'trang_thai_don_hang', width: 20 },
      { header: 'Ngày tạo', key: 'ngay_tao', width: 22 },
    ];
    orders.forEach((o) => ws.addRow({ ...o, tong_thanh_toan: Number(o.tong_thanh_toan) }));
    ws.addRow({});
    ws.addRow({
      ma_hien_thi: 'TỔNG DOANH THU HOÀN THÀNH',
      tong_thanh_toan: completedRevenue,
    });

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

/**
 * GET /api/admin/users — Lấy danh sách toàn bộ tài khoản người dùng (Khách hàng, Nhân viên, Admin).
 * - Yêu cầu quyền: ADMIN. Không trả về trường nhạy cảm như `mat_khau_hash` hay `refresh_token_hash`.
 */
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

/**
 * POST /api/admin/users — Tạo tài khoản nội bộ mới (`NHAN_VIEN` hoặc `QUAN_TRI_VIEN`).
 * - Yêu cầu quyền: ADMIN.
 * - Validate email, mật khẩu >= 6 ký tự, kiểm tra trùng email/SĐT và mã hóa mật khẩu bằng bcrypt (10 rounds).
 */
router.post('/users', async (req, res, next) => {
  try {
    const { email, mat_khau, ho_ten, so_dien_thoai, vai_tro = ROLES.STAFF } = req.body;
    if (!email || !mat_khau || !ho_ten || ![ROLES.STAFF, ROLES.ADMIN].includes(vai_tro)) {
      return sendError(res, 'Thông tin tài khoản nội bộ không hợp lệ.', 400);
    }
    if (String(mat_khau).length < 6) {
      return sendError(res, 'Mật khẩu phải có ít nhất 6 ký tự.', 400);
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return sendError(res, 'Định dạng email không hợp lệ.', 400);
    }
    const normalizedPhone = so_dien_thoai ? String(so_dien_thoai).trim() : null;
    // Kiểm tra trùng lặp email hoặc số điện thoại trong hệ thống
    const dup = await db.query(
      `SELECT ma_nguoi_dung FROM nguoi_dung WHERE LOWER(email) = LOWER($1) OR ($2::text IS NOT NULL AND so_dien_thoai = $2)`,
      [normalizedEmail, normalizedPhone]
    );
    if (dup.rows.length > 0) {
      return sendError(res, 'Email hoặc số điện thoại đã tồn tại.', 409);
    }

    const hash = await bcrypt.hash(String(mat_khau), 10);
    const { rows } = await db.query(
      `INSERT INTO nguoi_dung (ma_nguoi_dung, email, mat_khau_hash, ho_ten, so_dien_thoai, vai_tro, trang_thai_tai_khoan)
       VALUES ($1, $2, $3, $4, $5, $6, 'HOAT_DONG')
       RETURNING ma_nguoi_dung, email, ho_ten, vai_tro, trang_thai_tai_khoan`,
      [uuidv4(), normalizedEmail, hash, String(ho_ten).trim(), normalizedPhone, vai_tro]
    );
    return sendSuccess(res, rows[0], 'Tạo tài khoản nội bộ thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/users/:id/status — Cập nhật trạng thái tài khoản (`HOAT_DONG` / `TAM_KHOA`) và/hoặc vai trò RBAC.
 * - Yêu cầu quyền: ADMIN; chặn Quản trị viên tự khóa hoặc tự hạ quyền chính tài khoản đang đăng nhập.
 * - Khi chuyển sang `TAM_KHOA`: xóa `refresh_token_hash` để buộc đăng xuất ngay.
 * - Khi mở lại `HOAT_DONG`: reset bộ đếm khóa đăng nhập sai và khóa OTP sai.
 */
router.patch('/users/:id/status', async (req, res, next) => {
  try {
    const { trang_thai_tai_khoan, vai_tro } = req.body;
    const validStatuses = Object.values(ACCOUNT_STATUS);
    const validRoles = Object.values(ROLES);

    if (trang_thai_tai_khoan && !validStatuses.includes(trang_thai_tai_khoan)) {
      return sendError(res, 'Trạng thái tài khoản không hợp lệ.', 400);
    }
    if (vai_tro && !validRoles.includes(vai_tro)) {
      return sendError(res, 'Vai trò phân quyền không hợp lệ.', 400);
    }
    // Ngăn Quản trị viên tự khóa hoặc tự hạ quyền của chính mình
    if (
      req.params.id === req.user.ma_nguoi_dung &&
      (trang_thai_tai_khoan === ACCOUNT_STATUS.LOCKED || (vai_tro && vai_tro !== ROLES.ADMIN))
    ) {
      return sendError(res, 'Không thể tự khóa hoặc hạ quyền chính tài khoản Quản trị viên đang đăng nhập.', 400);
    }

    const { rows } = await db.query(
      `UPDATE nguoi_dung
       SET trang_thai_tai_khoan = COALESCE($1, trang_thai_tai_khoan),
           vai_tro = COALESCE($2, vai_tro),
           refresh_token_hash = CASE WHEN $1 = 'TAM_KHOA' THEN NULL ELSE refresh_token_hash END,
           khoa_den_thoi_gian = CASE WHEN $1 = 'HOAT_DONG' THEN NULL ELSE khoa_den_thoi_gian END,
           so_lan_dang_nhap_sai = CASE WHEN $1 = 'HOAT_DONG' THEN 0 ELSE so_lan_dang_nhap_sai END,
           otp_khoa_den = CASE WHEN $1 = 'HOAT_DONG' THEN NULL ELSE otp_khoa_den END,
           otp_so_lan_sai = CASE WHEN $1 = 'HOAT_DONG' THEN 0 ELSE otp_so_lan_sai END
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

/**
 * PATCH /api/admin/users/:id/loyalty — Điều chỉnh thủ công điểm tích lũy và/hoặc hạng thành viên cho khách hàng.
 * - Yêu cầu quyền: ADMIN.
 */
router.patch('/users/:id/loyalty', async (req, res, next) => {
  try {
    const { diem_tich_luy, hang_thanh_vien } = req.body;
    const validTiers = ['NEWBIE', 'ME_NHUA', 'NGHIEN_NHUA', 'TRUM_NHUA'];
    if (hang_thanh_vien && !validTiers.includes(hang_thanh_vien)) {
      return sendError(res, 'Hạng thành viên không hợp lệ.', 400);
    }
    if (diem_tich_luy !== undefined && (Number.isNaN(Number(diem_tich_luy)) || Number(diem_tich_luy) < 0)) {
      return sendError(res, 'Điểm tích lũy phải là số >= 0.', 400);
    }

    const { rows } = await db.query(
      `UPDATE nguoi_dung
       SET diem_tich_luy = COALESCE($1, diem_tich_luy),
           hang_thanh_vien = COALESCE($2, hang_thanh_vien)
       WHERE ma_nguoi_dung = $3
       RETURNING ma_nguoi_dung, email, ho_ten, hang_thanh_vien, diem_tich_luy, tong_chi_tieu`,
      [diem_tich_luy !== undefined ? Math.floor(Number(diem_tich_luy)) : null, hang_thanh_vien || null, req.params.id]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy tài khoản.', 404);
    return sendSuccess(res, rows[0], 'Đã cập nhật điểm thưởng và hạng thành viên.');
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 3. SẢN PHẨM, DANH MỤC, THƯƠNG HIỆU, PRE-ORDER & FLASH SALE (SOFT DELETE)
// ============================================================================

/**
 * Kiểm tra quy tắc nghiệp vụ cho trường `cap_do_grade` (SD, EG, HG, RG, MG, PG...).
 * Cấp độ Gunpla chỉ hợp lệ khi sản phẩm thuộc thương hiệu Bandai và nằm trong danh mục Gunpla / dòng Gundam.
 *
 * @param {object} params - Thông tin sản phẩm cần kiểm tra.
 * @param {string} params.maThuongHieu - Mã thương hiệu của sản phẩm.
 * @param {string} params.maDanhMuc - Mã danh mục của sản phẩm.
 * @param {string} [params.tenSanPham=''] - Tên sản phẩm.
 * @param {string} [params.dongSanPham=''] - Dòng sản phẩm.
 * @param {string|null} [params.capDoGrade] - Cấp độ Gunpla cần validate.
 * @returns {Promise<{ ok: boolean, normalizedGrade?: string|null, message?: string }>} Kết quả kiểm tra và grade đã chuẩn hóa.
 */
async function validateBandaiGundamGrade({ maThuongHieu, maDanhMuc, tenSanPham = '', dongSanPham = '', capDoGrade }) {
  if (!capDoGrade) return { ok: true, normalizedGrade: null };

  const grade = String(capDoGrade).trim();
  if (!GUNPLA_GRADES.includes(grade)) {
    return {
      ok: false,
      message: `Cấp độ không hợp lệ. Chỉ chấp nhận các dòng Gunpla Bandai: ${GUNPLA_GRADES.join(', ')}.`,
    };
  }

  // Kiểm tra thương hiệu phải là Bandai
  const brandRes = await db.query(`SELECT ten_thuong_hieu FROM thuong_hieu WHERE ma_thuong_hieu = $1`, [maThuongHieu]);
  const brandName = brandRes.rows[0]?.ten_thuong_hieu || '';
  if (!brandName.toLowerCase().includes('bandai')) {
    return {
      ok: false,
      message: 'Cấp độ (SD, EG, HG, RG, MG, PG...) chỉ áp dụng cho sản phẩm Gundam thuộc thương hiệu Bandai Spirits.',
    };
  }

  // Kiểm tra danh mục (hoặc danh mục cha) thuộc nhánh Gunpla / Gundam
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

/**
 * POST /api/admin/products — Tạo mới sản phẩm mô hình (hàng có sẵn hoặc Pre-order).
 * - Yêu cầu quyền: ADMIN.
 * - Validate giá khuyến mãi <= giá niêm yết, kiểm tra quy tắc cấp độ Gunpla Bandai (`validateBandaiGundamGrade`),
 *   và đồng bộ tồn kho ban đầu (`so_luong_ton_kho` = `so_luong_kha_dung`).
 */
router.post('/products', async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.ten_san_pham || !b.duong_dan_slug || !b.ma_thuong_hieu || !b.ma_danh_muc || b.gia_niem_yet === undefined) {
      return sendError(res, 'Vui lòng nhập đầy đủ tên sản phẩm, slug, thương hiệu, danh mục và giá niêm yết.', 400);
    }
    const listPrice = Number(b.gia_niem_yet);
    const salePrice = Number(b.gia_khuyen_mai ?? b.gia_niem_yet);
    if (Number.isNaN(listPrice) || listPrice < 0 || Number.isNaN(salePrice) || salePrice < 0 || salePrice > listPrice) {
      return sendError(res, 'Giá niêm yết và giá khuyến mãi không hợp lệ (giá khuyến mãi <= giá niêm yết).', 400);
    }

    const gradeCheck = await validateBandaiGundamGrade({
      maThuongHieu: b.ma_thuong_hieu,
      maDanhMuc: b.ma_danh_muc,
      tenSanPham: b.ten_san_pham,
      dongSanPham: b.dong_san_pham,
      capDoGrade: b.cap_do_grade,
    });
    if (!gradeCheck.ok) return sendError(res, gradeCheck.message, 400);

    const id = uuidv4();
    const initStock = Math.max(0, Math.floor(Number(b.so_luong_ton_kho || 0)));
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
        String(b.ten_san_pham).trim(),
        String(b.duong_dan_slug).trim(),
        b.dong_san_pham ? String(b.dong_san_pham).trim() : null,
        b.ma_thuong_hieu,
        b.ma_danh_muc,
        listPrice,
        salePrice,
        initStock,
        b.la_pre_order ? 'PRE_ORDER' : b.trang_thai_hang || (initStock > 0 ? 'CO_SAN' : 'HET_HANG'),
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

/**
 * PUT /api/admin/products/:id — Cập nhật thông tin chi tiết sản phẩm hiện có.
 * - Yêu cầu quyền: ADMIN.
 * - Kiểm tra lại ràng buộc giá khuyến mãi <= giá niêm yết và quy tắc cấp độ Gunpla Bandai trước khi ghi DB.
 * - Hỗ trợ xóa giá trị (gán `null`) cho các trường tùy chọn khi client truyền rõ trường đó trong body.
 */
router.put('/products/:id', async (req, res, next) => {
  try {
    const b = req.body;
    const existingRes = await db.query(
      `SELECT ma_thuong_hieu, ma_danh_muc, ten_san_pham, dong_san_pham, cap_do_grade, gia_niem_yet, gia_khuyen_mai
       FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (existingRes.rows.length === 0) return sendError(res, 'Không tìm thấy sản phẩm.', 404);
    const cur = existingRes.rows[0];

    // Kiểm tra lại tương quan giữa giá niêm yết và giá khuyến mãi sau khi hợp nhất dữ liệu mới
    const targetListPrice = b.gia_niem_yet !== undefined ? Number(b.gia_niem_yet) : Number(cur.gia_niem_yet);
    const targetSalePrice = b.gia_khuyen_mai !== undefined ? Number(b.gia_khuyen_mai) : Number(cur.gia_khuyen_mai);
    if (Number.isNaN(targetListPrice) || Number.isNaN(targetSalePrice) || targetSalePrice > targetListPrice) {
      return sendError(res, 'Giá khuyến mãi không được lớn hơn giá niêm yết.', 400);
    }

    // Kiểm tra lại tính hợp lệ của cap_do_grade nếu thương hiệu, danh mục hoặc grade thay đổi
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
           duong_dan_slug = COALESCE($2, duong_dan_slug),
           dong_san_pham = CASE WHEN $3::boolean THEN $4 ELSE dong_san_pham END,
           ma_thuong_hieu = COALESCE($5, ma_thuong_hieu),
           ma_danh_muc = COALESCE($6, ma_danh_muc),
           gia_niem_yet = COALESCE($7, gia_niem_yet),
           gia_khuyen_mai = COALESCE($8, gia_khuyen_mai),
           trang_thai_hang = COALESCE($9, trang_thai_hang),
           la_pre_order = COALESCE($10, la_pre_order),
           tien_coc_pre_order = COALESCE($11, tien_coc_pre_order),
           ty_le_coc_pre_order = COALESCE($12, ty_le_coc_pre_order),
           so_slot_pre_order = COALESCE($13, so_slot_pre_order),
           ngay_phat_hanh_du_kien = CASE WHEN $14::boolean THEN $15::date ELSE ngay_phat_hanh_du_kien END,
           cap_do_grade = $16,
           ti_le_scale = CASE WHEN $17::boolean THEN $18 ELSE ti_le_scale END,
           do_kho = COALESCE($19, do_kho),
           chieu_cao_cm = CASE WHEN $20::boolean THEN $21 ELSE chieu_cao_cm END,
           chat_lieu_nhua = CASE WHEN $22::boolean THEN $23 ELSE chat_lieu_nhua END,
           phu_kien_kem_theo = CASE WHEN $24::boolean THEN $25 ELSE phu_kien_kem_theo END,
           mo_ta_chi_tiet = CASE WHEN $26::boolean THEN $27 ELSE mo_ta_chi_tiet END
       WHERE ma_san_pham = $28 AND da_xoa = false
       RETURNING *`,
      [
        b.ten_san_pham ? String(b.ten_san_pham).trim() : null,
        b.duong_dan_slug ? String(b.duong_dan_slug).trim() : null,
        b.dong_san_pham !== undefined,
        b.dong_san_pham ? String(b.dong_san_pham).trim() : null,
        b.ma_thuong_hieu || null,
        b.ma_danh_muc || null,
        b.gia_niem_yet ?? null,
        b.gia_khuyen_mai ?? null,
        b.trang_thai_hang || null,
        b.la_pre_order ?? null,
        b.tien_coc_pre_order ?? null,
        b.ty_le_coc_pre_order ?? null,
        b.so_slot_pre_order ?? null,
        b.ngay_phat_hanh_du_kien !== undefined,
        b.ngay_phat_hanh_du_kien || null,
        gradeCheck.normalizedGrade,
        b.ti_le_scale !== undefined,
        b.ti_le_scale || null,
        b.do_kho || null,
        b.chieu_cao_cm !== undefined,
        b.chieu_cao_cm || null,
        b.chat_lieu_nhua !== undefined,
        b.chat_lieu_nhua || null,
        b.phu_kien_kem_theo !== undefined,
        b.phu_kien_kem_theo || null,
        b.mo_ta_chi_tiet !== undefined,
        b.mo_ta_chi_tiet || null,
        req.params.id,
      ]
    );
    return sendSuccess(res, rows[0], 'Cập nhật sản phẩm thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/products/:id — Xóa mềm sản phẩm (`da_xoa = true`) để giữ toàn vẹn lịch sử đơn hàng & kho.
 * - Yêu cầu quyền: ADMIN.
 */
router.delete('/products/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(
      `UPDATE san_pham SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_san_pham = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (rowCount === 0) return sendError(res, 'Không tìm thấy sản phẩm để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa mềm sản phẩm.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/products/:id/images — Lấy danh sách hình ảnh của sản phẩm sắp xếp theo ảnh chính và thứ tự 4 nhóm chuẩn
 * (`ANH_HOP` -> `ANH_MO_HINH` -> `ANH_RUNNER` -> `ANH_PHU_KIEN`).
 * - Yêu cầu quyền: ADMIN.
 */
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

/**
 * POST /api/admin/products/:id/images — Thêm một hoặc nhiều ảnh vào thư viện 4 nhóm ảnh của sản phẩm.
 * - Yêu cầu quyền: ADMIN.
 * - Thực thi trong transaction: nếu ảnh mới được đánh dấu `la_anh_chinh = true`, tự động bỏ cờ ảnh chính ở các ảnh cũ.
 */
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

/**
 * DELETE /api/admin/products/images/:imageId — Xóa cứng (Hard Delete) một ảnh khỏi bảng `hinh_anh_san_pham`.
 * - Yêu cầu quyền: ADMIN.
 */
router.delete('/products/images/:imageId', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(`DELETE FROM hinh_anh_san_pham WHERE ma_hinh_anh = $1`, [req.params.imageId]);
    if (rowCount === 0) return sendError(res, 'Không tìm thấy ảnh sản phẩm.', 404);
    return sendSuccess(res, null, 'Đã xóa vĩnh viễn hình ảnh sản phẩm.');
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/products/:id/flash-sale — Thiết lập hoặc gỡ cấu hình Flash Sale theo khung giờ cho sản phẩm.
 * - Yêu cầu quyền: ADMIN.
 * - Nếu truyền `gia_flash_sale`: kiểm tra giá > 0 và nhỏ hơn giá khuyến mãi hiện tại, khung giờ hợp lệ và số suất >= 0.
 * - Nếu truyền `gia_flash_sale` rỗng/`null`: tắt Flash Sale cho sản phẩm.
 */
router.patch('/products/:id/flash-sale', async (req, res, next) => {
  try {
    const { gia_flash_sale, flash_sale_bat_dau, flash_sale_ket_thuc, flash_sale_so_luong } = req.body;
    const spRes = await db.query(
      `SELECT gia_khuyen_mai FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (spRes.rows.length === 0) return sendError(res, 'Không tìm thấy sản phẩm.', 404);

    if (gia_flash_sale !== null && gia_flash_sale !== undefined && gia_flash_sale !== '') {
      const fsPrice = Number(gia_flash_sale);
      const fsQty = Number(flash_sale_so_luong || 0);
      if (Number.isNaN(fsPrice) || fsPrice <= 0 || fsPrice >= Number(spRes.rows[0].gia_khuyen_mai)) {
        return sendError(res, 'Giá Flash Sale phải > 0 và nhỏ hơn giá khuyến mãi hiện tại.', 400);
      }
      if (!flash_sale_bat_dau || !flash_sale_ket_thuc || new Date(flash_sale_bat_dau) >= new Date(flash_sale_ket_thuc)) {
        return sendError(res, 'Thời gian bắt đầu Flash Sale phải nhỏ hơn thời gian kết thúc.', 400);
      }
      if (Number.isNaN(fsQty) || fsQty < 0) {
        return sendError(res, 'Số suất Flash Sale phải >= 0.', 400);
      }
    }

    const { rows } = await db.query(
      `UPDATE san_pham
       SET gia_flash_sale = $1, flash_sale_bat_dau = $2, flash_sale_ket_thuc = $3, flash_sale_so_luong = $4
       WHERE ma_san_pham = $5 AND da_xoa = false
       RETURNING *`,
      [
        gia_flash_sale !== null && gia_flash_sale !== undefined && gia_flash_sale !== '' ? Number(gia_flash_sale) : null,
        flash_sale_bat_dau || null,
        flash_sale_ket_thuc || null,
        Math.max(0, Math.floor(Number(flash_sale_so_luong || 0))),
        req.params.id,
      ]
    );
    return sendSuccess(res, rows[0], 'Cập nhật cấu hình Flash Sale thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/products/:id/preorder-progress — Quy trình 2.5.4: Cập nhật tiến độ lô hàng Pre-order
 * (`DAT_NSX` -> `VAN_CHUYEN` -> `HANG_VE_KHO`).
 * - Yêu cầu quyền: ADMIN.
 * - Khi tiến độ đạt `HANG_VE_KHO`: tự động tìm các đơn `DA_DAT_COC` mà TẤT CẢ sản phẩm Pre-order trong đơn đều đã về kho,
 *   chuyển trạng thái sang `CHO_TAT_TOAN` với hạn 7 ngày và gửi email nhắc khách hàng tất toán bất đồng bộ.
 */
router.patch('/products/:id/preorder-progress', async (req, res, next) => {
  try {
    const { tien_do_pre_order } = req.body;
    if (!['DAT_NSX', 'VAN_CHUYEN', 'HANG_VE_KHO'].includes(tien_do_pre_order)) {
      return sendError(res, 'Tiến độ Pre-order phải là DAT_NSX, VAN_CHUYEN hoặc HANG_VE_KHO.', 400);
    }

    const deadline = new Date(Date.now() + RULES.PREORDER_SETTLEMENT_DAYS * 24 * 60 * 60 * 1000);
    const txResult = await db.withTransaction(async (client) => {
      // Khóa dòng sản phẩm Pre-order trước khi cập nhật tiến độ
      const spRes = await client.query(
        `SELECT ma_san_pham, la_pre_order FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false FOR UPDATE`,
        [req.params.id]
      );
      if (spRes.rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy sản phẩm.' };
      if (!spRes.rows[0].la_pre_order) {
        return { ok: false, status: 400, message: 'Sản phẩm này không phải sản phẩm Pre-order.' };
      }

      await client.query(
        `UPDATE san_pham SET tien_do_pre_order = $1 WHERE ma_san_pham = $2`,
        [tien_do_pre_order, req.params.id]
      );

      if (tien_do_pre_order !== 'HANG_VE_KHO') return { ok: true, notifiedOrders: [] };

      // Chỉ chuyển đơn DA_DAT_COC -> CHO_TAT_TOAN khi TẤT CẢ sản phẩm Pre-order trong đơn đó đã đạt HANG_VE_KHO
      const { rows: preOrders } = await client.query(
        `SELECT DISTINCT dh.ma_don_hang, dh.ma_hien_thi, dh.tien_con_lai_phai_tra, nd.email, nd.ho_ten
         FROM don_hang dh
         JOIN chi_tiet_don_hang ctdh ON ctdh.ma_don_hang = dh.ma_don_hang
         JOIN nguoi_dung nd ON nd.ma_nguoi_dung = dh.ma_nguoi_dung
         WHERE ctdh.ma_san_pham = $1
           AND dh.loai_don_hang = $2
           AND dh.trang_thai_don_hang = $3
           AND NOT EXISTS (
             SELECT 1
             FROM chi_tiet_don_hang c2
             JOIN san_pham sp2 ON sp2.ma_san_pham = c2.ma_san_pham
             WHERE c2.ma_don_hang = dh.ma_don_hang
               AND sp2.la_pre_order = true
               AND COALESCE(sp2.tien_do_pre_order, '') <> 'HANG_VE_KHO'
           )`,
        [req.params.id, ORDER_TYPE.PRE_ORDER, ORDER_STATUS.DEPOSITED]
      );

      // Mở hạn tất toán 7 ngày và ghi lịch sử trạng thái cho từng đơn đủ điều kiện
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

      return { ok: true, notifiedOrders: preOrders };
    });

    if (!txResult.ok) return sendError(res, txResult.message, txResult.status);

    // Gửi email nhắc tất toán bất đồng bộ (không làm chậm response nếu SMTP chậm hoặc lỗi)
    for (const po of txResult.notifiedOrders) {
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
      { tien_do_pre_order, notifiedCount: txResult.notifiedOrders.length },
      'Cập nhật tiến độ Pre-order thành công.'
    );
  } catch (err) {
    return next(err);
  }
});

// CRUD Danh mục, Thương hiệu, Coupon (thêm, sửa, xóa mềm)

/**
 * POST /api/admin/categories — Tạo danh mục sản phẩm mới (hỗ trợ phân cấp cha/con qua `ma_danh_muc_cha`).
 * - Yêu cầu quyền: ADMIN.
 */
router.post('/categories', async (req, res, next) => {
  try {
    const { ten_danh_muc, duong_dan_slug, ma_danh_muc_cha } = req.body;
    if (!ten_danh_muc || !duong_dan_slug) {
      return sendError(res, 'Vui lòng nhập tên danh mục và đường dẫn slug.', 400);
    }
    const { rows } = await db.query(
      `INSERT INTO danh_muc (ma_danh_muc, ten_danh_muc, duong_dan_slug, ma_danh_muc_cha) VALUES ($1,$2,$3,$4) RETURNING *`,
      [uuidv4(), String(ten_danh_muc).trim(), String(duong_dan_slug).trim(), ma_danh_muc_cha || null]
    );
    return sendSuccess(res, rows[0], 'Tạo danh mục thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/admin/categories/:id — Cập nhật danh mục sản phẩm (chặn chọn chính nó làm danh mục cha).
 * - Yêu cầu quyền: ADMIN.
 */
router.put('/categories/:id', async (req, res, next) => {
  try {
    const { ten_danh_muc, duong_dan_slug, ma_danh_muc_cha } = req.body;
    if (ma_danh_muc_cha && ma_danh_muc_cha === req.params.id) {
      return sendError(res, 'Danh mục cha không thể là chính nó.', 400);
    }
    const { rows } = await db.query(
      `UPDATE danh_muc
       SET ten_danh_muc = COALESCE($1, ten_danh_muc),
           duong_dan_slug = COALESCE($2, duong_dan_slug),
           ma_danh_muc_cha = CASE WHEN $3::boolean THEN $4 ELSE ma_danh_muc_cha END
       WHERE ma_danh_muc = $5 AND da_xoa = false
       RETURNING *`,
      [
        ten_danh_muc ? String(ten_danh_muc).trim() : null,
        duong_dan_slug ? String(duong_dan_slug).trim() : null,
        ma_danh_muc_cha !== undefined,
        ma_danh_muc_cha || null,
        req.params.id,
      ]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy danh mục.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật danh mục thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/categories/:id — Xóa mềm danh mục sản phẩm (`da_xoa = true`).
 * - Yêu cầu quyền: ADMIN.
 */
router.delete('/categories/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(
      `UPDATE danh_muc SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_danh_muc = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (rowCount === 0) return sendError(res, 'Không tìm thấy danh mục để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa mềm danh mục.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/brands — Tạo thương hiệu / nhà sản xuất mới (mặc định quốc gia `Nhật Bản`).
 * - Yêu cầu quyền: ADMIN.
 */
router.post('/brands', async (req, res, next) => {
  try {
    const { ten_thuong_hieu, quoc_gia = 'Nhật Bản', logo_url } = req.body;
    if (!ten_thuong_hieu) return sendError(res, 'Vui lòng nhập tên thương hiệu.', 400);
    const { rows } = await db.query(
      `INSERT INTO thuong_hieu (ma_thuong_hieu, ten_thuong_hieu, quoc_gia, logo_url) VALUES ($1,$2,$3,$4) RETURNING *`,
      [uuidv4(), String(ten_thuong_hieu).trim(), String(quoc_gia || 'Nhật Bản').trim(), logo_url || null]
    );
    return sendSuccess(res, rows[0], 'Tạo thương hiệu thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/admin/brands/:id — Cập nhật thông tin thương hiệu (tên, quốc gia, logo).
 * - Yêu cầu quyền: ADMIN.
 */
router.put('/brands/:id', async (req, res, next) => {
  try {
    const { ten_thuong_hieu, quoc_gia, logo_url } = req.body;
    const { rows } = await db.query(
      `UPDATE thuong_hieu
       SET ten_thuong_hieu = COALESCE($1, ten_thuong_hieu),
           quoc_gia = COALESCE($2, quoc_gia),
           logo_url = CASE WHEN $3::boolean THEN $4 ELSE logo_url END
       WHERE ma_thuong_hieu = $5 AND da_xoa = false
       RETURNING *`,
      [
        ten_thuong_hieu ? String(ten_thuong_hieu).trim() : null,
        quoc_gia ? String(quoc_gia).trim() : null,
        logo_url !== undefined,
        logo_url || null,
        req.params.id,
      ]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy thương hiệu.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật thương hiệu thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/brands/:id — Xóa mềm thương hiệu (`da_xoa = true`).
 * - Yêu cầu quyền: ADMIN.
 */
router.delete('/brands/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(
      `UPDATE thuong_hieu SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_thuong_hieu = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (rowCount === 0) return sendError(res, 'Không tìm thấy thương hiệu để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa mềm thương hiệu.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/coupons — Lấy toàn bộ danh sách mã giảm giá (chưa xóa mềm), sắp xếp theo ngày hết hạn mới nhất.
 * - Yêu cầu quyền: ADMIN.
 */
router.get('/coupons', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM ma_giam_gia WHERE da_xoa = false ORDER BY ngay_het_han DESC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/coupons — Tạo mã giảm giá mới (`PHAN_TRAM`, `SO_TIEN_CO_DINH` hoặc `FREESHIP`).
 * - Yêu cầu quyền: ADMIN; tự động chuyển `ma_code` về chữ in hoa và validate giá trị giảm (% trong khoảng 1–100).
 */
router.post('/coupons', async (req, res, next) => {
  try {
    const {
      ma_code,
      loai_giam_gia,
      gia_tri_giam,
      don_hang_toi_thieu = 0,
      hang_ap_dung = 'TAT_CA',
      so_luong_con_lai = 100,
      ngay_het_han,
    } = req.body;
    const validTypes = ['PHAN_TRAM', 'SO_TIEN_CO_DINH', 'FREESHIP'];
    const validTiers = ['TAT_CA', 'NEWBIE', 'ME_NHUA', 'NGHIEN_NHUA', 'TRUM_NHUA'];
    if (!ma_code || !validTypes.includes(loai_giam_gia) || !ngay_het_han) {
      return sendError(res, 'Vui lòng nhập đầy đủ mã voucher, loại giảm giá hợp lệ và ngày hết hạn.', 400);
    }
    if (!validTiers.includes(hang_ap_dung)) {
      return sendError(res, 'Hạng áp dụng không hợp lệ.', 400);
    }
    const val = Number(gia_tri_giam);
    if (Number.isNaN(val) || val <= 0 || (loai_giam_gia === 'PHAN_TRAM' && val > 100)) {
      return sendError(res, 'Giá trị giảm không hợp lệ (giảm % phải từ 1 đến 100).', 400);
    }

    const { rows } = await db.query(
      `INSERT INTO ma_giam_gia (ma_voucher, ma_code, loai_giam_gia, gia_tri_giam, don_hang_toi_thieu, hang_ap_dung, so_luong_con_lai, ngay_het_han)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        uuidv4(),
        String(ma_code).toUpperCase().trim(),
        loai_giam_gia,
        val,
        Math.max(0, Number(don_hang_toi_thieu || 0)),
        hang_ap_dung,
        Math.max(0, Math.floor(Number(so_luong_con_lai || 0))),
        ngay_het_han,
      ]
    );
    return sendSuccess(res, rows[0], 'Tạo mã giảm giá thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/admin/coupons/:id — Cập nhật cấu hình mã giảm giá hiện có (hỗ trợ cập nhật từng trường).
 * - Yêu cầu quyền: ADMIN.
 */
router.put('/coupons/:id', async (req, res, next) => {
  try {
    const {
      ma_code,
      loai_giam_gia,
      gia_tri_giam,
      don_hang_toi_thieu,
      hang_ap_dung,
      so_luong_con_lai,
      ngay_het_han,
    } = req.body;
    const { rows } = await db.query(
      `UPDATE ma_giam_gia
       SET ma_code = COALESCE($1, ma_code),
           loai_giam_gia = COALESCE($2, loai_giam_gia),
           gia_tri_giam = COALESCE($3, gia_tri_giam),
           don_hang_toi_thieu = COALESCE($4, don_hang_toi_thieu),
           hang_ap_dung = COALESCE($5, hang_ap_dung),
           so_luong_con_lai = COALESCE($6, so_luong_con_lai),
           ngay_het_han = COALESCE($7, ngay_het_han)
       WHERE ma_voucher = $8 AND da_xoa = false
       RETURNING *`,
      [
        ma_code ? String(ma_code).toUpperCase().trim() : null,
        loai_giam_gia || null,
        gia_tri_giam ?? null,
        don_hang_toi_thieu ?? null,
        hang_ap_dung || null,
        so_luong_con_lai ?? null,
        ngay_het_han || null,
        req.params.id,
      ]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy mã giảm giá.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật mã giảm giá thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/coupons/:id — Xóa mềm mã giảm giá (`da_xoa = true`).
 * - Yêu cầu quyền: ADMIN.
 */
router.delete('/coupons/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(
      `UPDATE ma_giam_gia SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_voucher = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (rowCount === 0) return sendError(res, 'Không tìm thấy mã giảm giá để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa mềm mã giảm giá.');
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 4. PHÊ DUYỆT ĐỔI TRẢ / HOÀN TIỀN MOMO (2.5.6) & KIỂM DUYỆT ĐÁNH GIÁ
// ============================================================================

/**
 * PATCH /api/admin/returns/:id/approve — Quy trình 2.5.6: Quản trị viên phê duyệt kết quả cuối cùng cho yêu cầu đổi trả.
 * - Yêu cầu quyền: ADMIN.
 * - Các quyết định (`body.decision`): `DA_DUYET_DOI_HANG`, `DA_HOAN_TIEN`, `TU_CHOI`.
 * - Trong transaction: khóa dòng phiếu đổi trả và đơn hàng liên quan (`FOR UPDATE OF yc, dh`),
 *   bắt buộc nhân viên kho đã kiểm định đạt `NGUYEN_VEN` (trừ trường hợp từ chối),
 *   nếu duyệt `DA_HOAN_TIEN` cho đơn thanh toán MoMo thì gọi MoMo Refund API và đánh dấu đơn `DA_HOAN_TIEN`.
 */
router.patch('/returns/:id/approve', async (req, res, next) => {
  try {
    const { decision, ghi_chu_admin = '' } = req.body;
    if (!['DA_DUYET_DOI_HANG', 'DA_HOAN_TIEN', 'TU_CHOI'].includes(decision)) {
      return sendError(res, 'Quyết định không hợp lệ (DA_DUYET_DOI_HANG, DA_HOAN_TIEN, TU_CHOI).', 400);
    }

    const txResult = await db.withTransaction(async (client) => {
      // Khóa đồng thời phiếu đổi trả và đơn hàng để ngăn phê duyệt/hoàn tiền trùng lặp
      const { rows } = await client.query(
        `SELECT yc.*, dh.ma_hien_thi, dh.ma_giao_dich_momo, dh.phuong_thuc_thanh_toan, dh.tong_thanh_toan
         FROM yeu_cau_doi_tra yc
         JOIN don_hang dh ON dh.ma_don_hang = yc.ma_don_hang
         WHERE yc.ma_yeu_cau = $1
         FOR UPDATE OF yc, dh`,
        [req.params.id]
      );
      if (rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy phiếu đổi trả.' };
      const ret = rows[0];

      if (ret.trang_thai_yeu_cau !== 'DANG_CHO_DUYET') {
        return {
          ok: false,
          status: 409,
          message: `Phiếu đổi trả đã được xử lý trước đó (${ret.trang_thai_yeu_cau}), không thể phê duyệt lại.`,
        };
      }

      // Quy tắc nghiệp vụ: chỉ duyệt đổi kit hoặc hoàn tiền khi kho đã xác nhận hàng hoàn nguyên vẹn
      if (decision !== 'TU_CHOI' && ret.ket_qua_kiem_dinh !== 'NGUYEN_VEN') {
        return {
          ok: false,
          status: 400,
          message: 'Chỉ được duyệt đổi kit mới hoặc hoàn tiền sau khi Nhân viên kho kiểm định đạt NGUYEN_VEN.',
        };
      }

      // Gọi MoMo Refund API cho đơn thanh toán trực tuyến qua MoMo; nếu MoMo từ chối sẽ dừng giao dịch (không đánh dấu đã hoàn)
      let momoRefundId = null;
      if (decision === 'DA_HOAN_TIEN' && ret.phuong_thuc_thanh_toan === 'MOMO' && ret.ma_giao_dich_momo) {
        const rfRes = await refundPayment({
          orderId: `${ret.ma_hien_thi}-RET-${Date.now()}`,
          requestId: `RET-${Date.now()}`,
          amount: Math.round(Number(ret.so_tien_hoan || ret.tong_thanh_toan)),
          transId: ret.ma_giao_dich_momo,
          description: `Hoàn tiền đổi trả đơn ${ret.ma_hien_thi}`,
        });
        if (Number(rfRes?.resultCode) !== 0) {
          return {
            ok: false,
            status: 502,
            message: `MoMo từ chối lệnh hoàn tiền (code ${rfRes?.resultCode}): ${rfRes?.message || 'Vui lòng kiểm tra lại cấu hình MoMo.'}`,
          };
        }
        momoRefundId = String(rfRes.transId || rfRes.requestId || '');
      }

      // Cập nhật quyết định phê duyệt và mã giao dịch hoàn tiền MoMo (nếu có) trên phiếu đổi trả
      const { rows: updated } = await client.query(
        `UPDATE yeu_cau_doi_tra
         SET trang_thai_yeu_cau = $1,
             ma_hoan_tien_momo = COALESCE($2, ma_hoan_tien_momo),
             ghi_chu_admin = COALESCE($3, ghi_chu_admin),
             ngay_xu_ly = NOW()
         WHERE ma_yeu_cau = $4
         RETURNING *`,
        [decision, momoRefundId, String(ghi_chu_admin || '').trim() || null, req.params.id]
      );

      // Đồng bộ trạng thái thanh toán của đơn hàng gốc sang DA_HOAN_TIEN để loại khỏi doanh thu thực
      if (decision === 'DA_HOAN_TIEN') {
        await client.query(
          `UPDATE don_hang SET trang_thai_thanh_toan = $1, ngay_cap_nhat = NOW() WHERE ma_don_hang = $2`,
          [PAYMENT_STATUS.REFUNDED, ret.ma_don_hang]
        );
      }

      return { ok: true, data: updated[0] };
    });

    if (!txResult.ok) return sendError(res, txResult.message, txResult.status);
    return sendSuccess(res, txResult.data, 'Đã phê duyệt yêu cầu đổi trả / hoàn tiền.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/reviews — Lấy danh sách toàn bộ đánh giá sản phẩm (kèm tên khách hàng và tên sản phẩm) để kiểm duyệt.
 * - Yêu cầu quyền: ADMIN.
 */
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

/**
 * PATCH /api/admin/reviews/:id/status — Cập nhật trạng thái kiểm duyệt đánh giá (`CHO_DUYET`, `DA_DUYET`, `BI_TU_CHOI`).
 * - Yêu cầu quyền: ADMIN.
 */
router.patch('/reviews/:id/status', async (req, res, next) => {
  try {
    const { trang_thai_duyet } = req.body;
    if (!['CHO_DUYET', 'DA_DUYET', 'BI_TU_CHOI'].includes(trang_thai_duyet)) {
      return sendError(res, 'Trạng thái duyệt không hợp lệ (CHO_DUYET, DA_DUYET, BI_TU_CHOI).', 400);
    }
    const { rows } = await db.query(
      `UPDATE danh_gia_san_pham SET trang_thai_duyet = $1 WHERE ma_danh_gia = $2 RETURNING *`,
      [trang_thai_duyet, req.params.id]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy đánh giá.', 404);
    return sendSuccess(res, rows[0], 'Đã cập nhật trạng thái kiểm duyệt đánh giá.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/reviews/:id — Xóa cứng đánh giá vi phạm / nội dung rác khỏi hệ thống.
 * - Yêu cầu quyền: ADMIN.
 */
router.delete('/reviews/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(`DELETE FROM danh_gia_san_pham WHERE ma_danh_gia = $1`, [req.params.id]);
    if (rowCount === 0) return sendError(res, 'Không tìm thấy đánh giá để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa đánh giá vi phạm / rác.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
