const express = require('express');
const db = require('../config/db');
const { ORDER_STATUS, PAYMENT_STATUS, ORDER_TYPE } = require('../config/constants');
const { verifyIpnSignature } = require('../services/momo.service');
const { normalizeWebhookStatus } = require('../services/shipping.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * POST /api/webhooks/momo — Nhận IPN từ MoMo (Thanh toán đơn thường, Đặt cọc Pre-order & Tất toán Pre-order)
 */
router.post('/momo', async (req, res, next) => {
  try {
    const body = req.body;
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

    const baseDisplayCode = String(body.orderId || '').replace(/-SETTLE$/, '');

    await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM don_hang WHERE ma_hien_thi = $1 FOR UPDATE`,
        [baseDisplayCode]
      );
      if (rows.length === 0) return;

      const order = rows[0];
      const isSettle = extra.type === 'PREORDER_SETTLE' || String(body.orderId).endsWith('-SETTLE');
      const isPreOrderDeposit =
        !isSettle &&
        order.loai_don_hang === ORDER_TYPE.PRE_ORDER &&
        order.trang_thai_thanh_toan === PAYMENT_STATUS.UNPAID;

      let nextPaymentStatus = PAYMENT_STATUS.PAID;
      let nextOrderStatus = ORDER_STATUS.PENDING_CONFIRM;
      let note = `MoMo IPN xác nhận thanh toán thành công (transId: ${body.transId})`;

      if (isPreOrderDeposit) {
        nextPaymentStatus = PAYMENT_STATUS.DEPOSITED;
        nextOrderStatus = ORDER_STATUS.DEPOSITED;
        note = `MoMo IPN xác nhận đặt cọc Pre-order thành công (transId: ${body.transId})`;
      } else if (isSettle) {
        nextPaymentStatus = PAYMENT_STATUS.PAID;
        nextOrderStatus = ORDER_STATUS.PENDING_CONFIRM;
        note = `MoMo IPN xác nhận tất toán Pre-order thành công — chuyển thành đơn hàng chuẩn giao vận (transId: ${body.transId})`;
      }

      const entry = { status: nextOrderStatus, note, at: new Date().toISOString() };

      await client.query(
        `UPDATE don_hang
         SET trang_thai_thanh_toan = $1,
             trang_thai_don_hang = $2,
             ma_giao_dich_momo = $3,
             tien_coc_da_tra = CASE WHEN $4 THEN $5 ELSE tien_coc_da_tra END,
             tien_con_lai_phai_tra = CASE WHEN $4 THEN GREATEST(0, tong_thanh_toan - $5) ELSE 0 END,
             han_thanh_toan = NULL,
             han_tat_toan_pre_order = CASE WHEN $6 THEN NULL ELSE han_tat_toan_pre_order END,
             lich_su_trang_thai = lich_su_trang_thai || $7::jsonb,
             ngay_cap_nhat = NOW()
         WHERE ma_don_hang = $8`,
        [
          nextPaymentStatus,
          nextOrderStatus,
          String(body.transId),
          isPreOrderDeposit,
          Number(body.amount),
          isSettle,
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
 */
router.post('/shipping/:carrier', async (req, res, next) => {
  try {
    const carrier = String(req.params.carrier || '').toUpperCase();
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
      const entry = {
        status: isDelivered ? ORDER_STATUS.COMPLETED : order.trang_thai_don_hang,
        note: `Webhook ${carrier}: ${rawStatus}`,
        at: new Date().toISOString(),
      };

      if (isDelivered) {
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
