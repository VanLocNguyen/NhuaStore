const cron = require('node-cron');
const db = require('../config/db');
const { ORDER_STATUS, ORDER_TYPE, MEMBERSHIP_TIERS, RULES } = require('../config/constants');

function resolveTier(totalSpend) {
  if (totalSpend >= MEMBERSHIP_TIERS.TRUM_NHUA.minSpend) return MEMBERSHIP_TIERS.TRUM_NHUA.code;
  if (totalSpend >= MEMBERSHIP_TIERS.NGHIEN_NHUA.minSpend) return MEMBERSHIP_TIERS.NGHIEN_NHUA.code;
  if (totalSpend >= MEMBERSHIP_TIERS.ME_NHUA.minSpend) return MEMBERSHIP_TIERS.ME_NHUA.code;
  return MEMBERSHIP_TIERS.NEWBIE.code;
}

/**
 * 1) Quét & hủy các đơn thanh toán online quá hạn 15–30 phút -> hoàn tồn kho khả dụng & voucher.
 */
async function cancelExpiredOnlineOrders() {
  await db.withTransaction(async (client) => {
    const { rows: expiredOrders } = await client.query(
      `SELECT ma_don_hang, ma_voucher, lich_su_trang_thai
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

      for (const item of items) {
        await client.query(
          `UPDATE san_pham
           SET so_luong_kha_dung = so_luong_kha_dung + $1
           WHERE ma_san_pham = $2`,
          [item.so_luong, item.ma_san_pham]
        );
      }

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
 * 3) Đồng bộ tổng chi tiêu, điểm thưởng (10.000đ = 1 điểm) và xét nâng/hạ hạng thành viên.
 */
async function syncLoyaltyAndMembershipTiers() {
  const { rows: users } = await db.query(
    `SELECT u.ma_nguoi_dung,
            COALESCE(SUM(d.tong_thanh_toan) FILTER (WHERE d.trang_thai_don_hang = $1), 0) AS total_spend
     FROM nguoi_dung u
     LEFT JOIN don_hang d ON d.ma_nguoi_dung = u.ma_nguoi_dung
     WHERE u.vai_tro = 'KHACH_HANG'
     GROUP BY u.ma_nguoi_dung`,
    [ORDER_STATUS.COMPLETED]
  );

  for (const u of users) {
    const totalSpend = Number(u.total_spend || 0);
    const points = Math.floor(totalSpend / RULES.POINTS_VND_RATE);
    const tier = resolveTier(totalSpend);

    await db.query(
      `UPDATE nguoi_dung
       SET tong_chi_tieu = $1, diem_tich_luy = $2, hang_thanh_vien = $3
       WHERE ma_nguoi_dung = $4`,
      [totalSpend, points, tier, u.ma_nguoi_dung]
    );
  }
}

function startCronJobs() {
  // Mỗi phút: hủy đơn online quá hạn 15–30 phút
  cron.schedule('* * * * *', () => {
    cancelExpiredOnlineOrders().catch((err) => console.error('[Cron Online Expire Error]', err.message));
  });

  // Mỗi 15 phút: hủy cọc Pre-order quá hạn 7 ngày
  cron.schedule('*/15 * * * *', () => {
    cancelOverduePreOrders().catch((err) => console.error('[Cron Pre-order Expire Error]', err.message));
  });

  // Mỗi giờ: cập nhật điểm tích lũy & xét nâng/hạ hạng thành viên
  cron.schedule('0 * * * *', () => {
    syncLoyaltyAndMembershipTiers().catch((err) => console.error('[Cron Loyalty Error]', err.message));
  });

  console.log('[Cron 2.5.9] Đã khởi động đầy đủ các tiến trình chạy ngầm tự động.');
}

module.exports = {
  startCronJobs,
  cancelExpiredOnlineOrders,
  cancelOverduePreOrders,
  syncLoyaltyAndMembershipTiers,
};
