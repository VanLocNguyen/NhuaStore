/**
 * Quản lý các tiến trình chạy ngầm định kỳ (Cron Jobs — Quy trình 2.5.9) của Nhựa Store:
 * 1) Tự động hủy đơn thanh toán online quá hạn và hoàn tồn khả dụng/voucher.
 * 2) Tự động hủy đơn cọc Pre-order quá hạn 7 ngày không tất toán.
 * 3) Đồng bộ tổng chi tiêu, điểm tích lũy và xét nâng hạng thành viên.
 * 4) Quét và gửi email cảnh báo tồn kho thấp cho Nhân viên và Quản trị viên.
 */
const cron = require('node-cron');
const db = require('../config/db');
const { ORDER_STATUS, ORDER_TYPE, PAYMENT_STATUS, MEMBERSHIP_TIERS, ROLES, RULES } = require('../config/constants');
const { sendLowStockAlertEmail } = require('../services/mail.service');

// Bảng thứ bậc số học của các hạng thành viên để so sánh không hạ hạng khi đồng bộ
const TIER_RANK = {
  NEWBIE: 0,
  ME_NHUA: 1,
  NGHIEN_NHUA: 2,
  TRUM_NHUA: 3,
};

/**
 * Xác định mã hạng thành viên tương ứng với tổng chi tiêu tích lũy (VNĐ).
 *
 * @param {number} totalSpend - Tổng chi tiêu tích lũy của khách hàng (VNĐ).
 * @returns {string} Mã hạng thành viên (`NEWBIE`, `ME_NHUA`, `NGHIEN_NHUA` hoặc `TRUM_NHUA`).
 */
function resolveTier(totalSpend) {
  if (totalSpend >= MEMBERSHIP_TIERS.TRUM_NHUA.minSpend) return MEMBERSHIP_TIERS.TRUM_NHUA.code;
  if (totalSpend >= MEMBERSHIP_TIERS.NGHIEN_NHUA.minSpend) return MEMBERSHIP_TIERS.NGHIEN_NHUA.code;
  if (totalSpend >= MEMBERSHIP_TIERS.ME_NHUA.minSpend) return MEMBERSHIP_TIERS.ME_NHUA.code;
  return MEMBERSHIP_TIERS.NEWBIE.code;
}

/**
 * 1) Quét & hủy các đơn thanh toán online quá hạn 15–30 phút -> hoàn tồn kho khả dụng & voucher.
 * Chạy trong transaction với `FOR UPDATE SKIP LOCKED` để an toàn khi nhiều tiến trình chạy song song.
 *
 * @returns {Promise<void>}
 */
async function cancelExpiredOnlineOrders() {
  await db.withTransaction(async (client) => {
    // Khóa các đơn đang chờ thanh toán đã quá hạn để xử lý an toàn, tránh xung đột đồng thời
    const { rows: expiredOrders } = await client.query(
      `SELECT ma_don_hang, loai_don_hang, ma_voucher, lich_su_trang_thai
       FROM don_hang
       WHERE trang_thai_don_hang = $1
         AND han_thanh_toan IS NOT NULL
         AND han_thanh_toan < NOW()
       FOR UPDATE SKIP LOCKED`,
      [ORDER_STATUS.PENDING_PAYMENT]
    );

    for (const order of expiredOrders) {
      const { rows: items } = await client.query(
        `SELECT ma_san_pham, so_luong FROM chi_tiet_don_hang WHERE ma_don_hang = $1`,
        [order.ma_don_hang]
      );

      // Hoàn lại slot Pre-order hoặc tồn kho khả dụng cho từng sản phẩm trong đơn
      for (const item of items) {
        if (order.loai_don_hang === ORDER_TYPE.PRE_ORDER) {
          await client.query(
            `UPDATE san_pham
             SET so_slot_pre_order = so_slot_pre_order + $1
             WHERE ma_san_pham = $2`,
            [item.so_luong, item.ma_san_pham]
          );
        } else {
          await client.query(
            `UPDATE san_pham
             SET so_luong_kha_dung = so_luong_kha_dung + $1,
                 trang_thai_hang = CASE WHEN trang_thai_hang = 'HET_HANG' THEN 'CO_SAN' ELSE trang_thai_hang END
             WHERE ma_san_pham = $2`,
            [item.so_luong, item.ma_san_pham]
          );
        }
      }

      // Hoàn lại 1 lượt sử dụng mã giảm giá nếu đơn hàng có áp dụng voucher
      if (order.ma_voucher) {
        await client.query(
          `UPDATE ma_giam_gia SET so_luong_con_lai = so_luong_con_lai + 1 WHERE ma_voucher = $1`,
          [order.ma_voucher]
        );
      }

      const historyEntry = {
        status: ORDER_STATUS.CANCELLED,
        note: 'Hệ thống tự động hủy do quá hạn thanh toán online',
        at: new Date().toISOString(),
      };

      // Chuyển trạng thái đơn sang DA_HUY và nối thêm log vào lich_su_trang_thai
      await client.query(
        `UPDATE don_hang
         SET trang_thai_don_hang = $1,
             lich_su_trang_thai = lich_su_trang_thai || $2::jsonb,
             ngay_cap_nhat = NOW()
         WHERE ma_don_hang = $3`,
        [ORDER_STATUS.CANCELLED, JSON.stringify([historyEntry]), order.ma_don_hang]
      );
    }

    if (expiredOrders.length > 0) {
      console.log(`[Cron 2.5.9] Đã tự động hủy ${expiredOrders.length} đơn online quá hạn & hoàn tồn khả dụng.`);
    }
  });
}

