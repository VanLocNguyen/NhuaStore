const axios = require('axios');

/**
 * Tính phí vận chuyển trực tiếp qua GHN hoặc GHTK API.
 */
async function calculateShippingFee({ carrier = 'GHN', toDistrictId, toWardCode, province, ward, weightGram = 800, insuranceValue = 0 }) {
  if (carrier === 'GHN') {
    const baseUrl = process.env.GHN_BASE_URL || 'https://dev-online-gateway.ghn.vn/shiip/public-api';
    if (!process.env.GHN_TOKEN || !process.env.GHN_SHOP_ID) {
      throw new Error('Thiếu cấu hình GHN_TOKEN hoặc GHN_SHOP_ID trong .env');
    }

    const { data } = await axios.post(
      `${baseUrl}/v2/shipping-order/fee`,
      {
        service_type_id: 2,
        from_district_id: Number(process.env.GHN_FROM_DISTRICT_ID || 1442),
        to_district_id: Number(toDistrictId),
        to_ward_code: String(toWardCode),
        weight: weightGram,
        insurance_value: Number(insuranceValue),
      },
      {
        headers: {
          Token: process.env.GHN_TOKEN,
          ShopId: process.env.GHN_SHOP_ID,
        },
        timeout: 10000,
      }
    );
    return { carrier: 'GHN', fee: data?.data?.total || 0, raw: data };
  }

  if (carrier === 'GHTK') {
    const baseUrl = process.env.GHTK_BASE_URL || 'https://services.giaohangtietkiem.vn';
    if (!process.env.GHTK_TOKEN) {
      throw new Error('Thiếu cấu hình GHTK_TOKEN trong .env');
    }

    const { data } = await axios.get(`${baseUrl}/services/shipment/fee`, {
      params: {
        pick_province: 'TP. Hồ Chí Minh',
        pick_district: 'Quận 1',
        province,
        district: ward,
        weight: weightGram,
        value: Number(insuranceValue),
      },
      headers: { Token: process.env.GHTK_TOKEN },
      timeout: 10000,
    });
    return { carrier: 'GHTK', fee: data?.fee?.fee || 0, raw: data };
  }

  throw new Error(`Đơn vị vận chuyển không hỗ trợ: ${carrier}`);
}

/**
 * Tạo vận đơn thực tế ở Bước 3 Quy trình 2.5.7 (Xử lý đơn hàng 4 bước).
 */
async function createShippingOrder({ carrier = 'GHN', order, items }) {
  if (carrier === 'GHN') {
    const baseUrl = process.env.GHN_BASE_URL || 'https://dev-online-gateway.ghn.vn/shiip/public-api';
    if (!process.env.GHN_TOKEN || !process.env.GHN_SHOP_ID) {
      throw new Error('Thiếu cấu hình GHN_TOKEN hoặc GHN_SHOP_ID trong .env');
    }

    const { data } = await axios.post(
      `${baseUrl}/v2/shipping-order/create`,
      {
        payment_type_id: order.phuong_thuc_thanh_toan === 'COD' ? 2 : 1,
        note: order.ghi_chu_don_hang || 'Hàng mô hình dễ móp hộp, xin nhẹ tay',
        required_note: 'CHOXEMHANGKHONGTHU',
        client_order_code: order.ma_hien_thi,
        to_name: order.ten_nguoi_nhan_snapshot,
        to_phone: order.sdt_nguoi_nhan_snapshot,
        to_address: order.dia_chi_giao_snapshot,
        to_ward_name: order.phuong_xa_snapshot,
        to_province_name: order.tinh_thanh_pho_snapshot,
        cod_amount: order.phuong_thuc_thanh_toan === 'COD' ? Number(order.tien_con_lai_phai_tra || order.tong_thanh_toan) : 0,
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
      },
      {
        headers: {
          Token: process.env.GHN_TOKEN,
          ShopId: process.env.GHN_SHOP_ID,
        },
        timeout: 15000,
      }
    );

    return {
      trackingCode: data?.data?.order_code,
      expectedDeliveryTime: data?.data?.expected_delivery_time,
      raw: data,
    };
  }

  if (carrier === 'GHTK') {
    const baseUrl = process.env.GHTK_BASE_URL || 'https://services.giaohangtietkiem.vn';
    if (!process.env.GHTK_TOKEN) {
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
          ward: order.phuong_xa_snapshot,
          hamlet: 'Khác',
          pick_money: order.phuong_thuc_thanh_toan === 'COD' ? Number(order.tien_con_lai_phai_tra || order.tong_thanh_toan) : 0,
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
 */
function normalizeWebhookStatus(carrier, payload) {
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

module.exports = {
  calculateShippingFee,
  createShippingOrder,
  normalizeWebhookStatus,
};
