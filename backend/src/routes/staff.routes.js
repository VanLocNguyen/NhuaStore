const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const { requireAuth, requireRoles } = require('../middlewares/auth.middleware');
const { ROLES, ORDER_STATUS, PAYMENT_STATUS } = require('../config/constants');
const { createShippingOrder } = require('../services/shipping.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
router.use(requireAuth, requireRoles(ROLES.STAFF, ROLES.ADMIN));

/**
 * GET /api/staff/orders — Danh sách đơn hàng vận hành kèm chi tiết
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
 * PATCH /api/staff/orders/:id/step — Quy trình 2.5.7: Xử lý đơn hàng 4 bước (tồn kho 2 lớp)
 * step: 'CONFIRM' (B1) | 'PACK' (B2) | 'SHIP' (B3: gọi GHN/GHTK + trừ physical_stock) | 'COMPLETE' (B4)
 */
router.patch('/orders/:id/step', async (req, res, next) => {
  try {
    const { step, ghi_chu = '' } = req.body;
    if (!['CONFIRM', 'PACK', 'SHIP', 'COMPLETE'].includes(step)) {
      return sendError(res, 'Bước xử lý không hợp lệ (CONFIRM, PACK, SHIP, COMPLETE).', 400);
    }

    // Nếu là B3 (SHIP), lấy dữ liệu trước để gọi API GHN/GHTK tạo mã vận đơn thực tế
    let shippingResult = null;
    if (step === 'SHIP') {
      const ordRes = await db.query(`SELECT * FROM don_hang WHERE ma_don_hang = $1`, [req.params.id]);
      if (ordRes.rows.length === 0) return sendError(res, 'Không tìm thấy đơn hàng.', 404);
      const order = ordRes.rows[0];
      if (order.trang_thai_don_hang !== ORDER_STATUS.PACKING) {
        return sendError(res, 'Đơn hàng phải ở trạng thái ĐANG_ĐÓNG_GÓI trước khi bàn giao vận chuyển.', 400);
      }

      const itemsRes = await db.query(
        `SELECT ctdh.*, sp.ten_san_pham
         FROM chi_tiet_don_hang ctdh
         JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
         WHERE ctdh.ma_don_hang = $1`,
        [order.ma_don_hang]
      );

      shippingResult = await createShippingOrder({
        carrier: order.don_vi_van_chuyen || 'GHN',
        order,
        items: itemsRes.rows,
      });
    }

    const txResult = await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM don_hang WHERE ma_don_hang = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy đơn hàng.' };

      const order = rows[0];
      const { rows: items } = await client.query(
        `SELECT ctdh.*, sp.ten_san_pham, sp.so_luong_ton_kho
         FROM chi_tiet_don_hang ctdh
         JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
         WHERE ctdh.ma_don_hang = $1
         ORDER BY ctdh.ma_san_pham`,
        [order.ma_don_hang]
      );

      let nextStatus = order.trang_thai_don_hang;
      let note = '';

      if (step === 'CONFIRM') {
        if (order.trang_thai_don_hang !== ORDER_STATUS.PENDING_CONFIRM) {
          return { ok: false, status: 400, message: 'Đơn hàng không ở trạng thái Chờ xác nhận.' };
        }
        // Kiểm tra tồn thực tế đủ hàng mới xác nhận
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
        if (order.trang_thai_don_hang !== ORDER_STATUS.CONFIRMED) {
          return { ok: false, status: 400, message: 'Đơn hàng phải ở trạng thái ĐÃ_XÁC_NHẬN trước khi đóng gói.' };
        }
        nextStatus = ORDER_STATUS.PACKING;
        note = `B2: Kiểm tra vỏ hộp/runner, đóng gói & in nhãn vận chuyển (${req.user.ho_ten})`;
      } else if (step === 'SHIP') {
        if (order.trang_thai_don_hang !== ORDER_STATUS.PACKING) {
          return { ok: false, status: 400, message: 'Đơn hàng phải ở trạng thái ĐANG_ĐÓNG_GÓI.' };
        }
        // Trừ tồn thực tế (physical_stock) khi xuất kho giao vận!
        for (const it of items) {
          const spLock = await client.query(
            `SELECT so_luong_ton_kho FROM san_pham WHERE ma_san_pham = $1 FOR UPDATE`,
            [it.ma_san_pham]
          );
          if (Number(spLock.rows[0].so_luong_ton_kho) < Number(it.so_luong)) {
            return { ok: false, status: 409, message: `Không đủ tồn thực tế để xuất kho "${it.ten_san_pham}".` };
          }
          await client.query(
            `UPDATE san_pham SET so_luong_ton_kho = so_luong_ton_kho - $1 WHERE ma_san_pham = $2`,
            [it.so_luong, it.ma_san_pham]
          );
        }
        nextStatus = ORDER_STATUS.SHIPPING;
        note = `B3: Xuất kho trừ tồn thực tế & bàn giao ${order.don_vi_van_chuyen} (Mã vận đơn: ${shippingResult?.trackingCode || 'N/A'})`;
      } else if (step === 'COMPLETE') {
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
          shippingResult?.trackingCode || null,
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
 * POST /api/staff/inventory/import — Quy trình 2.5.8: Nhập hàng mới (cộng physical_stock & available_stock + Audit Log bất biến)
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

      for (const it of items) {
        const qty = Number(it.so_luong_nhap);
        const price = Number(it.don_gia_nhap || 0);
        if (!it.ma_san_pham || qty <= 0) {
          throw Object.assign(new Error('Số lượng nhập phải lớn hơn 0.'), { statusCode: 400 });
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

      const { rows: phieuRows } = await client.query(
        `INSERT INTO phieu_nhap_kho (
           ma_phieu_nhap, loai_phieu, ma_thuong_hieu_ncc, ma_nhan_vien_nhap,
           tong_tien_nhap, ghi_chu_nhap, audit_log_kho
         ) VALUES ($1, 'NHAP_KHO', $2, $3, $4, $5, $6::jsonb)
         RETURNING *`,
        [phieuId, ma_thuong_hieu_ncc, req.user.ma_nguoi_dung, tongTien, ghi_chu_nhap, JSON.stringify(auditEntries)]
      );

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
 * POST /api/staff/inventory/audit — Quy trình 2.5.8: Kiểm kê định kỳ, tính chênh lệch & lập phiếu điều chỉnh kho bất biến
 */
router.post('/inventory/audit', async (req, res, next) => {
  try {
    const { ly_do_dieu_chinh, items = [] } = req.body;
    if (!ly_do_dieu_chinh || !Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Bắt buộc nhập giải trình lý do kiểm kê và danh sách số đếm thực tế.', 400);
    }

    const auditDoc = await db.withTransaction(async (client) => {
      const phieuId = uuidv4();
      const auditEntries = [];
      const prepared = [];

      for (const it of items) {
        const actualCount = Number(it.so_luong_thuc_dem);
        if (!it.ma_san_pham || Number.isNaN(actualCount) || actualCount < 0) {
          throw Object.assign(new Error('Số đếm thực tế phải >= 0.'), { statusCode: 400 });
        }

        const { rows } = await client.query(
          `SELECT ma_san_pham, ten_san_pham, so_luong_ton_kho, so_luong_kha_dung
           FROM san_pham WHERE ma_san_pham = $1 FOR UPDATE`,
          [it.ma_san_pham]
        );
        if (rows.length === 0) continue;

        const sp = rows[0];
        const beforePhysical = Number(sp.so_luong_ton_kho);
        const delta = actualCount - beforePhysical;
        const nextAvailable = Math.max(0, Number(sp.so_luong_kha_dung) + delta);

        await client.query(
          `UPDATE san_pham
           SET so_luong_ton_kho = $1, so_luong_kha_dung = $2
           WHERE ma_san_pham = $3`,
          [actualCount, nextAvailable, sp.ma_san_pham]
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
          reason: ly_do_dieu_chinh,
          at: new Date().toISOString(),
        });
      }

      const { rows: phieuRows } = await client.query(
        `INSERT INTO phieu_nhap_kho (
           ma_phieu_nhap, loai_phieu, ma_nhan_vien_nhap, tong_tien_nhap, ly_do_dieu_chinh, audit_log_kho
         ) VALUES ($1, 'KIEM_KE_DIEU_CHINH', $2, 0, $3, $4::jsonb)
         RETURNING *`,
        [phieuId, req.user.ma_nguoi_dung, ly_do_dieu_chinh, JSON.stringify(auditEntries)]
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
    return sendSuccess(res, rows, 'Lấy nhật ký kho bất biến thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/staff/returns & PATCH /api/staff/returns/:id/inspect — Quy trình 2.5.6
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

router.patch('/returns/:id/inspect', async (req, res, next) => {
  try {
    const { ket_qua_kiem_dinh, ghi_chu = '' } = req.body;
    if (!['NGUYEN_VEN', 'KHONG_NGUYEN_VEN'].includes(ket_qua_kiem_dinh)) {
      return sendError(res, 'Kết quả kiểm định phải là NGUYEN_VEN hoặc KHONG_NGUYEN_VEN.', 400);
    }

    const updated = await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM yeu_cau_doi_tra WHERE ma_yeu_cau = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (rows.length === 0) return null;

      const reqItem = rows[0];
      const isOk = ket_qua_kiem_dinh === 'NGUYEN_VEN';

      if (isOk && !reqItem.da_nhap_kho_loi) {
        const { rows: orderItems } = await client.query(
          `SELECT ma_san_pham, so_luong FROM chi_tiet_don_hang WHERE ma_don_hang = $1`,
          [reqItem.ma_don_hang]
        );
        const phieuId = uuidv4();
        const audit = [];

        for (const oi of orderItems) {
          await client.query(
            `UPDATE san_pham SET so_luong_kho_loi = so_luong_kho_loi + $1 WHERE ma_san_pham = $2`,
            [oi.so_luong, oi.ma_san_pham]
          );
          audit.push({
            action: 'NHAP_KHO_LOI',
            ma_san_pham: oi.ma_san_pham,
            so_luong: oi.so_luong,
            ma_yeu_cau: reqItem.ma_yeu_cau,
            at: new Date().toISOString(),
          });
        }

        await client.query(
          `INSERT INTO phieu_nhap_kho (ma_phieu_nhap, loai_phieu, ma_nhan_vien_nhap, ghi_chu_nhap, audit_log_kho)
           VALUES ($1, 'NHAP_KHO_LOI', $2, $3, $4::jsonb)`,
          [phieuId, req.user.ma_nguoi_dung, `Nhập kho lỗi từ phiếu đổi trả ${reqItem.ma_yeu_cau}`, JSON.stringify(audit)]
        );
      }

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
          ghi_chu || (isOk ? 'Nhân viên kiểm định đạt — đã nhập kho lỗi, chuyển Admin duyệt' : 'Từ chối: sản phẩm không nguyên vẹn (đã bóc seal runner / dán keo / sơn lỗi)'),
          req.params.id,
        ]
      );
      return resRows[0];
    });

    if (!updated) return sendError(res, 'Không tìm thấy yêu cầu đổi trả.', 404);
    return sendSuccess(res, updated, 'Đã lưu kết quả kiểm định hàng đổi trả.');
  } catch (err) {
    return next(err);
  }
});

/**
 * Biên tập bài viết WYSIWYG (Tin tức, Sự kiện, Hướng dẫn lắp ráp)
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

router.post('/articles', async (req, res, next) => {
  try {
    const { tieu_de, duong_dan_slug, chuyen_muc, noi_dung_bai_viet, anh_bia_url, da_xuat_ban = true } = req.body;
    if (!tieu_de || !duong_dan_slug || !chuyen_muc || !noi_dung_bai_viet) {
      return sendError(res, 'Vui lòng nhập đầy đủ tiêu đề, slug, chuyên mục và nội dung.', 400);
    }
    const { rows } = await db.query(
      `INSERT INTO bai_viet_tin_tuc (
         ma_bai_viet, tieu_de, duong_dan_slug, chuyen_muc, noi_dung_bai_viet, anh_bia_url, ma_tac_gia, da_xuat_ban
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [uuidv4(), tieu_de, duong_dan_slug, chuyen_muc, noi_dung_bai_viet, anh_bia_url || null, req.user.ma_nguoi_dung, Boolean(da_xuat_ban)]
    );
    return sendSuccess(res, rows[0], 'Tạo bài viết thành công.', 201);
  } catch (err) {
    return next(err);
  }
});

router.put('/articles/:id', async (req, res, next) => {
  try {
    const { tieu_de, chuyen_muc, noi_dung_bai_viet, anh_bia_url, da_xuat_ban } = req.body;
    const { rows } = await db.query(
      `UPDATE bai_viet_tin_tuc
       SET tieu_de = COALESCE($1, tieu_de),
           chuyen_muc = COALESCE($2, chuyen_muc),
           noi_dung_bai_viet = COALESCE($3, noi_dung_bai_viet),
           anh_bia_url = COALESCE($4, anh_bia_url),
           da_xuat_ban = COALESCE($5, da_xuat_ban)
       WHERE ma_bai_viet = $6 AND da_xoa = false
       RETURNING *`,
      [tieu_de || null, chuyen_muc || null, noi_dung_bai_viet || null, anh_bia_url ?? null, da_xuat_ban ?? null, req.params.id]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy bài viết.', 404);
    return sendSuccess(res, rows[0], 'Cập nhật bài viết thành công.');
  } catch (err) {
    return next(err);
  }
});

router.delete('/articles/:id', async (req, res, next) => {
  try {
    await db.query(
      `UPDATE bai_viet_tin_tuc SET da_xoa = true, thoi_gian_xoa = NOW() WHERE ma_bai_viet = $1`,
      [req.params.id]
    );
    return sendSuccess(res, null, 'Đã xóa mềm bài viết.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
