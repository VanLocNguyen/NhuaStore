/**
 * Dịch vụ tích hợp các đơn vị vận chuyển GHN (Giao Hàng Nhanh) và GHTK (Giao Hàng Tiết Kiệm).
 * Cung cấp các chức năng tính phí vận chuyển, tạo vận đơn thực tế, chuẩn hóa trạng thái webhook
 * và xác thực khóa bí mật webhook vận chuyển.
 */
const axios = require('axios');

// Phí giao hàng mặc định (VNĐ) khi chưa cấu hình API hãng vận chuyển hoặc gọi API lỗi
const DEFAULT_SHIPPING_FEE_VND = 30000;

/**
 * Kiểm tra xem một giá trị khóa bí mật/token trong biến môi trường đã được cấu hình thực sự chưa
 * (khác rỗng và không bắt đầu bằng tiền tố mẫu `your_`).
 *
 * @param {string|undefined} val - Giá trị biến môi trường cần kiểm tra.
 * @returns {boolean} `true` nếu giá trị hợp lệ.
 */
function isConfiguredSecret(val) {
  return Boolean(val && !String(val).startsWith('your_'));
}

/**
 * Tính phí vận chuyển trực tiếp qua GHN hoặc GHTK API (có fallback 30.000đ khi chưa cấu hình API/mã địa giới).
 *
 * @param {object} params - Thông số tính phí giao hàng.
 * @param {string} [params.carrier='GHN'] - Mã đơn vị vận chuyển (`GHN` hoặc `GHTK`).
 * @param {number|string} [params.toDistrictId] - Mã quận/huyện nhận hàng theo chuẩn GHN.
 * @param {string} [params.toWardCode] - Mã phường/xã nhận hàng theo chuẩn GHN.
 * @param {string} [params.province] - Tên tỉnh/thành phố nhận hàng (dùng cho GHTK).
 * @param {string} [params.ward] - Tên quận/phường nhận hàng (dùng cho GHTK).
 * @param {number} [params.weightGram=800] - Khối lượng ước tính của kiện hàng (gram).
 * @param {number} [params.insuranceValue=0] - Giá trị khai giá bảo hiểm hàng hóa (VNĐ).
 * @returns {Promise<{carrier: string, fee: number, estimated?: boolean, note?: string, raw?: any}>}
 */
async function calculateShippingFee({
  carrier = 'GHN',
  toDistrictId,
  toWardCode,
  province,
  ward,
  weightGram = 800,
  insuranceValue = 0,
}) {
  const normalizedCarrier = String(carrier || 'GHN').toUpperCase();

  // Nhánh tính phí cho Giao Hàng Nhanh (GHN)
  if (normalizedCarrier === 'GHN') {
    const baseUrl = process.env.GHN_BASE_URL || 'https://dev-online-gateway.ghn.vn/shiip/public-api';
    const hasCreds = isConfiguredSecret(process.env.GHN_TOKEN) && isConfiguredSecret(process.env.GHN_SHOP_ID);
    const hasGeoIds = Number(toDistrictId) > 0 && Boolean(toWardCode && String(toWardCode).trim());

    if (!hasCreds || !hasGeoIds) {
      return {
        carrier: 'GHN',
        fee: DEFAULT_SHIPPING_FEE_VND,
        estimated: true,
        note: 'Phí tiêu chuẩn (chưa cấu hình mã quận/phường GHN hoặc khóa API GHN).',
      };
    }

    try {
      const { data } = await axios.post(
        `${baseUrl}/v2/shipping-order/fee`,
        {
          service_type_id: 2,
          from_district_id: Number(process.env.GHN_FROM_DISTRICT_ID || 1442),
          to_district_id: Number(toDistrictId),
          to_ward_code: String(toWardCode).trim(),
          weight: Math.max(200, Number(weightGram) || 800),
          insurance_value: Math.max(0, Number(insuranceValue) || 0),
        },
        {
          headers: {
            Token: process.env.GHN_TOKEN,
            ShopId: process.env.GHN_SHOP_ID,
          },
          timeout: 10000,
        }
      );
      return { carrier: 'GHN', fee: Number(data?.data?.total) || DEFAULT_SHIPPING_FEE_VND, raw: data };
    } catch (err) {
      console.warn('[GHN Fee Fallback]', err.message);
      return { carrier: 'GHN', fee: DEFAULT_SHIPPING_FEE_VND, estimated: true };
    }
  }

  // Nhánh tính phí cho Giao Hàng Tiết Kiệm (GHTK)
  if (normalizedCarrier === 'GHTK') {
    const baseUrl = process.env.GHTK_BASE_URL || 'https://services.giaohangtietkiem.vn';
    if (!isConfiguredSecret(process.env.GHTK_TOKEN) || !province || !ward) {
      return {
        carrier: 'GHTK',
        fee: DEFAULT_SHIPPING_FEE_VND,
        estimated: true,
        note: 'Phí tiêu chuẩn (chưa cấu hình khóa API GHTK).',
      };
    }

    try {
      const { data } = await axios.get(`${baseUrl}/services/shipment/fee`, {
        params: {
          pick_province: 'TP. Hồ Chí Minh',
          pick_district: 'Quận 1',
          province,
          district: ward,
          weight: Math.max(200, Number(weightGram) || 800),
          value: Math.max(0, Number(insuranceValue) || 0),
        },
        headers: { Token: process.env.GHTK_TOKEN },
        timeout: 10000,
      });
      return { carrier: 'GHTK', fee: Number(data?.fee?.fee) || DEFAULT_SHIPPING_FEE_VND, raw: data };
    } catch (err) {
      console.warn('[GHTK Fee Fallback]', err.message);
      return { carrier: 'GHTK', fee: DEFAULT_SHIPPING_FEE_VND, estimated: true };
    }
  }

  throw new Error(`Đơn vị vận chuyển không hỗ trợ: ${carrier}`);
}

