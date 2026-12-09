/**
 * @file staff.routes.js
 * @description Định nghĩa toàn bộ API vận hành dành cho Nhân viên (`NHAN_VIEN`) và Quản trị viên (`QUAN_TRI_VIEN`):
 * - Danh sách đơn hàng & xử lý đơn hàng 4 bước (Xác nhận -> Đóng gói -> Xuất kho/Tạo vận đơn -> Hoàn thành) theo tồn kho 2 lớp
 * - Quản lý kho: lập phiếu nhập hàng, kiểm kê định kỳ/điều chỉnh kho (Audit Log bất biến), cảnh báo tồn thấp, xem nhật ký kho
 * - Kiểm định bưu kiện đổi trả (nhập kho lỗi nếu nguyên vẹn, từ chối nếu đã bóc seal/làm hỏng)
 * - Biên tập nội dung bài viết (Tin mở bán, Hướng dẫn lắp ráp, Sự kiện/Workshop)
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth, requireRoles } = require('../middlewares/auth.middleware');
const { ROLES, RULES, ORDER_STATUS, PAYMENT_STATUS } = require('../config/constants');
const { createShippingOrder } = require('../services/shipping.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
// Yêu cầu đã đăng nhập và có quyền Nhân viên hoặc Quản trị viên cho toàn bộ route bên dưới
router.use(requireAuth, requireRoles(ROLES.STAFF, ROLES.ADMIN));

// Danh sách chuyên mục bài viết hợp lệ theo đặc tả hệ thống
const VALID_ARTICLE_CATEGORIES = ['TIN_MO_BAN', 'HUONG_DAN_RAP', 'SU_KIEN_WORKSHOP'];

/**
 * GET /api/staff/orders — Lấy tối đa 100 đơn hàng gần nhất cho màn hình vận hành, hỗ trợ lọc theo `?status=`.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 * - Ghép thông tin khách hàng và mảng `chi_tiet` (kèm `so_luong_ton_kho` và `so_luong_kha_dung` của từng sản phẩm).
 */
