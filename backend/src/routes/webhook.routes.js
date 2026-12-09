const express = require('express');
const db = require('../config/db');
const { ORDER_STATUS, PAYMENT_STATUS, ORDER_TYPE } = require('../config/constants');
const { verifyIpnSignature } = require('../services/momo.service');
const { normalizeWebhookStatus, verifyShippingWebhookSecret } = require('../services/shipping.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * POST /api/webhooks/momo — Nhận IPN từ MoMo (Thanh toán đơn thường, Đặt cọc Pre-order & Tất toán Pre-order)
 * Có state guard, idempotency và kiểm tra số tiền chống replay/resurrect đơn đã hủy.
 */
router.post('/momo', async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!verifyIpnSignature(body)) {
      return sendError(res, 'Chữ ký IPN MoMo không hợp lệ.', 400);
    }

    if (Number(body.resultCode) !== 0) {
      return sendSuccess(res, null, 'Giao dịch MoMo chưa thành công.');
    }

    let extra = {};
    try {
      if (body.extraData) {
        extra = JSON.parse(Buffer.from(body.extraData, 'base64').toString('utf8'));
      }
    } catch {
      extra = {};
    }

    const rawOrderId = String(body.orderId || '');
    const isSettle = extra.type === 'PREORDER_SETTLE' || /-SETTLE(?:-\d+)?$/.test(rawOrderId);
    const baseDisplayCode = rawOrderId.replace(/-(?:SETTLE|RETRY)(?:-\d+)?$/, '');
    const paidAmount = Number(body.amount || 0);

    await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM don_hang WHERE ma_hien_thi = $1 FOR UPDATE`,
        [baseDisplayCode]
      );
      if (rows.length === 0) return;

      const order = rows[0];

      // Không bao giờ hồi sinh đơn đã hủy hoặc ghi đè đơn đã xử lý
      if (order.trang_thai_don_hang === ORDER_STATUS.CANCELLED) {
        console.warn(`[MoMo IPN] Bỏ qua IPN cho đơn đã hủy: ${order.ma_hien_thi} (transId: ${body.transId})`);
        return;
      }

      if (isSettle) {
        // Chỉ tất toán khi đơn đang ở CHO_TAT_TOAN (idempotent nếu IPN gọi lại)
        if (order.trang_thai_don_hang !== ORDER_STATUS.WAITING_SETTLEMENT) {
          return;
        }
        const expectedSettle = Math.round(Number(order.tien_con_lai_phai_tra || 0));
        if (paidAmount < expectedSettle) {
          console.warn(`[MoMo IPN] Số tiền tất toán không khớp: nhận ${paidAmount}, cần ${expectedSettle}`);
          return;
        }

        const entry = {
          status: ORDER_STATUS.PENDING_CONFIRM,
          note: `MoMo IPN xác nhận tất toán Pre-order thành công (transId: ${body.transId}, depositTransId: ${order.ma_giao_dich_momo || 'N/A'})`,
          at: new Date().toISOString(),
          momo: { type: 'PREORDER_SETTLE', transId: String(body.transId), amount: paidAmount },
        };

        await client.query(
          `UPDATE don_hang
           SET trang_thai_thanh_toan = $1,
               trang_thai_don_hang = $2,
               ma_giao_dich_momo = $3,
               tien_con_lai_phai_tra = 0,
               han_thanh_toan = NULL,
               han_tat_toan_pre_order = NULL,
               lich_su_trang_thai = lich_su_trang_thai || $4::jsonb,
               ngay_cap_nhat = NOW()
           WHERE ma_don_hang = $5`,
          [
            PAYMENT_STATUS.PAID,
            ORDER_STATUS.PENDING_CONFIRM,
            String(body.transId),
            JSON.stringify([entry]),
            order.ma_don_hang,
          ]
        );
        return;
      }

      // Thanh toán đơn mới hoặc đặt cọc Pre-order: chỉ áp dụng khi đang CHO_THANH_TOAN
      if (order.trang_thai_don_hang !== ORDER_STATUS.PENDING_PAYMENT) {
        return;
      }

      const isPreOrderDeposit =
        order.loai_don_hang === ORDER_TYPE.PRE_ORDER &&
        order.trang_thai_thanh_toan === PAYMENT_STATUS.UNPAID;

      if (isPreOrderDeposit) {
        if (paidAmount <= 0 || paidAmount > Math.round(Number(order.tong_thanh_toan || 0))) {
          console.warn(`[MoMo IPN] Số tiền đặt cọc không hợp lệ: ${paidAmount}`);
          return;
        }
      } else {
        const expectedFull = Math.round(Number(order.tong_thanh_toan || 0));
        if (paidAmount < expectedFull) {
          console.warn(`[MoMo IPN] Số tiền thanh toán không khớp: nhận ${paidAmount}, cần ${expectedFull}`);
          return;
        }
      }

      const nextPaymentStatus = isPreOrderDeposit ? PAYMENT_STATUS.DEPOSITED : PAYMENT_STATUS.PAID;
      const nextOrderStatus = isPreOrderDeposit ? ORDER_STATUS.DEPOSITED : ORDER_STATUS.PENDING_CONFIRM;
      const note = isPreOrderDeposit
        ? `MoMo IPN xác nhận đặt cọc Pre-order thành công (transId: ${body.transId})`
        : `MoMo IPN xác nhận thanh toán thành công (transId: ${body.transId})`;

      const entry = {
        status: nextOrderStatus,
        note,
        at: new Date().toISOString(),
        momo: {
          type: isPreOrderDeposit ? 'PREORDER_DEPOSIT' : 'FULL_PAYMENT',
          transId: String(body.transId),
          amount: paidAmount,
        },
      };

      await client.query(
        `UPDATE don_hang
         SET trang_thai_thanh_toan = $1,
             trang_thai_don_hang = $2,
             ma_giao_dich_momo = $3,
             tien_coc_da_tra = CASE WHEN $4 THEN $5 ELSE tien_coc_da_tra END,
             tien_con_lai_phai_tra = CASE WHEN $4 THEN GREATEST(0, tong_thanh_toan - $5) ELSE 0 END,
             han_thanh_toan = NULL,
             lich_su_trang_thai = lich_su_trang_thai || $6::jsonb,
             ngay_cap_nhat = NOW()
         WHERE ma_don_hang = $7`,
        [
          nextPaymentStatus,
          nextOrderStatus,
          String(body.transId),
          isPreOrderDeposit,
          paidAmount,
          JSON.stringify([entry]),
          order.ma_don_hang,
        ]
      );
    });

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/webhooks/shipping/:carrier — Nhận Webhook GHN / GHTK (Quy trình 2.5.9)
 * Có xác thực webhook secret & state guard (không hồi sinh đơn hủy / không reset ngày hoàn thành).
 */
router.post('/shipping/:carrier', async (req, res, next) => {
  try {
    const carrier = String(req.params.carrier || '').toUpperCase();
    if (!['GHN', 'GHTK'].includes(carrier)) {
      return sendError(res, 'Đơn vị vận chuyển không hợp lệ (chỉ hỗ trợ GHN hoặc GHTK).', 400);
    }

    if (!verifyShippingWebhookSecret(carrier, req)) {
      return sendError(res, 'Xác thực Webhook vận chuyển thất bại.', 401);
    }

    const { trackingCode, isDelivered, rawStatus } = normalizeWebhookStatus(carrier, req.body);
    if (!trackingCode) {
      return sendError(res, 'Thiếu mã vận đơn trong payload Webhook.', 400);
    }

    await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM don_hang WHERE ma_van_don_buu_cuc = $1 FOR UPDATE`,
        [trackingCode]
      );
      if (rows.length === 0) return;

      const order = rows[0];

      // Không cập nhật đơn đã hủy hoặc đã hoàn thành (tránh reset mốc 7 ngày đổi trả BR-07)
      if ([ORDER_STATUS.CANCELLED, ORDER_STATUS.COMPLETED].includes(order.trang_thai_don_hang)) {
        return;
      }

      const entry = {
        status: isDelivered ? ORDER_STATUS.COMPLETED : order.trang_thai_don_hang,
        note: `Webhook ${carrier}: ${rawStatus}`,
        at: new Date().toISOString(),
      };

      if (isDelivered && order.trang_thai_don_hang === ORDER_STATUS.SHIPPING) {
        await client.query(
          `UPDATE don_hang
           SET trang_thai_don_hang = $1,
               trang_thai_thanh_toan = $2,
               tien_con_lai_phai_tra = 0,
               ngay_hoan_thanh = NOW(),
               lich_su_trang_thai = lich_su_trang_thai || $3::jsonb,
               ngay_cap_nhat = NOW()
           WHERE ma_don_hang = $4`,
          [ORDER_STATUS.COMPLETED, PAYMENT_STATUS.PAID, JSON.stringify([entry]), order.ma_don_hang]
        );
      } else {
        await client.query(
          `UPDATE don_hang
           SET lich_su_trang_thai = lich_su_trang_thai || $1::jsonb,
               ngay_cap_nhat = NOW()
           WHERE ma_don_hang = $2`,
          [JSON.stringify([entry]), order.ma_don_hang]
        );
      }
    });

    return sendSuccess(res, { trackingCode, rawStatus }, 'Đã tiếp nhận Webhook vận chuyển.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