/**
 * Tạo vận đơn thực tế ở Bước 3 Quy trình 2.5.7 (Xử lý đơn hàng 4 bước).
 *
 * @param {object} params - Dữ liệu tạo vận đơn.
 * @param {string} [params.carrier='GHN'] - Đơn vị vận chuyển (`GHN` hoặc `GHTK`).
 * @param {object} params.order - Bản ghi đơn hàng (chứa snapshot người nhận, địa chỉ, số tiền thu hộ).
 * @param {Array<object>} params.items - Danh sách sản phẩm trong đơn hàng.
 * @param {object|null} [params.address=null] - Bản ghi địa chỉ gốc (chứa mã quận/phường GHN nếu có).
 * @returns {Promise<{trackingCode: string, expectedDeliveryTime: string, raw: any}>}
 */
async function createShippingOrder({ carrier = 'GHN', order, items, address = null }) {
  const normalizedCarrier = String(carrier || 'GHN').toUpperCase();

  // Nhánh tạo vận đơn qua API GHN
  if (normalizedCarrier === 'GHN') {
    const baseUrl = process.env.GHN_BASE_URL || 'https://dev-online-gateway.ghn.vn/shiip/public-api';
    if (!isConfiguredSecret(process.env.GHN_TOKEN) || !isConfiguredSecret(process.env.GHN_SHOP_ID)) {
      throw new Error('Thiếu cấu hình GHN_TOKEN hoặc GHN_SHOP_ID trong .env');
    }

    const payload = {
      payment_type_id: order.phuong_thuc_thanh_toan === 'COD' ? 2 : 1,
      note: order.ghi_chu_don_hang || 'Hàng mô hình dễ móp hộp, xin nhẹ tay',
      required_note: 'CHOXEMHANGKHONGTHU',
      client_order_code: order.ma_hien_thi,
      to_name: order.ten_nguoi_nhan_snapshot,
      to_phone: order.sdt_nguoi_nhan_snapshot,
      to_address: order.dia_chi_giao_snapshot,
      to_ward_name: order.phuong_xa_snapshot,
      to_district_name: order.phuong_xa_snapshot,
      to_province_name: order.tinh_thanh_pho_snapshot,
      // Chỉ thu hộ COD đối với đơn thanh toán khi nhận hàng
      cod_amount:
        order.phuong_thuc_thanh_toan === 'COD'
          ? Number(order.tien_con_lai_phai_tra || order.tong_thanh_toan)
          : 0,
      weight: Math.max(500, items.reduce((sum, it) => sum + it.so_luong * 500, 0)),
      length: 30,
      width: 20,
      height: 15,
      service_type_id: 2,
      items: items.map((it) => ({
        name: it.ten_san_pham,
        quantity: it.so_luong,
        price: Number(it.don_gia_snapshot),
      })),
    };

    // Bổ sung mã địa giới hành chính chuẩn GHN nếu địa chỉ khách có lưu sẵn
    if (address?.ma_quan_ghn) payload.to_district_id = Number(address.ma_quan_ghn);
    if (address?.ma_phuong_ghn) payload.to_ward_code = String(address.ma_phuong_ghn);

    const { data } = await axios.post(`${baseUrl}/v2/shipping-order/create`, payload, {
      headers: {
        Token: process.env.GHN_TOKEN,
        ShopId: process.env.GHN_SHOP_ID,
      },
      timeout: 15000,
    });

    return {
      trackingCode: data?.data?.order_code,
      expectedDeliveryTime: data?.data?.expected_delivery_time,
      raw: data,
    };
  }

  // Nhánh tạo vận đơn qua API GHTK
  if (normalizedCarrier === 'GHTK') {
    const baseUrl = process.env.GHTK_BASE_URL || 'https://services.giaohangtietkiem.vn';
    if (!isConfiguredSecret(process.env.GHTK_TOKEN)) {
      throw new Error('Thiếu cấu hình GHTK_TOKEN trong .env');
    }

    const { data } = await axios.post(
      `${baseUrl}/services/shipment/order`,
      {
        products: items.map((it) => ({
          name: it.ten_san_pham,
          weight: 0.5,
          quantity: it.so_luong,
        })),
        order: {
          id: order.ma_hien_thi,
          pick_name: 'Nhựa Store',
          pick_address: 'Kho Nhựa Store',
          pick_province: 'TP. Hồ Chí Minh',
          pick_district: 'Quận 1',
          pick_tel: '0900000000',
          tel: order.sdt_nguoi_nhan_snapshot,
          name: order.ten_nguoi_nhan_snapshot,
          address: order.dia_chi_giao_snapshot,
          province: order.tinh_thanh_pho_snapshot,
          district: order.phuong_xa_snapshot,
          ward: order.phuong_xa_snapshot,
          hamlet: 'Khác',
          pick_money:
            order.phuong_thuc_thanh_toan === 'COD'
              ? Number(order.tien_con_lai_phai_tra || order.tong_thanh_toan)
              : 0,
          value: Number(order.tong_tien_hang),
        },
      },
      { headers: { Token: process.env.GHTK_TOKEN }, timeout: 15000 }
    );

    return {
      trackingCode: data?.order?.label,
      expectedDeliveryTime: data?.order?.estimated_deliver_time,
      raw: data,
    };
  }

  throw new Error(`Đơn vị vận chuyển không hỗ trợ: ${carrier}`);
}