/**
 * 2) Hủy cọc Pre-order quá hạn 7 ngày không tất toán kể từ khi hàng về kho.
 * Không hoàn tiền cọc theo chính sách Pre-order và ghi nhận lịch sử hủy tự động.
 *
 * @returns {Promise<void>}
 */
async function cancelOverduePreOrders() {
  await db.withTransaction(async (client) => {
    const { rows: overdueOrders } = await client.query(
      `SELECT ma_don_hang
       FROM don_hang
       WHERE loai_don_hang = $1
         AND trang_thai_don_hang = $2
         AND han_tat_toan_pre_order IS NOT NULL
         AND han_tat_toan_pre_order < NOW()
       FOR UPDATE SKIP LOCKED`,
      [ORDER_TYPE.PRE_ORDER, ORDER_STATUS.WAITING_SETTLEMENT]
    );

    for (const order of overdueOrders) {
      const historyEntry = {
        status: ORDER_STATUS.CANCELLED,
        note: 'Hệ thống tự động hủy cọc Pre-order do quá hạn 7 ngày không tất toán',
        at: new Date().toISOString(),
      };

      await client.query(
        `UPDATE don_hang
         SET trang_thai_don_hang = $1,
             lich_su_trang_thai = lich_su_trang_thai || $2::jsonb,
             ngay_cap_nhat = NOW()
         WHERE ma_don_hang = $3`,
        [ORDER_STATUS.CANCELLED, JSON.stringify([historyEntry]), order.ma_don_hang]
      );
    }

    if (overdueOrders.length > 0) {
      console.log(`[Cron 2.5.9] Đã tự động hủy ${overdueOrders.length} đơn Pre-order quá hạn tất toán 7 ngày.`);
    }
  });
}

/**
 * 3) Đồng bộ tổng chi tiêu, điểm thưởng (10.000đ = 1 điểm) và xét nâng hạng thành viên.
 * - Loại trừ đơn đã hoàn tiền (DA_HOAN_TIEN).
 * - Bảo toàn điều chỉnh thủ công cao hơn từ Admin (không ghi đè giảm điểm/hạng đã cấp).
 *
 * @returns {Promise<void>}
 */