router.get('/orders', async (req, res, next) => {
  try {
    const { status } = req.query;
    const params = [];
    const where = status ? (params.push(status), 'WHERE dh.trang_thai_don_hang = $1') : '';
    const { rows: orders } = await db.query(
      `SELECT dh.*, nd.ho_ten AS ten_khach_hang, nd.email AS email_khach_hang
       FROM don_hang dh
       JOIN nguoi_dung nd ON nd.ma_nguoi_dung = dh.ma_nguoi_dung
       ${where}
       ORDER BY dh.ngay_tao DESC
       LIMIT 100`,
      params
    );

    if (orders.length === 0) return sendSuccess(res, []);

    // Truy vấn gom chi tiết tất cả đơn hàng kèm tồn thực tế và tồn khả dụng để nhân viên đối chiếu kho
    const ids = orders.map((o) => o.ma_don_hang);
    const { rows: details } = await db.query(
      `SELECT ctdh.*, sp.ten_san_pham, sp.so_luong_ton_kho, sp.so_luong_kha_dung
       FROM chi_tiet_don_hang ctdh
       JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
       WHERE ctdh.ma_don_hang = ANY($1::varchar[])`,
      [ids]
    );

    const byOrder = details.reduce((acc, d) => {
      if (!acc[d.ma_don_hang]) acc[d.ma_don_hang] = [];
      acc[d.ma_don_hang].push(d);
      return acc;
    }, {});

    return sendSuccess(
      res,
      orders.map((o) => ({ ...o, chi_tiet: byOrder[o.ma_don_hang] || [] })),
      'Lấy danh sách đơn hàng vận hành thành công.'
    );
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/staff/orders/:id/step — Quy trình 2.5.7: Xử lý đơn hàng 4 bước theo mô hình tồn kho 2 lớp.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 * - Các bước (`body.step`):
 *   + `CONFIRM` (B1): Kiểm tra đủ tồn kho thực tế, chuyển `CHO_XAC_NHAN` -> `DA_XAC_NHAN`.
 *   + `PACK` (B2): Kiểm tra vỏ hộp/runner & đóng gói, chuyển `DA_XAC_NHAN` -> `DANG_DONG_GOI`.
 *   + `SHIP` (B3): Khóa dòng sản phẩm, tạo vận đơn GHN/GHTK (hoặc nhập mã thủ công), trừ tồn kho thực tế và chuyển `DANG_GIAO`.
 *   + `COMPLETE` (B4): Xác nhận giao thành công, đánh dấu `DA_THANH_TOAN` và chuyển `HOAN_THANH`.
 */
router.patch('/orders/:id/step', async (req, res, next) => {
  try {
    const { step, ghi_chu = '', ma_van_don_thu_cong } = req.body;
    if (!['CONFIRM', 'PACK', 'SHIP', 'COMPLETE'].includes(step)) {
      return sendError(res, 'Bước xử lý không hợp lệ (CONFIRM, PACK, SHIP, COMPLETE).', 400);
    }

    const txResult = await db.withTransaction(async (client) => {
      // Khóa bản ghi đơn hàng để tránh xử lý trùng bước đồng thời
      const { rows } = await client.query(
        `SELECT * FROM don_hang WHERE ma_don_hang = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy đơn hàng.' };

      const order = rows[0];
      // Lấy danh sách chi tiết sắp xếp theo ma_san_pham để khóa sản phẩm theo thứ tự cố định (chống deadlock)
      const { rows: items } = await client.query(
        `SELECT ctdh.*, sp.ten_san_pham, sp.so_luong_ton_kho, sp.so_luong_kha_dung, sp.la_pre_order
         FROM chi_tiet_don_hang ctdh
         JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
         WHERE ctdh.ma_don_hang = $1
         ORDER BY ctdh.ma_san_pham`,
        [order.ma_don_hang]
      );

      let nextStatus = order.trang_thai_don_hang;
      let note = '';
      let trackingCode = null;

      // Bước 1: Xác nhận đơn hàng — kiểm tra tồn thực tế phải đủ cho toàn bộ sản phẩm trong đơn
      if (step === 'CONFIRM') {
        if (order.trang_thai_don_hang !== ORDER_STATUS.PENDING_CONFIRM) {
          return { ok: false, status: 400, message: 'Đơn hàng không ở trạng thái Chờ xác nhận.' };
        }
        for (const it of items) {
          if (Number(it.so_luong_ton_kho) < Number(it.so_luong)) {
            return {
              ok: false,
              status: 409,
              message: `Thiếu tồn kho thực tế cho "${it.ten_san_pham}" (tồn thực tế: ${it.so_luong_ton_kho}, cần: ${it.so_luong}). Giữ đơn chờ bổ sung hàng.`,
            };
          }
        }
        nextStatus = ORDER_STATUS.CONFIRMED;
        note = `B1: Nhân viên ${req.user.ho_ten} xác nhận đủ hàng`;
      } else if (step === 'PACK') {
        // Bước 2: Đóng gói & kiểm tra hộp/runner
        if (order.trang_thai_don_hang !== ORDER_STATUS.CONFIRMED) {
          return { ok: false, status: 400, message: 'Đơn hàng phải ở trạng thái ĐÃ_XÁC_NHẬN trước khi đóng gói.' };
        }
        nextStatus = ORDER_STATUS.PACKING;
        note = `B2: Kiểm tra vỏ hộp/runner, đóng gói & in nhãn vận chuyển (${req.user.ho_ten})`;
      } else if (step === 'SHIP') {
        // Bước 3: Xuất kho trừ tồn thực tế & bàn giao đơn vị vận chuyển
        if (order.trang_thai_don_hang !== ORDER_STATUS.PACKING) {
          return { ok: false, status: 400, message: 'Đơn hàng phải ở trạng thái ĐANG_ĐÓNG_GÓI.' };
        }

        // Khóa & kiểm tra tồn thực tế TRƯỚC khi gọi API tạo vận đơn (chống tạo vận đơn mồ côi)
        const lockedProducts = [];
        for (const it of items) {
          const spLock = await client.query(
            `SELECT ma_san_pham, ten_san_pham, so_luong_ton_kho, so_luong_kha_dung, la_pre_order
             FROM san_pham WHERE ma_san_pham = $1 FOR UPDATE`,
            [it.ma_san_pham]
          );
          const sp = spLock.rows[0];
          if (!sp || Number(sp.so_luong_ton_kho) < Number(it.so_luong)) {
            return { ok: false, status: 409, message: `Không đủ tồn thực tế để xuất kho "${it.ten_san_pham}".` };
          }
          lockedProducts.push({ sp, qty: Number(it.so_luong) });
        }

        // Lấy thông tin địa chỉ (nếu có mã quận/phường GHN) và tạo vận đơn
        let address = null;
        if (order.ma_dia_chi_giao) {
          const addrRes = await client.query(
            `SELECT ma_tinh_ghn, ma_quan_ghn, ma_phuong_ghn FROM dia_chi_giao_hang WHERE ma_dia_chi = $1`,
            [order.ma_dia_chi_giao]
          );
          address = addrRes.rows[0] || null;
        }

        // Ưu tiên mã vận đơn thủ công nếu nhân viên nhập; ngược lại gọi API GHN/GHTK tạo vận đơn tự động
        if (ma_van_don_thu_cong && String(ma_van_don_thu_cong).trim()) {
          trackingCode = String(ma_van_don_thu_cong).trim();
        } else {
          const shippingResult = await createShippingOrder({
            carrier: order.don_vi_van_chuyen || 'GHN',
            order,
            items,
            address,
          });
          trackingCode = shippingResult?.trackingCode || null;
        }

        // Trừ tồn thực tế & giữ bất biến so_luong_kha_dung <= so_luong_ton_kho (đặc biệt cho đơn Pre-order đã tất toán)
        for (const { sp, qty } of lockedProducts) {
          const nextPhysical = Number(sp.so_luong_ton_kho) - qty;
          const nextAvailable = Math.min(Number(sp.so_luong_kha_dung), nextPhysical);
          await client.query(
            `UPDATE san_pham
             SET so_luong_ton_kho = $1,
                 so_luong_kha_dung = $2,
                 trang_thai_hang = CASE WHEN la_pre_order = false AND $2 <= 0 THEN 'HET_HANG' ELSE trang_thai_hang END
             WHERE ma_san_pham = $3`,
            [nextPhysical, nextAvailable, sp.ma_san_pham]
          );
        }

        nextStatus = ORDER_STATUS.SHIPPING;
        note = `B3: Xuất kho trừ tồn thực tế & bàn giao ${order.don_vi_van_chuyen} (Mã vận đơn: ${trackingCode || 'N/A'})`;
      } else if (step === 'COMPLETE') {
        // Bước 4: Hoàn tất giao hàng & xác nhận đã thu đủ tiền
        if (order.trang_thai_don_hang !== ORDER_STATUS.SHIPPING) {
          return { ok: false, status: 400, message: 'Đơn hàng phải ở trạng thái ĐANG_GIAO.' };
        }
        nextStatus = ORDER_STATUS.COMPLETED;
        note = `B4: Giao hàng thành công & ghi nhận thanh toán (${req.user.ho_ten})`;
      }

      const historyEntry = {
        status: nextStatus,
        note: ghi_chu ? `${note} — ${ghi_chu}` : note,
        at: new Date().toISOString(),
      };

      // Cập nhật trạng thái đơn, mã vận đơn (nếu có), trạng thái thanh toán (khi COMPLETE) và nối thêm lịch sử JSONB
      const { rows: updated } = await client.query(
        `UPDATE don_hang
         SET trang_thai_don_hang = $1,
             ma_van_don_buu_cuc = COALESCE($2, ma_van_don_buu_cuc),
             trang_thai_thanh_toan = CASE WHEN $3 THEN $4 ELSE trang_thai_thanh_toan END,
             tien_con_lai_phai_tra = CASE WHEN $3 THEN 0 ELSE tien_con_lai_phai_tra END,
             ngay_hoan_thanh = CASE WHEN $3 THEN NOW() ELSE ngay_hoan_thanh END,
             lich_su_trang_thai = lich_su_trang_thai || $5::jsonb,
             ngay_cap_nhat = NOW()
         WHERE ma_don_hang = $6
         RETURNING *`,
        [
          nextStatus,
          trackingCode,
          step === 'COMPLETE',
          PAYMENT_STATUS.PAID,
          JSON.stringify([historyEntry]),
          order.ma_don_hang,
        ]
      );

      return { ok: true, order: updated[0] };
    });

    if (!txResult.ok) return sendError(res, txResult.message, txResult.status);
    return sendSuccess(res, txResult.order, 'Cập nhật bước xử lý đơn hàng thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/staff/inventory/import — Quy trình 2.5.8: Lập phiếu nhập hàng mới từ nhà cung cấp/thương hiệu.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 * - Trong transaction: khóa dòng từng sản phẩm, cộng song song tồn kho thực tế (`so_luong_ton_kho`) và tồn khả dụng (`so_luong_kha_dung`),
 *   tự động chuyển trạng thái từ `HET_HANG` sang `CO_SAN`, đồng thời lưu phiếu `NHAP_KHO`, `chi_tiet_nhap_kho` và Audit Log bất biến.
 */
router.post('/inventory/import', async (req, res, next) => {
  try {
    const { ma_thuong_hieu_ncc, ghi_chu_nhap = '', items = [] } = req.body;
    if (!ma_thuong_hieu_ncc || !Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Vui lòng chọn thương hiệu NCC và danh sách sản phẩm nhập kho.', 400);
    }

    const receipt = await db.withTransaction(async (client) => {
      const phieuId = uuidv4();
      let tongTien = 0;
      const auditEntries = [];
      const prepared = [];

      // Duyệt từng mặt hàng nhập: khóa dòng sản phẩm, cộng tồn 2 lớp và ghi nhận snapshot trước/sau biến động
      for (const it of items) {
        const qty = Number(it.so_luong_nhap);
        const price = Number(it.don_gia_nhap || 0);
        if (!it.ma_san_pham || !Number.isInteger(qty) || qty <= 0 || Number.isNaN(price) || price < 0) {
          throw Object.assign(new Error('Số lượng nhập phải là số nguyên dương và đơn giá >= 0.'), { statusCode: 400 });
        }

        const { rows } = await client.query(
          `SELECT ma_san_pham, ten_san_pham, so_luong_ton_kho, so_luong_kha_dung
           FROM san_pham WHERE ma_san_pham = $1 FOR UPDATE`,
          [it.ma_san_pham]
        );
        if (rows.length === 0) {
          throw Object.assign(new Error(`Không tìm thấy sản phẩm ${it.ma_san_pham}.`), { statusCode: 404 });
        }

        const sp = rows[0];
        const beforePhysical = Number(sp.so_luong_ton_kho);
        const afterPhysical = beforePhysical + qty;
        tongTien += qty * price;

        await client.query(
          `UPDATE san_pham
           SET so_luong_ton_kho = so_luong_ton_kho + $1,
               so_luong_kha_dung = so_luong_kha_dung + $1,
               trang_thai_hang = CASE WHEN trang_thai_hang = 'HET_HANG' THEN 'CO_SAN' ELSE trang_thai_hang END
           WHERE ma_san_pham = $2`,
          [qty, sp.ma_san_pham]
        );

        prepared.push({
          ma_san_pham: sp.ma_san_pham,
          qty,
          price,
          beforePhysical,
          afterPhysical,
        });
        auditEntries.push({
          action: 'NHAP_KHO',
          ma_san_pham: sp.ma_san_pham,
          ten_san_pham: sp.ten_san_pham,
          delta: qty,
          physical_before: beforePhysical,
          physical_after: afterPhysical,
          at: new Date().toISOString(),
        });
      }

      // Tạo phiếu nhập kho tổng kèm mảng Audit Log JSONB bất biến
      const { rows: phieuRows } = await client.query(
        `INSERT INTO phieu_nhap_kho (
           ma_phieu_nhap, loai_phieu, ma_thuong_hieu_ncc, ma_nhan_vien_nhap,
           tong_tien_nhap, ghi_chu_nhap, audit_log_kho
         ) VALUES ($1, 'NHAP_KHO', $2, $3, $4, $5, $6::jsonb)
         RETURNING *`,
        [phieuId, ma_thuong_hieu_ncc, req.user.ma_nguoi_dung, tongTien, ghi_chu_nhap, JSON.stringify(auditEntries)]
      );

      // Ghi chi tiết từng dòng hàng thuộc phiếu nhập kho
      for (const p of prepared) {
        await client.query(
          `INSERT INTO chi_tiet_nhap_kho (
             ma_chi_tiet_nhap, ma_phieu_nhap, ma_san_pham, so_luong_nhap,
             chenh_lech, ton_truoc_bien_dong, ton_sau_bien_dong, don_gia_nhap
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [uuidv4(), phieuId, p.ma_san_pham, p.qty, p.qty, p.beforePhysical, p.afterPhysical, p.price]
        );
      }

      return phieuRows[0];
    });

    return sendSuccess(res, receipt, 'Lập phiếu nhập kho & ghi Audit Log vĩnh viễn thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/staff/inventory/audit — Quy trình 2.5.8: Kiểm kê định kỳ, tính chênh lệch và lập phiếu điều chỉnh kho bất biến.
 * - Yêu cầu quyền: STAFF hoặc ADMIN; bắt buộc có lý do giải trình (`ly_do_dieu_chinh`).
 * - Cập nhật tồn thực tế bằng số thực đếm (`so_luong_thuc_dem`), đồng bộ tồn khả dụng theo độ lệch `delta` (chặn trong `[0, actualCount]`),
 *   và ghi nhận phiếu `KIEM_KE_DIEU_CHINH` cùng Audit Log vĩnh viễn.
 */
router.post('/inventory/audit', async (req, res, next) => {
  try {
    const { ly_do_dieu_chinh, items = [] } = req.body;
    if (!ly_do_dieu_chinh || !String(ly_do_dieu_chinh).trim() || !Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Bắt buộc nhập giải trình lý do kiểm kê và danh sách số đếm thực tế.', 400);
    }

    const auditDoc = await db.withTransaction(async (client) => {
      const phieuId = uuidv4();
      const auditEntries = [];
      const prepared = [];

      // Duyệt từng sản phẩm kiểm kê: khóa dòng, tính chênh lệch và đồng bộ tồn thực tế / tồn khả dụng / trạng thái hàng
      for (const it of items) {
        const actualCount = Number(it.so_luong_thuc_dem);
        if (!it.ma_san_pham || !Number.isInteger(actualCount) || actualCount < 0) {
          throw Object.assign(new Error('Số đếm thực tế phải là số nguyên >= 0.'), { statusCode: 400 });
        }

        const { rows } = await client.query(
          `SELECT ma_san_pham, ten_san_pham, so_luong_ton_kho, so_luong_kha_dung, la_pre_order, trang_thai_hang
           FROM san_pham WHERE ma_san_pham = $1 FOR UPDATE`,
          [it.ma_san_pham]
        );
        if (rows.length === 0) {
          throw Object.assign(new Error(`Không tìm thấy sản phẩm ${it.ma_san_pham}.`), { statusCode: 404 });
        }

        const sp = rows[0];
        const beforePhysical = Number(sp.so_luong_ton_kho);
        const delta = actualCount - beforePhysical;
        const nextAvailable = Math.min(actualCount, Math.max(0, Number(sp.so_luong_kha_dung) + delta));

        let nextStatus = sp.trang_thai_hang;
        if (!sp.la_pre_order) {
          if (nextAvailable <= 0) nextStatus = 'HET_HANG';
          else if (sp.trang_thai_hang === 'HET_HANG') nextStatus = 'CO_SAN';
        }

        await client.query(
          `UPDATE san_pham
           SET so_luong_ton_kho = $1, so_luong_kha_dung = $2, trang_thai_hang = $3
           WHERE ma_san_pham = $4`,
          [actualCount, nextAvailable, nextStatus, sp.ma_san_pham]
        );

        prepared.push({
          ma_san_pham: sp.ma_san_pham,
          actualCount,
          delta,
          beforePhysical,
        });
        auditEntries.push({
          action: 'KIEM_KE_DIEU_CHINH',
          ma_san_pham: sp.ma_san_pham,
          ten_san_pham: sp.ten_san_pham,
          physical_before: beforePhysical,
          actual_counted: actualCount,
          delta,
          reason: String(ly_do_dieu_chinh).trim(),
          at: new Date().toISOString(),
        });
      }

      if (prepared.length === 0) {
        throw Object.assign(new Error('Không có sản phẩm hợp lệ để lập phiếu kiểm kê.'), { statusCode: 400 });
      }

      // Tạo phiếu kiểm kê điều chỉnh kèm Audit Log bất biến và chi tiết từng dòng chênh lệch
      const { rows: phieuRows } = await client.query(
        `INSERT INTO phieu_nhap_kho (
           ma_phieu_nhap, loai_phieu, ma_nhan_vien_nhap, tong_tien_nhap, ly_do_dieu_chinh, audit_log_kho
         ) VALUES ($1, 'KIEM_KE_DIEU_CHINH', $2, 0, $3, $4::jsonb)
         RETURNING *`,
        [phieuId, req.user.ma_nguoi_dung, String(ly_do_dieu_chinh).trim(), JSON.stringify(auditEntries)]
      );

      for (const p of prepared) {
        await client.query(
          `INSERT INTO chi_tiet_nhap_kho (
             ma_chi_tiet_nhap, ma_phieu_nhap, ma_san_pham, so_luong_nhap,
             so_luong_thuc_dem, chenh_lech, ton_truoc_bien_dong, ton_sau_bien_dong, don_gia_nhap
           ) VALUES ($1, $2, $3, 0, $4, $5, $6, $7, 0)`,
          [uuidv4(), phieuId, p.ma_san_pham, p.actualCount, p.delta, p.beforePhysical, p.actualCount]
        );
      }

      return phieuRows[0];
    });

    return sendSuccess(res, auditDoc, 'Đã lập phiếu kiểm kê điều chỉnh và ghi Audit Log vĩnh viễn.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/staff/inventory/low-stock — Lấy danh sách sản phẩm hàng sẵn có tồn kho khả dụng thấp hơn hoặc bằng ngưỡng cảnh báo.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 * - Hỗ trợ truyền `?threshold=` (mặc định dùng `RULES.LOW_STOCK_THRESHOLD`).
 */
router.get('/inventory/low-stock', async (req, res, next) => {
  try {
    const threshold = Math.max(1, Number(req.query.threshold || RULES.LOW_STOCK_THRESHOLD));
    const { rows } = await db.query(
      `SELECT ma_san_pham, ten_san_pham, ma_thuong_hieu, so_luong_ton_kho, so_luong_kha_dung, so_luong_kho_loi, trang_thai_hang
       FROM san_pham
       WHERE da_xoa = false AND la_pre_order = false AND so_luong_kha_dung <= $1
       ORDER BY so_luong_kha_dung ASC, ten_san_pham ASC`,
      [threshold]
    );
    return sendSuccess(res, { threshold, items: rows }, 'Lấy danh sách cảnh báo tồn kho thấp thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/staff/inventory/audit-logs — Lấy 100 phiếu biến động kho gần nhất (nhập kho, kiểm kê, nhập kho lỗi) kèm chi tiết.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 */
router.get('/inventory/audit-logs', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT pnk.*, nd.ho_ten AS ten_nhan_vien, th.ten_thuong_hieu
       FROM phieu_nhap_kho pnk
       JOIN nguoi_dung nd ON nd.ma_nguoi_dung = pnk.ma_nhan_vien_nhap
       LEFT JOIN thuong_hieu th ON th.ma_thuong_hieu = pnk.ma_thuong_hieu_ncc
       ORDER BY pnk.ngay_nhap_kho DESC
       LIMIT 100`
    );

    if (rows.length === 0) return sendSuccess(res, [], 'Lấy nhật ký kho bất biến thành công.');

    // Truy vấn gom chi tiết các sản phẩm trong từng phiếu kho rồi ghép theo ma_phieu_nhap
    const phieuIds = rows.map((r) => r.ma_phieu_nhap);
    const { rows: details } = await db.query(
      `SELECT ct.*, sp.ten_san_pham
       FROM chi_tiet_nhap_kho ct
       JOIN san_pham sp ON sp.ma_san_pham = ct.ma_san_pham
       WHERE ct.ma_phieu_nhap = ANY($1::varchar[])`,
      [phieuIds]
    );
    const byPhieu = details.reduce((acc, d) => {
      if (!acc[d.ma_phieu_nhap]) acc[d.ma_phieu_nhap] = [];
      acc[d.ma_phieu_nhap].push(d);
      return acc;
    }, {});

    return sendSuccess(
      res,
      rows.map((r) => ({ ...r, chi_tiet: byPhieu[r.ma_phieu_nhap] || [] })),
      'Lấy nhật ký kho bất biến thành công.'
    );
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/staff/returns — Lấy toàn bộ danh sách phiếu yêu cầu đổi trả của khách hàng để nhân viên kiểm định.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 */
router.get('/returns', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT yc.*, dh.ma_hien_thi, dh.tong_thanh_toan, nd.ho_ten AS ten_khach_hang, nd.email
       FROM yeu_cau_doi_tra yc
       JOIN don_hang dh ON dh.ma_don_hang = yc.ma_don_hang
       JOIN nguoi_dung nd ON nd.ma_nguoi_dung = yc.ma_nguoi_dung
       ORDER BY yc.ngay_yeu_cau DESC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/staff/returns/:id/inspect — Quy trình 2.5.6: Nhân viên kho kiểm định bưu kiện hoàn về.
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 * - Nhận `ket_qua_kiem_dinh`: `NGUYEN_VEN` hoặc `KHONG_NGUYEN_VEN`.
 * - Nếu đạt `NGUYEN_VEN`: tự động cộng `so_luong_kho_loi` cho các sản phẩm thuộc đơn, lập phiếu `NHAP_KHO_LOI` (Audit Log),
 *   và giữ trạng thái `DANG_CHO_DUYET` để Quản trị viên phê duyệt đổi kit / hoàn tiền.
 * - Nếu `KHONG_NGUYEN_VEN`: tự động chuyển phiếu sang `TU_CHOI`.
 */
router.patch('/returns/:id/inspect', async (req, res, next) => {
  try {
    const { ket_qua_kiem_dinh, ghi_chu = '' } = req.body;
    if (!['NGUYEN_VEN', 'KHONG_NGUYEN_VEN'].includes(ket_qua_kiem_dinh)) {
      return sendError(res, 'Kết quả kiểm định phải là NGUYEN_VEN hoặc KHONG_NGUYEN_VEN.', 400);
    }

    const txResult = await db.withTransaction(async (client) => {
      // Khóa phiếu đổi trả để ngăn kiểm định lặp hoặc nhập kho lỗi 2 lần
      const { rows } = await client.query(
        `SELECT * FROM yeu_cau_doi_tra WHERE ma_yeu_cau = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy yêu cầu đổi trả.' };

      const reqItem = rows[0];
      if (reqItem.trang_thai_yeu_cau !== 'DANG_CHO_DUYET') {
        return {
          ok: false,
          status: 400,
          message: 'Phiếu đổi trả đã được xử lý xong, không thể kiểm định lại.',
        };
      }
      if (reqItem.ket_qua_kiem_dinh && reqItem.ket_qua_kiem_dinh !== 'CHO_KIEM_TRA') {
        return {
          ok: false,
          status: 409,
          message: 'Phiếu đổi trả này đã có kết quả kiểm định trước đó.',
        };
      }

      const isOk = ket_qua_kiem_dinh === 'NGUYEN_VEN';

      // Hàng đạt điều kiện nguyên vẹn -> nhập kho lỗi (`so_luong_kho_loi`) và lập phiếu Audit Log `NHAP_KHO_LOI`
      if (isOk && !reqItem.da_nhap_kho_loi) {
        const { rows: orderItems } = await client.query(
          `SELECT ma_san_pham, so_luong FROM chi_tiet_don_hang WHERE ma_don_hang = $1 ORDER BY ma_san_pham`,
          [reqItem.ma_don_hang]
        );
        const phieuId = uuidv4();
        const audit = [];
        const preparedDefective = [];

        for (const oi of orderItems) {
          const spLock = await client.query(
            `SELECT ma_san_pham, ten_san_pham, so_luong_kho_loi FROM san_pham WHERE ma_san_pham = $1 FOR UPDATE`,
            [oi.ma_san_pham]
          );
          const beforeDefect = Number(spLock.rows[0]?.so_luong_kho_loi || 0);
          const afterDefect = beforeDefect + Number(oi.so_luong);

          await client.query(
            `UPDATE san_pham SET so_luong_kho_loi = $1 WHERE ma_san_pham = $2`,
            [afterDefect, oi.ma_san_pham]
          );
          preparedDefective.push({
            ma_san_pham: oi.ma_san_pham,
            qty: Number(oi.so_luong),
            beforeDefect,
            afterDefect,
          });
          audit.push({
            action: 'NHAP_KHO_LOI',
            ma_san_pham: oi.ma_san_pham,
            ten_san_pham: spLock.rows[0]?.ten_san_pham,
            so_luong: Number(oi.so_luong),
            kho_loi_before: beforeDefect,
            kho_loi_after: afterDefect,
            ma_yeu_cau: reqItem.ma_yeu_cau,
            at: new Date().toISOString(),
          });
        }

        await client.query(
          `INSERT INTO phieu_nhap_kho (ma_phieu_nhap, loai_phieu, ma_nhan_vien_nhap, ghi_chu_nhap, audit_log_kho)
           VALUES ($1, 'NHAP_KHO_LOI', $2, $3, $4::jsonb)`,
          [phieuId, req.user.ma_nguoi_dung, `Nhập kho lỗi từ phiếu đổi trả ${reqItem.ma_yeu_cau}`, JSON.stringify(audit)]
        );

        for (const d of preparedDefective) {
          await client.query(
            `INSERT INTO chi_tiet_nhap_kho (
               ma_chi_tiet_nhap, ma_phieu_nhap, ma_san_pham, so_luong_nhap,
               chenh_lech, ton_truoc_bien_dong, ton_sau_bien_dong, don_gia_nhap
             ) VALUES ($1, $2, $3, $4, $4, $5, $6, 0)`,
            [uuidv4(), phieuId, d.ma_san_pham, d.qty, d.beforeDefect, d.afterDefect]
          );
        }
      }

      // Lưu kết quả kiểm định: đạt -> chuyển Admin duyệt, không đạt -> từ chối ngay
      const { rows: resRows } = await client.query(
        `UPDATE yeu_cau_doi_tra
         SET ma_nhan_vien_kiem_tra = $1,
             ket_qua_kiem_dinh = $2,
             da_nhap_kho_loi = CASE WHEN $3 THEN true ELSE da_nhap_kho_loi END,
             trang_thai_yeu_cau = CASE WHEN $3 THEN 'DANG_CHO_DUYET' ELSE 'TU_CHOI' END,
             ghi_chu_admin = COALESCE($4, ghi_chu_admin),
             ngay_xu_ly = CASE WHEN $3 THEN ngay_xu_ly ELSE NOW() END
         WHERE ma_yeu_cau = $5
         RETURNING *`,
        [
          req.user.ma_nguoi_dung,
          ket_qua_kiem_dinh,
          isOk,
          String(ghi_chu || '').trim() ||
            (isOk
              ? 'Nhân viên kiểm định đạt — đã nhập kho lỗi, chuyển Admin duyệt'
              : 'Từ chối: sản phẩm không nguyên vẹn (đã bóc seal runner / dán keo / sơn lỗi)'),
          req.params.id,
        ]
      );
      return { ok: true, data: resRows[0] };
    });

    if (!txResult.ok) return sendError(res, txResult.message, txResult.status);
    return sendSuccess(res, txResult.data, 'Đã lưu kết quả kiểm định hàng đổi trả.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/staff/articles — Lấy danh sách toàn bộ bài viết chưa bị xóa mềm (bao gồm cả bản nháp và đã xuất bản).
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 */
router.get('/articles', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM bai_viet_tin_tuc WHERE da_xoa = false ORDER BY ngay_xuat_ban DESC`
    );
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/staff/articles — Tạo mới bài viết tin tức / hướng dẫn lắp ráp / sự kiện workshop.
 * - Yêu cầu quyền: STAFF hoặc ADMIN; tự động gắn `ma_tac_gia` là người đang đăng nhập.
 */
router.post('/articles', async (req, res, next) => {
  try {
    const { tieu_de, duong_dan_slug, chuyen_muc, noi_dung_bai_viet, anh_bia_url, da_xuat_ban = true } = req.body;
    if (!tieu_de || !duong_dan_slug || !chuyen_muc || !noi_dung_bai_viet) {
      return sendError(res, 'Vui lòng nhập đầy đủ tiêu đề, slug, chuyên mục và nội dung.', 400);
    }
    if (!VALID_ARTICLE_CATEGORIES.includes(chuyen_muc)) {
      return sendError(res, `Chuyên mục phải thuộc: ${VALID_ARTICLE_CATEGORIES.join(', ')}.`, 400);
    }
    const { rows } = await db.query(
      `INSERT INTO bai_viet_tin_tuc (
         ma_bai_viet, tieu_de, duong_dan_slug, chuyen_muc, noi_dung_bai_viet, anh_bia_url, ma_tac_gia, da_xuat_ban
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        uuidv4(),
        String(tieu_de).trim(),
        String(duong_dan_slug).trim(),
        chuyen_muc,
        noi_dung_bai_viet,
        anh_bia_url ? String(anh_bia_url).trim() : null,
        req.user.ma_nguoi_dung,
        Boolean(da_xuat_ban),
      ]
    );
    return sendSuccess(res, rows[0], 'Tạo bài viết thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/staff/articles/:id — Cập nhật thông tin bài viết hiện có (hỗ trợ cập nhật từng phần và xóa ảnh bìa).
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 */
router.put('/articles/:id', async (req, res, next) => {
  try {
    const { tieu_de, duong_dan_slug, chuyen_muc, noi_dung_bai_viet, anh_bia_url, da_xuat_ban } = req.body;
    if (chuyen_muc && !VALID_ARTICLE_CATEGORIES.includes(chuyen_muc)) {
      return sendError(res, `Chuyên mục phải thuộc: ${VALID_ARTICLE_CATEGORIES.join(', ')}.`, 400);
    }
    const { rows } = await db.query(
      `UPDATE bai_viet_tin_tuc
       SET tieu_de = COALESCE($1, tieu_de),
           duong_dan_slug = COALESCE($2, duong_dan_slug),
           chuyen_muc = COALESCE($3, chuyen_muc),
           noi_dung_bai_viet = COALESCE($4, noi_dung_bai_viet),
           anh_bia_url = CASE WHEN $5::boolean THEN $6 ELSE anh_bia_url END,
           da_xuat_ban = COALESCE($7, da_xuat_ban)
       WHERE ma_bai_viet = $8 AND da_xoa = false
       RETURNING *`,
      [
        tieu_de ? String(tieu_de).trim() : null,
        duong_dan_slug ? String(duong_dan_slug).trim() : null,
        chuyen_muc || null,
        noi_dung_bai_viet || null,
        anh_bia_url !== undefined,
        anh_bia_url ? String(anh_bia_url).trim() : null,
        da_xuat_ban ?? null,
        req.params.id,
      ]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy bài viết.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật bài viết thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/staff/articles/:id — Xóa mềm bài viết (`da_xoa = true`, lưu `thoi_gian_xoa`).
 * - Yêu cầu quyền: STAFF hoặc ADMIN.
 */
router.delete('/articles/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.query(
      `UPDATE bai_viet_tin_tuc SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_bai_viet = $1 AND da_xoa = false`,
      [req.params.id]
    );
    if (rowCount === 0) return sendError(res, 'Không tìm thấy bài viết để xóa.', 404);
    return sendSuccess(res, null, 'Đã xóa mềm bài viết.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