/**
 * Chuẩn hóa trạng thái Webhook từ GHN / GHTK về trạng thái chuẩn Nhựa Store.
 *
 * @param {string} carrier - Tên đơn vị vận chuyển (`GHN` hoặc `GHTK`).
 * @param {object} [payload={}] - Dữ liệu webhook nhận được từ đơn vị vận chuyển.
 * @returns {{trackingCode: string|null, isDelivered: boolean, rawStatus: string}}
 */
function normalizeWebhookStatus(carrier, payload = {}) {
  if (carrier === 'GHN') {
    const status = String(payload.Status || payload.status || '').toLowerCase();
    return {
      trackingCode: payload.OrderCode || payload.order_code,
      isDelivered: status === 'delivered',
      rawStatus: status,
    };
  }
  if (carrier === 'GHTK') {
    const statusId = Number(payload.status_id);
    return {
      trackingCode: payload.label_id,
      isDelivered: statusId === 5 || statusId === 6, // 5: Đã giao hàng / chưa đối soát, 6: Đã đối soát
      rawStatus: String(statusId),
    };
  }
  return { trackingCode: null, isDelivered: false, rawStatus: 'unknown' };
}

/**
 * Xác thực khóa bí mật webhook của đơn vị vận chuyển GHN hoặc GHTK từ header/query của request.
 * Ở môi trường production bắt buộc phải cấu hình biến secret; môi trường dev cho phép bỏ qua nếu chưa cấu hình.
 *
 * @param {string} carrier - Đơn vị vận chuyển (`GHN` hoặc `GHTK`).
 * @param {import('express').Request} req - Đối tượng request webhook gửi tới server.
 * @returns {boolean} `true` nếu webhook hợp lệ được phép xử lý.
 */
function verifyShippingWebhookSecret(carrier, req) {
  const expected =
    carrier === 'GHN' ? process.env.GHN_WEBHOOK_SECRET : carrier === 'GHTK' ? process.env.GHTK_WEBHOOK_SECRET : null;

  if (!isConfiguredSecret(expected)) {
    // Trong production bắt buộc phải cấu hình webhook secret
    return process.env.NODE_ENV !== 'production';
  }

  // Hỗ trợ nhận secret qua nhiều vị trí chuẩn (custom header, query param hoặc Bearer token)
  const provided =
    req.headers['x-webhook-secret'] ||
    req.headers['x-ghn-signature'] ||
    req.headers['x-ghtk-signature'] ||
    req.query?.secret ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  return Boolean(provided && String(provided) === String(expected));
}

module.exports = {
  DEFAULT_SHIPPING_FEE_VND,
  calculateShippingFee,
  createShippingOrder,
  normalizeWebhookStatus,
  verifyShippingWebhookSecret,
};