async function syncLoyaltyAndMembershipTiers() {
  // Tổng hợp giá trị các đơn HOAN_THANH (chưa hoàn tiền) cho từng tài khoản khách hàng
  const { rows: users } = await db.query(
    `SELECT u.ma_nguoi_dung,
            u.tong_chi_tieu AS current_spend,
            u.diem_tich_luy AS current_points,
            u.hang_thanh_vien AS current_tier,
            COALESCE(
              SUM(d.tong_thanh_toan) FILTER (
                WHERE d.trang_thai_don_hang = $1 AND d.trang_thai_thanh_toan <> $2
              ),
              0
            ) AS order_spend
     FROM nguoi_dung u
     LEFT JOIN don_hang d ON d.ma_nguoi_dung = u.ma_nguoi_dung
     WHERE u.vai_tro = 'KHACH_HANG'
     GROUP BY u.ma_nguoi_dung`,
    [ORDER_STATUS.COMPLETED, PAYMENT_STATUS.REFUNDED]
  );

  for (const u of users) {
    // Chỉ giữ mức cao hơn giữa dữ liệu hiện có và dữ liệu tính từ đơn hàng để không giảm quyền lợi
    const orderSpend = Number(u.order_spend || 0);
    const effectiveSpend = Math.max(Number(u.current_spend || 0), orderSpend);
    const orderPoints = Math.floor(orderSpend / RULES.POINTS_VND_RATE);
    const nextPoints = Math.max(Number(u.current_points || 0), orderPoints);
    const computedTier = resolveTier(effectiveSpend);
    const nextTier =
      (TIER_RANK[computedTier] ?? 0) >= (TIER_RANK[u.current_tier] ?? 0)
        ? computedTier
        : u.current_tier;

    await db.query(
      `UPDATE nguoi_dung
       SET tong_chi_tieu = $1, diem_tich_luy = $2, hang_thanh_vien = $3
       WHERE ma_nguoi_dung = $4`,
      [effectiveSpend, nextPoints, nextTier, u.ma_nguoi_dung]
    );
  }
}

/**
 * 4) Quét cảnh báo sản phẩm tồn kho khả dụng chạm ngưỡng tối thiểu -> log & gửi email Staff/Admin (nếu cấu hình SMTP).
 *
 * @returns {Promise<void>}
 */
async function scanLowStockAlerts() {
  const { rows: lowItems } = await db.query(
    `SELECT ma_san_pham, ten_san_pham, so_luong_ton_kho, so_luong_kha_dung
     FROM san_pham
     WHERE da_xoa = false AND la_pre_order = false AND so_luong_kha_dung <= $1
     ORDER BY so_luong_kha_dung ASC`,
    [RULES.LOW_STOCK_THRESHOLD]
  );

  if (lowItems.length === 0) return;

  console.log(`[Cron 2.5.9] Cảnh báo tồn kho thấp (<= ${RULES.LOW_STOCK_THRESHOLD} hộp): ${lowItems.length} sản phẩm.`);

  // Bỏ qua bước gửi email nếu môi trường chưa cấu hình máy chủ SMTP
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return;
  }

  const { rows: recipients } = await db.query(
    `SELECT email FROM nguoi_dung
     WHERE vai_tro IN ($1, $2) AND trang_thai_tai_khoan = 'HOAT_DONG'`,
    [ROLES.STAFF, ROLES.ADMIN]
  );

  for (const r of recipients) {
    sendLowStockAlertEmail({ to: r.email, items: lowItems }).catch((err) =>
      console.error('[Cron Low Stock Mail Error]', err.message)
    );
  }
}

/**
 * Đăng ký và khởi chạy toàn bộ lịch biểu cron job tự động cho hệ thống Backend.
 *
 * @returns {void}
 */
function startCronJobs() {
  // Mỗi phút: hủy đơn online quá hạn 15–30 phút
  cron.schedule('* * * * *', () => {
    cancelExpiredOnlineOrders().catch((err) => console.error('[Cron Online Expire Error]', err.message));
  });

  // Mỗi 15 phút: hủy cọc Pre-order quá hạn 7 ngày
  cron.schedule('*/15 * * * *', () => {
    cancelOverduePreOrders().catch((err) => console.error('[Cron Pre-order Expire Error]', err.message));
  });

  // Mỗi giờ: cập nhật điểm tích lũy & xét nâng hạng thành viên
  cron.schedule('0 * * * *', () => {
    syncLoyaltyAndMembershipTiers().catch((err) => console.error('[Cron Loyalty Error]', err.message));
  });

  // Mỗi 6 giờ: quét cảnh báo tồn kho thấp cho Nhân viên kho & Admin
  cron.schedule('0 */6 * * *', () => {
    scanLowStockAlerts().catch((err) => console.error('[Cron Low Stock Error]', err.message));
  });

  console.log('[Cron 2.5.9] Đã khởi động đầy đủ các tiến trình chạy ngầm tự động.');
}

module.exports = {
  startCronJobs,
  cancelExpiredOnlineOrders,
  cancelOverduePreOrders,
  syncLoyaltyAndMembershipTiers,
  scanLowStockAlerts,
};
