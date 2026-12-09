/**
 * @fileoverview Tuyến đường (Routes) tiếp nhận Webhook / IPN từ bên thứ ba (MoMo, GHN, GHTK).
 * Mount tại `/api/webhooks`. Không dùng JWT người dùng mà xác thực bằng chữ ký HMAC / Webhook Secret.
 * Mọi cập nhật trạng thái đơn hàng đều dùng transaction + row-level lock (`FOR UPDATE`) và state guard
 * để đảm bảo idempotency và không hồi sinh đơn hàng đã hủy.
 */

const express = require('express');
const db = require('../config/db');
const { ORDER_STATUS, PAYMENT_STATUS, ORDER_TYPE } = require('../config/constants');
const { verifyIpnSignature } = require('../services/momo.service');
const { normalizeWebhookStatus, verifyShippingWebhookSecret } = require('../services/shipping.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();

/**
 * POST /api/webhooks/momo
 * Tiếp nhận IPN (Instant Payment Notification) từ cổng thanh toán MoMo cho 3 luồng:
 * 1) Thanh toán toàn bộ đơn hàng thường, 2) Đặt cọc Pre-order, 3) Tất toán phần còn lại Pre-order.
 * Không dùng JWT; xác thực bằng chữ ký HMAC (`verifyIpnSignature`).
 * Luôn trả về HTTP 204 theo đặc tả MoMo sau khi xử lý thành công hoặc bỏ qua an toàn.
 */
router.post('/momo', async (req, res, next) => {
  try {
    const body = req.body || {};
    // Bước 1: Xác thực chữ ký IPN từ MoMo để chống giả mạo request
    if (!verifyIpnSignature(body)) {
      return sendError(res, 'Chữ ký IPN MoMo không hợp lệ.', 400);
    }

    // Chỉ xử lý ghi nhận thanh toán khi resultCode === 0 (giao dịch thành công)
    if (Number(body.resultCode) !== 0) {
      return sendSuccess(res, null, 'Giao dịch MoMo chưa thành công.');
    }

    // Bước 2: Giải mã extraData (Base64 JSON) và tách mã hiển thị gốc từ orderId của MoMo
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

    // Bước 3: Khóa dòng đơn hàng trong transaction để cập nhật trạng thái an toàn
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

      // Nhánh A: Tất toán phần tiền còn lại của đơn Pre-order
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

        // Cập nhật đơn sang DA_THANH_TOAN + CHO_XAC_NHAN và xóa hạn thanh toán/tất toán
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

      // Nhánh B: Thanh toán đơn mới hoặc đặt cọc Pre-order: chỉ áp dụng khi đang CHO_THANH_TOAN
      if (order.trang_thai_don_hang !== ORDER_STATUS.PENDING_PAYMENT) {
        return;
      }

      const isPreOrderDeposit =
        order.loai_don_hang === ORDER_TYPE.PRE_ORDER &&
        order.trang_thai_thanh_toan === PAYMENT_STATUS.UNPAID;

      // Đối chiếu số tiền MoMo báo về với số tiền kỳ vọng của đơn hàng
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

      // Xác định trạng thái kế tiếp và ghi nhật ký lịch sử giao dịch MoMo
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
 * POST /api/webhooks/shipping/:carrier
 * Tiếp nhận Webhook cập nhật hành trình giao hàng từ GHN hoặc GHTK (Quy trình 2.5.9).
 * Không dùng JWT; xác thực bằng secret riêng của từng hãng (`verifyShippingWebhookSecret`).
 * Khi giao thành công (`isDelivered`) trên đơn đang giao (`DANG_GIAO`), tự động chuyển đơn sang
 * `HOAN_THANH`, đánh dấu đã thanh toán và ghi nhận mốc `ngay_hoan_thanh` (phục vụ BR-07 đổi trả 7 ngày).
 */
router.post('/shipping/:carrier', async (req, res, next) => {
  try {
    // Bước 1: Kiểm tra hãng vận chuyển hợp lệ và xác thực Webhook secret
    const carrier = String(req.params.carrier || '').toUpperCase();
    if (!['GHN', 'GHTK'].includes(carrier)) {
      return sendError(res, 'Đơn vị vận chuyển không hợp lệ (chỉ hỗ trợ GHN hoặc GHTK).', 400);
    }

    if (!verifyShippingWebhookSecret(carrier, req)) {
      return sendError(res, 'Xác thực Webhook vận chuyển thất bại.', 401);
    }

    // Bước 2: Chuẩn hóa mã vận đơn và trạng thái giao hàng từ payload riêng của GHN/GHTK
    const { trackingCode, isDelivered, rawStatus } = normalizeWebhookStatus(carrier, req.body);
    if (!trackingCode) {
      return sendError(res, 'Thiếu mã vận đơn trong payload Webhook.', 400);
    }

    // Bước 3: Khóa đơn hàng theo mã vận đơn và cập nhật trạng thái / nhật ký hành trình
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

      // Chỉ chốt hoàn thành đơn khi webhook báo đã giao và đơn đang ở trạng thái DANG_GIAO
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
        // Các trạng thái trung gian: chỉ nối thêm bản ghi vào lịch sử trạng thái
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
