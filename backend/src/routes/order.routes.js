/**
 * @file order.routes.js
 * @description Định nghĩa toàn bộ API đơn hàng dành cho khách hàng (yêu cầu đăng nhập):
 * - Xem lịch sử đơn hàng & danh sách yêu cầu đổi trả
 * - Tính phí vận chuyển thực tế qua GHN / GHTK
 * - Đặt hàng (Checkout) cho cả Giỏ hàng (CART) và Mua ngay (BUY_NOW), tự động tách đơn hàng có sẵn và Pre-order
 * - Thanh toán lại MoMo (retry), tất toán Pre-order, hủy đơn (hoàn tồn, hoàn voucher, hoàn tiền MoMo)
 * - Gửi yêu cầu đổi trả / hoàn tiền kèm ảnh part lỗi và Video Unboxing
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const {
  ORDER_STATUS,
  PAYMENT_STATUS,
  ORDER_TYPE,
  RULES,
} = require('../config/constants');
const { requireAuth } = require('../middlewares/auth.middleware');
const { uploadReturnMedia, cleanupUploadedFiles } = require('../middlewares/upload.middleware');
const { verifyUserOtp } = require('./auth.routes');
const { createPayment, refundPayment } = require('../services/momo.service');
const { calculateShippingFee, DEFAULT_SHIPPING_FEE_VND } = require('../services/shipping.service');
const { sendSuccess, sendError } = require('../utils/response');

const router = express.Router();
// Toàn bộ endpoint trong router này đều bắt buộc khách hàng đã xác thực JWT
router.use(requireAuth);

// Bảng ánh xạ thứ bậc hạng thành viên để so sánh điều kiện áp dụng mã giảm giá (voucher)
const TIER_RANK = {
  TAT_CA: 0,
  NEWBIE: 0,
  ME_NHUA: 1,
  NGHIEN_NHUA: 2,
  TRUM_NHUA: 3,
};

/**
 * Sinh mã hiển thị thân thiện cho đơn hàng theo định dạng `<PREFIX>-YYYYMMDD-<6 số ngẫu nhiên>`.
 *
 * @param {string} [prefix='NS'] - Tiền tố mã đơn ('NS' cho đơn hàng sẵn, 'PO' cho đơn Pre-order).
 * @returns {string} Mã hiển thị duy nhất để hiển thị cho khách và gửi sang cổng thanh toán.
 */
function generateOrderDisplayCode(prefix = 'NS') {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${ymd}-${rand}`;
}

/**
 * Xác định đơn giá áp dụng thực tế cho một sản phẩm tại thời điểm đặt hàng.
 * Ưu tiên áp dụng giá Flash Sale nếu chương trình đang trong khung giờ hiệu lực và còn đủ suất.
 *
 * @param {object} sp - Bản ghi sản phẩm lấy từ bảng `san_pham`.
 * @param {number} qty - Số lượng khách đặt mua.
 * @returns {{ unitPrice: number, isFlashSale: boolean }} Đơn giá hiệu lực và cờ đánh dấu có áp Flash Sale hay không.
 */
function getEffectiveUnitPrice(sp, qty) {
  const now = new Date();
  const isFlashSale =
    sp.gia_flash_sale !== null &&
    sp.flash_sale_bat_dau &&
    sp.flash_sale_ket_thuc &&
    new Date(sp.flash_sale_bat_dau) <= now &&
    new Date(sp.flash_sale_ket_thuc) >= now &&
    Number(sp.flash_sale_so_luong || 0) >= qty;

  return {
    unitPrice: isFlashSale ? Number(sp.gia_flash_sale) : Number(sp.gia_khuyen_mai),
    isFlashSale,
  };
}

/**
 * Tính số tiền được giảm từ mã giảm giá (voucher) dựa trên loại ưu đãi.
 * Hỗ trợ 3 loại: giảm theo phần trăm (`PHAN_TRAM`), giảm tiền cố định (`SO_TIEN_CO_DINH`), miễn/giảm phí ship (`FREESHIP`).
 *
 * @param {object|null} voucher - Bản ghi voucher từ bảng `ma_giam_gia`.
 * @param {number} subtotal - Tổng tiền hàng của nhóm đơn.
 * @param {number} shippingFee - Phí vận chuyển của nhóm đơn.
 * @returns {number} Số tiền giảm giá (VNĐ), không vượt quá tiền hàng hoặc phí vận chuyển tương ứng.
 */
function computeDiscount(voucher, subtotal, shippingFee) {
  if (!voucher) return 0;
  const val = Number(voucher.gia_tri_giam || 0);
  if (voucher.loai_giam_gia === 'PHAN_TRAM') {
    return Math.min(subtotal, Math.round((subtotal * val) / 100));
  }
  if (voucher.loai_giam_gia === 'SO_TIEN_CO_DINH') {
    return Math.min(subtotal, val);
  }
  if (voucher.loai_giam_gia === 'FREESHIP') {
    return Math.min(shippingFee, val);
  }
  return 0;
}

/**
 * GET /api/orders/me — Lấy danh sách đơn hàng của người dùng hiện tại kèm chi tiết sản phẩm và ảnh đại diện.
 * - Yêu cầu đăng nhập (requireAuth).
 * - Trả về mảng đơn hàng sắp xếp mới nhất trước, mỗi đơn có mảng `chi_tiet`.
 */
router.get('/me', async (req, res, next) => {
  try {
    // Truy vấn danh sách đơn hàng thuộc người dùng đang đăng nhập
    const { rows: orders } = await db.query(
      `SELECT * FROM don_hang WHERE ma_nguoi_dung = $1 ORDER BY ngay_tao DESC`,
      [req.user.ma_nguoi_dung]
    );

    if (orders.length === 0) {
      return sendSuccess(res, [], 'Lấy danh sách đơn hàng thành công.');
    }

    // Truy vấn gom toàn bộ chi tiết sản phẩm của các đơn hàng trong 1 câu SQL để tránh N+1 query
    const orderIds = orders.map((o) => o.ma_don_hang);
    const { rows: details } = await db.query(
      `SELECT ctdh.*, sp.ten_san_pham, sp.duong_dan_slug, sp.tien_do_pre_order,
              (SELECT ha.duong_dan_anh FROM hinh_anh_san_pham ha
               WHERE ha.ma_san_pham = sp.ma_san_pham
               ORDER BY ha.la_anh_chinh DESC LIMIT 1) AS anh_chinh
       FROM chi_tiet_don_hang ctdh
       JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
       WHERE ctdh.ma_don_hang = ANY($1::varchar[])`,
      [orderIds]
    );

    // Nhóm danh sách chi tiết theo ma_don_hang rồi ghép vào từng đơn hàng tương ứng
    const byOrder = details.reduce((acc, d) => {
      if (!acc[d.ma_don_hang]) acc[d.ma_don_hang] = [];
      acc[d.ma_don_hang].push(d);
      return acc;
    }, {});

    const merged = orders.map((o) => ({
      ...o,
      chi_tiet: byOrder[o.ma_don_hang] || [],
    }));

    return sendSuccess(res, merged, 'Lấy danh sách đơn hàng thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders/returns/me — Lấy danh sách các phiếu yêu cầu đổi trả của khách hàng hiện tại.
 * - Yêu cầu đăng nhập (requireAuth).
 * - Join thêm `ma_hien_thi` và `tong_thanh_toan` từ bảng `don_hang`.
 */
router.get('/returns/me', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT yc.*, dh.ma_hien_thi, dh.tong_thanh_toan
       FROM yeu_cau_doi_tra yc
       JOIN don_hang dh ON dh.ma_don_hang = yc.ma_don_hang
       WHERE yc.ma_nguoi_dung = $1
       ORDER BY yc.ngay_yeu_cau DESC`,
      [req.user.ma_nguoi_dung]
    );
    return sendSuccess(res, rows, 'Lấy danh sách yêu cầu đổi trả thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/shipping-fee — Tính phí vận chuyển dự kiến qua dịch vụ GHN / GHTK.
 * - Yêu cầu đăng nhập (requireAuth).
 * - Kiểm tra địa chỉ thuộc quyền sở hữu của người dùng và tính cước dựa trên khối lượng ước tính (500g/hộp) & giá trị bảo hiểm.
 */
router.post('/shipping-fee', async (req, res, next) => {
  try {
    const { ma_dia_chi, don_vi_van_chuyen = 'GHN', tong_tien_hang = 0, tong_so_luong = 1 } = req.body;
    const carrier = String(don_vi_van_chuyen || 'GHN').toUpperCase();
    if (!['GHN', 'GHTK'].includes(carrier)) {
      return sendError(res, 'Đơn vị vận chuyển chỉ hỗ trợ GHN hoặc GHTK.', 400);
    }

    // Xác thực địa chỉ giao hàng tồn tại và thuộc người dùng hiện tại
    const { rows } = await db.query(
      `SELECT * FROM dia_chi_giao_hang WHERE ma_dia_chi = $1 AND ma_nguoi_dung = $2 AND da_xoa = false`,
      [ma_dia_chi, req.user.ma_nguoi_dung]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy địa chỉ giao hàng.', 404);

    const addr = rows[0];
    // Gọi service tính phí vận chuyển theo mã quận/phường GHN hoặc tỉnh/phường GHTK
    const result = await calculateShippingFee({
      carrier,
      toDistrictId: addr.ma_quan_ghn,
      toWardCode: addr.ma_phuong_ghn,
      province: addr.tinh_thanh_pho,
      ward: addr.phuong_xa,
      weightGram: Math.max(500, Number(tong_so_luong || 1) * 500),
      insuranceValue: Number(tong_tien_hang || 0),
    });

    return sendSuccess(res, result, 'Tính phí vận chuyển thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/checkout — Quy trình 2.5.3 & 2.5.4
 * - Hỗ trợ độc lập: mode = 'CART' hoặc 'BUY_NOW' (không ảnh hưởng giỏ hàng)
 * - Tự động tách đơn IN_STOCK và đơn PRE_ORDER
 * - Khóa dòng SELECT ... FOR UPDATE, trừ tồn khả dụng / slot cọc, lưu snapshot giá & địa chỉ
 * - Tính phí vận chuyển phía máy chủ (không tin phí từ client)
 * - Rule COD > 3.000.000đ bắt buộc xác thực OTP
 * - Thanh toán MoMo API v2 trả về payUrl
 */
router.post('/checkout', async (req, res, next) => {
  try {
    const {
      mode = 'CART',
      items: buyNowItems = [],
      selected_product_ids = [],
      ma_dia_chi_giao,
      don_vi_van_chuyen = 'GHN',
      phuong_thuc_thanh_toan = 'COD',
      ma_code_voucher,
      ghi_chu_don_hang = '',
      otp_code,
    } = req.body;
    const selectedProductIds = Array.isArray(selected_product_ids)
      ? selected_product_ids.map((id) => String(id || '').trim()).filter(Boolean)
      : [];

    const carrier = String(don_vi_van_chuyen || 'GHN').toUpperCase();
    if (!ma_dia_chi_giao) {
      return sendError(res, 'Vui lòng chọn địa chỉ giao hàng.', 400);
    }
    if (!['GHN', 'GHTK'].includes(carrier)) {
      return sendError(res, 'Đơn vị vận chuyển chỉ hỗ trợ GHN hoặc GHTK.', 400);
    }
    if (!['COD', 'MOMO'].includes(phuong_thuc_thanh_toan)) {
      return sendError(res, 'Phương thức thanh toán chỉ hỗ trợ COD hoặc MOMO.', 400);
    }

    // Lấy địa chỉ & ước tính trọng lượng/giá trị hàng để tính phí ship server-side khớp với /shipping-fee
    const addrLookup = await db.query(
      `SELECT * FROM dia_chi_giao_hang WHERE ma_dia_chi = $1 AND ma_nguoi_dung = $2 AND da_xoa = false`,
      [ma_dia_chi_giao, req.user.ma_nguoi_dung]
    );
    if (addrLookup.rows.length === 0) {
      return sendError(res, 'Địa chỉ giao hàng không tồn tại.', 404);
    }
    const address = addrLookup.rows[0];

    let estTotalQty = 1;
    let estGoodsValue = 0;
    // Ước tính tổng số lượng & tổng giá trị hàng trước khi mở transaction để gọi API tính phí ship bên ngoài DB
    try {
      if (mode === 'BUY_NOW' && Array.isArray(buyNowItems) && buyNowItems.length > 0) {
        const ids = buyNowItems.map((it) => it?.ma_san_pham).filter(Boolean);
        estTotalQty = buyNowItems.reduce((s, it) => s + Math.max(1, Number(it?.so_luong || 1)), 0);
        if (ids.length > 0) {
          const { rows: spPrices } = await db.query(
            `SELECT ma_san_pham, gia_khuyen_mai FROM san_pham WHERE ma_san_pham = ANY($1::varchar[])`,
            [ids]
          );
          const priceMap = new Map(spPrices.map((r) => [r.ma_san_pham, Number(r.gia_khuyen_mai || 0)]));
          estGoodsValue = buyNowItems.reduce(
            (s, it) => s + (priceMap.get(it?.ma_san_pham) || 0) * Math.max(1, Number(it?.so_luong || 1)),
            0
          );
        }
      } else {
        const cartEstQuery = selectedProductIds.length > 0
          ? `SELECT COALESCE(SUM(gh.so_luong), 1)::int AS total_qty,
                    COALESCE(SUM(gh.so_luong * sp.gia_khuyen_mai), 0)::numeric AS total_goods
             FROM gio_hang gh
             JOIN san_pham sp ON sp.ma_san_pham = gh.ma_san_pham
             WHERE gh.ma_nguoi_dung = $1 AND gh.ma_san_pham = ANY($2::varchar[])`
          : `SELECT COALESCE(SUM(gh.so_luong), 1)::int AS total_qty,
                    COALESCE(SUM(gh.so_luong * sp.gia_khuyen_mai), 0)::numeric AS total_goods
             FROM gio_hang gh
             JOIN san_pham sp ON sp.ma_san_pham = gh.ma_san_pham
             WHERE gh.ma_nguoi_dung = $1`;
        const cartEstParams = selectedProductIds.length > 0
          ? [req.user.ma_nguoi_dung, selectedProductIds]
          : [req.user.ma_nguoi_dung];
        const { rows: cartEst } = await db.query(cartEstQuery, cartEstParams);
        estTotalQty = Math.max(1, Number(cartEst[0]?.total_qty || 1));
        estGoodsValue = Number(cartEst[0]?.total_goods || 0);
      }
    } catch {
      estTotalQty = 1;
      estGoodsValue = 0;
    }

    // Gọi API vận chuyển GHN/GHTK phía server; fallback về phí mặc định nếu API bên thứ 3 lỗi
    let serverShippingFee = DEFAULT_SHIPPING_FEE_VND;
    try {
      const feeRes = await calculateShippingFee({
        carrier,
        toDistrictId: address.ma_quan_ghn,
        toWardCode: address.ma_phuong_ghn,
        province: address.tinh_thanh_pho,
        ward: address.phuong_xa,
        weightGram: Math.max(500, estTotalQty * 500),
        insuranceValue: estGoodsValue,
      });
      serverShippingFee = Math.max(0, Math.round(Number(feeRes.fee) || DEFAULT_SHIPPING_FEE_VND));
    } catch {
      serverShippingFee = DEFAULT_SHIPPING_FEE_VND;
    }

    // Mở transaction đảm bảo toàn vẹn: kiểm tra tồn kho, áp voucher, trừ tồn/slot và tạo đơn đồng thời
    const txResult = await db.withTransaction(async (client) => {
      // 1. Xác định danh sách sản phẩm cần đặt (CART hoặc BUY_NOW độc lập) & gộp trùng mã sản phẩm
      let requestedItems = [];
      if (mode === 'BUY_NOW') {
        if (!Array.isArray(buyNowItems) || buyNowItems.length === 0) {
          return { ok: false, status: 400, message: 'Thiếu sản phẩm cho chế độ Mua ngay.' };
        }
        const mergedMap = new Map();
        for (const it of buyNowItems) {
          const qty = Number(it?.so_luong ?? 1);
          if (!it?.ma_san_pham || !Number.isInteger(qty) || qty <= 0) {
            return { ok: false, status: 400, message: 'Sản phẩm hoặc số lượng mua ngay không hợp lệ.' };
          }
          mergedMap.set(it.ma_san_pham, (mergedMap.get(it.ma_san_pham) || 0) + qty);
        }
        requestedItems = Array.from(mergedMap.entries()).map(([ma_san_pham, so_luong]) => ({
          ma_san_pham,
          so_luong,
        }));
      } else {
        const cartRes = selectedProductIds.length > 0
          ? await client.query(
              `SELECT ma_san_pham, so_luong FROM gio_hang WHERE ma_nguoi_dung = $1 AND ma_san_pham = ANY($2::varchar[])`,
              [req.user.ma_nguoi_dung, selectedProductIds]
            )
          : await client.query(
              `SELECT ma_san_pham, so_luong FROM gio_hang WHERE ma_nguoi_dung = $1`,
              [req.user.ma_nguoi_dung]
            );
        if (cartRes.rows.length === 0) {
          return { ok: false, status: 400, message: 'Giỏ hàng đang trống hoặc chưa chọn sản phẩm.' };
        }
        requestedItems = cartRes.rows;
      }

      // Sắp xếp ma_san_pham cố định trước khi FOR UPDATE để chống deadlock
      requestedItems.sort((a, b) => a.ma_san_pham.localeCompare(b.ma_san_pham));

      const inStockLines = [];
      const preOrderLines = [];

      // Khóa dòng từng sản phẩm (FOR UPDATE), kiểm tra tồn khả dụng / slot cọc và phân loại vào 2 giỏ con
      for (const reqItem of requestedItems) {
        if (!Number.isInteger(Number(reqItem.so_luong)) || Number(reqItem.so_luong) <= 0) {
          return { ok: false, status: 400, message: 'Số lượng sản phẩm phải là số nguyên lớn hơn 0.' };
        }

        const spRes = await client.query(
          `SELECT * FROM san_pham WHERE ma_san_pham = $1 AND da_xoa = false FOR UPDATE`,
          [reqItem.ma_san_pham]
        );
        if (spRes.rows.length === 0) {
          return { ok: false, status: 404, message: 'Có sản phẩm không tồn tại hoặc đã ngừng bán.' };
        }

        const sp = spRes.rows[0];
        const qty = Number(reqItem.so_luong);
        const { unitPrice, isFlashSale } = getEffectiveUnitPrice(sp, qty);
        const line = {
          sp,
          so_luong: qty,
          unitPrice,
          isFlashSale,
          thanh_tien: unitPrice * qty,
        };

        // Sản phẩm Pre-order chỉ cho phép thanh toán trực tuyến MoMo và kiểm tra số slot đặt cọc
        if (sp.la_pre_order || sp.trang_thai_hang === 'PRE_ORDER') {
          if (phuong_thuc_thanh_toan !== 'MOMO') {
            return {
              ok: false,
              status: 400,
              message: `Sản phẩm Pre-order "${sp.ten_san_pham}" bắt buộc đặt cọc trực tuyến qua MoMo.`,
            };
          }
          if (Number(sp.so_slot_pre_order) < qty) {
            return {
              ok: false,
              status: 409,
              message: `Sản phẩm Pre-order "${sp.ten_san_pham}" không đủ slot cọc còn lại.`,
            };
          }
          preOrderLines.push(line);
        } else {
          // Sản phẩm hàng sẵn kiểm tra tồn kho khả dụng (available_stock)
          if (Number(sp.so_luong_kha_dung) < qty) {
            return {
              ok: false,
              status: 409,
              message: `Sản phẩm "${sp.ten_san_pham}" chỉ còn ${sp.so_luong_kha_dung} hộp khả dụng.`,
            };
          }
          inStockLines.push(line);
        }
      }

      // 2. Khóa & kiểm tra mã giảm giá (nếu có)
      let voucher = null;
      if (ma_code_voucher && String(ma_code_voucher).trim()) {
        const vcRes = await client.query(
          `SELECT * FROM ma_giam_gia WHERE UPPER(ma_code) = UPPER($1) AND da_xoa = false FOR UPDATE`,
          [String(ma_code_voucher).trim()]
        );
        if (vcRes.rows.length === 0) {
          return { ok: false, status: 404, message: 'Mã giảm giá không tồn tại.' };
        }
        voucher = vcRes.rows[0];
        if (new Date(voucher.ngay_het_han) < new Date() || Number(voucher.so_luong_con_lai) <= 0) {
          return { ok: false, status: 400, message: 'Mã giảm giá đã hết hạn hoặc hết lượt sử dụng.' };
        }
        const userRank = TIER_RANK[req.user.hang_thanh_vien] ?? 0;
        const requiredRank = TIER_RANK[voucher.hang_ap_dung] ?? 0;
        if (userRank < requiredRank) {
          return {
            ok: false,
            status: 403,
            message: `Mã giảm giá chỉ áp dụng từ hạng ${voucher.hang_ap_dung} trở lên.`,
          };
        }
      }

      // 3. Tách nhóm & tính tổng tiền
      const groups = [];
      if (inStockLines.length > 0) groups.push({ type: ORDER_TYPE.IN_STOCK, lines: inStockLines });
      if (preOrderLines.length > 0) groups.push({ type: ORDER_TYPE.PRE_ORDER, lines: preOrderLines });

      // Mỗi voucher chỉ được áp dụng 1 lần cho nhóm đơn đầu tiên đạt ngưỡng giá trị tối thiểu
      let voucherUsed = false;
      const preparedGroups = groups.map((g) => {
        const subtotal = g.lines.reduce((s, l) => s + l.thanh_tien, 0);
        const shipFee = serverShippingFee;
        let discount = 0;
        let appliedVoucherId = null;

        if (voucher && !voucherUsed && subtotal >= Number(voucher.don_hang_toi_thieu)) {
          discount = computeDiscount(voucher, subtotal, shipFee);
          appliedVoucherId = voucher.ma_voucher;
          voucherUsed = true;
        }

        const totalPayable = Math.max(0, subtotal + shipFee - discount);
        // Với đơn Pre-order: tính số tiền đặt cọc (ưu tiên tiền cọc cố định, nếu không lấy theo tỷ lệ % mặc định 30%)
        const rawDeposit =
          g.type === ORDER_TYPE.PRE_ORDER
            ? g.lines.reduce((s, l) => {
                const perUnitDeposit =
                  Number(l.sp.tien_coc_pre_order || 0) > 0
                    ? Number(l.sp.tien_coc_pre_order)
                    : Math.round((l.unitPrice * Number(l.sp.ty_le_coc_pre_order || 30)) / 100);
                return s + perUnitDeposit * l.so_luong;
              }, 0)
            : 0;
        const depositRequired = Math.min(totalPayable, rawDeposit);

        return {
          ...g,
          subtotal,
          shipFee,
          discount,
          appliedVoucherId,
          totalPayable,
          depositRequired,
        };
      });

      if (voucher && !voucherUsed) {
        return {
          ok: false,
          status: 400,
          message: `Đơn hàng chưa đạt giá trị tối thiểu ${Number(voucher.don_hang_toi_thieu).toLocaleString('vi-VN')} VNĐ để áp mã ${voucher.ma_code}.`,
        };
      }

      // Kiểm tra quy tắc chống bom hàng: đơn COD vượt ngưỡng (3.000.000đ) bắt buộc xác thực OTP 6 số
      const totalCodAmount =
        phuong_thuc_thanh_toan === 'COD'
          ? preparedGroups.reduce((sum, g) => sum + g.totalPayable, 0)
          : 0;

      if (phuong_thuc_thanh_toan === 'COD' && totalCodAmount > RULES.COD_OTP_THRESHOLD_VND) {
        if (!otp_code) {
          return {
            ok: false,
            status: 400,
            message: `Đơn COD vượt ${RULES.COD_OTP_THRESHOLD_VND.toLocaleString('vi-VN')} VNĐ bắt buộc xác thực mã OTP 6 số.`,
            data: { require_cod_otp: true, total_cod: totalCodAmount },
          };
        }
        const otpCheck = await verifyUserOtp({
          client,
          userId: req.user.ma_nguoi_dung,
          otpCode: otp_code,
          expectedType: 'XAC_NHAN_COD',
        });
        if (!otpCheck.ok) return otpCheck;
      }

      // 4. Tạo các đơn hàng đã tách, trừ tồn khả dụng / slot cọc & trừ lượt voucher
      const createdOrders = [];
      for (const grp of preparedGroups) {
        const orderId = uuidv4();
        const displayCode = generateOrderDisplayCode(grp.type === ORDER_TYPE.PRE_ORDER ? 'PO' : 'NS');
        const isOnline = phuong_thuc_thanh_toan === 'MOMO';
        const initialStatus = isOnline ? ORDER_STATUS.PENDING_PAYMENT : ORDER_STATUS.PENDING_CONFIRM;
        const payDeadline = isOnline
          ? new Date(Date.now() + RULES.ONLINE_PAYMENT_EXPIRE_MINUTES * 60 * 1000)
          : null;

        const initHistory = [
          {
            status: initialStatus,
            note:
              grp.type === ORDER_TYPE.PRE_ORDER
                ? 'Khởi tạo đơn đặt cọc Pre-order — chờ thanh toán MoMo'
                : isOnline
                  ? 'Khởi tạo đơn hàng — chờ thanh toán trực tuyến MoMo'
                  : 'Đặt hàng COD thành công — chờ nhân viên xác nhận',
            at: new Date().toISOString(),
          },
        ];

        const { rows: ordRows } = await client.query(
          `INSERT INTO don_hang (
             ma_don_hang, ma_hien_thi, ma_nguoi_dung, loai_don_hang, ma_dia_chi_giao,
             ten_nguoi_nhan_snapshot, sdt_nguoi_nhan_snapshot, dia_chi_giao_snapshot,
             phuong_xa_snapshot, tinh_thanh_pho_snapshot,
             ma_voucher, tong_tien_hang, so_tien_giam_gia, phi_van_chuyen, tong_thanh_toan,
             tien_coc_da_tra, tien_con_lai_phai_tra, phuong_thuc_thanh_toan,
             trang_thai_thanh_toan, trang_thai_don_hang, don_vi_van_chuyen,
             han_thanh_toan, lich_su_trang_thai, ghi_chu_don_hang
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9, $10,
             $11, $12, $13, $14, $15,
             0, $16, $17,
             $18, $19, $20,
             $21, $22::jsonb, $23
           ) RETURNING *`,
          [
            orderId,
            displayCode,
            req.user.ma_nguoi_dung,
            grp.type,
            address.ma_dia_chi,
            address.ten_nguoi_nhan,
            address.sdt_nguoi_nhan,
            address.dia_chi_chi_tiet,
            address.phuong_xa,
            address.tinh_thanh_pho,
            grp.appliedVoucherId,
            grp.subtotal,
            grp.discount,
            grp.shipFee,
            grp.totalPayable,
            grp.totalPayable,
            phuong_thuc_thanh_toan,
            PAYMENT_STATUS.UNPAID,
            initialStatus,
            carrier,
            payDeadline,
            JSON.stringify(initHistory),
            ghi_chu_don_hang || null,
          ]
        );

        // Lưu chi tiết đơn hàng (kèm giá snapshot) và trừ tồn kho khả dụng / slot cọc / suất Flash Sale
        for (const line of grp.lines) {
          await client.query(
            `INSERT INTO chi_tiet_don_hang (
               ma_chi_tiet_don, ma_don_hang, ma_san_pham, so_luong, don_gia_snapshot, thanh_tien
             ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [uuidv4(), orderId, line.sp.ma_san_pham, line.so_luong, line.unitPrice, line.thanh_tien]
          );

          if (grp.type === ORDER_TYPE.PRE_ORDER) {
            await client.query(
              `UPDATE san_pham
               SET so_slot_pre_order = so_slot_pre_order - $1,
                   flash_sale_so_luong = CASE WHEN $2 THEN GREATEST(0, flash_sale_so_luong - $1) ELSE flash_sale_so_luong END
               WHERE ma_san_pham = $3`,
              [line.so_luong, line.isFlashSale, line.sp.ma_san_pham]
            );
          } else {
            await client.query(
              `UPDATE san_pham
               SET so_luong_kha_dung = so_luong_kha_dung - $1,
                   trang_thai_hang = CASE WHEN (so_luong_kha_dung - $1) <= 0 THEN 'HET_HANG' ELSE trang_thai_hang END,
                   flash_sale_so_luong = CASE WHEN $2 THEN GREATEST(0, flash_sale_so_luong - $1) ELSE flash_sale_so_luong END
               WHERE ma_san_pham = $3`,
              [line.so_luong, line.isFlashSale, line.sp.ma_san_pham]
            );
          }
        }

        // Trừ 1 lượt sử dụng mã giảm giá nếu nhóm đơn này có áp voucher
        if (grp.appliedVoucherId) {
          await client.query(
            `UPDATE ma_giam_gia SET so_luong_con_lai = so_luong_con_lai - 1 WHERE ma_voucher = $1`,
            [grp.appliedVoucherId]
          );
        }

        createdOrders.push({
          ...ordRows[0],
          momo_amount_due: grp.type === ORDER_TYPE.PRE_ORDER ? grp.depositRequired : grp.totalPayable,
        });
      }

      // Chỉ xóa các sản phẩm đã đặt khỏi giỏ hàng khi đặt từ CART (chế độ BUY_NOW giữ nguyên giỏ hàng!)
      if (mode === 'CART') {
        if (selectedProductIds.length > 0) {
          await client.query(
            `DELETE FROM gio_hang WHERE ma_nguoi_dung = $1 AND ma_san_pham = ANY($2::varchar[])`,
            [req.user.ma_nguoi_dung, selectedProductIds]
          );
        } else {
          await client.query(`DELETE FROM gio_hang WHERE ma_nguoi_dung = $1`, [req.user.ma_nguoi_dung]);
        }
      }

      return { ok: true, orders: createdOrders };
    });

    if (!txResult.ok) {
      return sendError(res, txResult.message, txResult.status, txResult.data || null);
    }

    // 5. Nếu chọn thanh toán MoMo, khởi tạo link thanh toán MoMo API v2 (bắt lỗi an toàn để khách có thể retry)
    const momoPayments = [];
    if (phuong_thuc_thanh_toan === 'MOMO') {
      for (const ord of txResult.orders) {
        try {
          const payRes = await createPayment({
            orderId: ord.ma_hien_thi,
            requestId: `${ord.ma_hien_thi}-${Date.now()}`,
            amount: Math.round(Number(ord.momo_amount_due)),
            orderInfo:
              ord.loai_don_hang === ORDER_TYPE.PRE_ORDER
                ? `Đặt cọc Pre-order Nhựa Store #${ord.ma_hien_thi}`
                : `Thanh toán đơn hàng Nhựa Store #${ord.ma_hien_thi}`,
            extraData: {
              ma_don_hang: ord.ma_don_hang,
              type: ord.loai_don_hang === ORDER_TYPE.PRE_ORDER ? 'PREORDER_DEPOSIT' : 'FULL_PAYMENT',
            },
          });
          momoPayments.push({
            ma_don_hang: ord.ma_don_hang,
            ma_hien_thi: ord.ma_hien_thi,
            payUrl: payRes.payUrl,
            qrCodeUrl: payRes.qrCodeUrl,
            resultCode: payRes.resultCode,
            message: payRes.message,
          });
        } catch (momoErr) {
          momoPayments.push({
            ma_don_hang: ord.ma_don_hang,
            ma_hien_thi: ord.ma_hien_thi,
            payUrl: null,
            resultCode: -1,
            message: momoErr.message || 'Không thể khởi tạo cổng MoMo, bạn có thể thanh toán lại trong Đơn hàng của tôi.',
          });
        }
      }
    }

    return sendSuccess(
      res,
      { orders: txResult.orders, momoPayments },
      'Tạo đơn hàng thành công.',
      201
    );
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/:id/retry-payment — Tạo lại link thanh toán MoMo cho đơn đang ở trạng thái `CHO_THANH_TOAN`.
 * - Yêu cầu đăng nhập và chỉ áp dụng cho chính chủ đơn hàng, còn trong thời hạn thanh toán (20 phút).
 * - Tự động tính lại số tiền đặt cọc nếu là đơn Pre-order, sau đó sinh `orderId` mới có hậu tố `-RETRY-<timestamp>`.
 */
router.post('/:id/retry-payment', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM don_hang WHERE ma_don_hang = $1 AND ma_nguoi_dung = $2`,
      [req.params.id, req.user.ma_nguoi_dung]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy đơn hàng.', 404);

    const order = rows[0];
    if (order.phuong_thuc_thanh_toan !== 'MOMO' || order.trang_thai_don_hang !== ORDER_STATUS.PENDING_PAYMENT) {
      return sendError(res, 'Đơn hàng không ở trạng thái chờ thanh toán MoMo.', 400);
    }
    if (order.han_thanh_toan && new Date(order.han_thanh_toan) < new Date()) {
      return sendError(res, 'Đơn hàng đã quá hạn thanh toán 20 phút.', 400);
    }

    // Xác định số tiền cần thanh toán (toàn bộ đơn hàng sẵn hoặc khoản đặt cọc nếu là đơn Pre-order)
    let amountDue = Number(order.tong_thanh_toan || 0);
    if (order.loai_don_hang === ORDER_TYPE.PRE_ORDER) {
      const { rows: lines } = await db.query(
        `SELECT ctdh.so_luong, ctdh.don_gia_snapshot, sp.tien_coc_pre_order, sp.ty_le_coc_pre_order
         FROM chi_tiet_don_hang ctdh
         JOIN san_pham sp ON sp.ma_san_pham = ctdh.ma_san_pham
         WHERE ctdh.ma_don_hang = $1`,
        [order.ma_don_hang]
      );
      const rawDeposit = lines.reduce((sum, l) => {
        const perUnit =
          Number(l.tien_coc_pre_order || 0) > 0
            ? Number(l.tien_coc_pre_order)
            : Math.round((Number(l.don_gia_snapshot) * Number(l.ty_le_coc_pre_order || 30)) / 100);
        return sum + perUnit * Number(l.so_luong);
      }, 0);
      amountDue = Math.min(amountDue, rawDeposit);
    }

    // Gọi MoMo API v2 tạo giao dịch thanh toán lại (gắn hậu tố timestamp để tránh trùng orderId phía MoMo)
    const suffix = Date.now();
    const payRes = await createPayment({
      orderId: `${order.ma_hien_thi}-RETRY-${suffix}`,
      requestId: `${order.ma_hien_thi}-RETRY-${suffix}`,
      amount: Math.round(amountDue),
      orderInfo:
        order.loai_don_hang === ORDER_TYPE.PRE_ORDER
          ? `Đặt cọc Pre-order Nhựa Store #${order.ma_hien_thi}`
          : `Thanh toán đơn hàng Nhựa Store #${order.ma_hien_thi}`,
      extraData: {
        ma_don_hang: order.ma_don_hang,
        type: order.loai_don_hang === ORDER_TYPE.PRE_ORDER ? 'PREORDER_DEPOSIT' : 'FULL_PAYMENT',
      },
    });

    if (!payRes?.payUrl) {
      return sendError(res, payRes?.message || 'Không thể khởi tạo link thanh toán MoMo.', 502);
    }

    return sendSuccess(res, { payUrl: payRes.payUrl, amount: Math.round(amountDue) }, 'Tạo lại link thanh toán MoMo thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/:id/settle — Quy trình 2.5.4: Tạo link thanh toán MoMo để tất toán phần tiền còn lại của đơn Pre-order.
 * - Yêu cầu đăng nhập (chính chủ đơn hàng).
 * - Chỉ áp dụng khi đơn đang ở trạng thái `CHO_TAT_TOAN` và chưa quá hạn tất toán 7 ngày.
 */
router.post('/:id/settle', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM don_hang WHERE ma_don_hang = $1 AND ma_nguoi_dung = $2`,
      [req.params.id, req.user.ma_nguoi_dung]
    );
    if (rows.length === 0) return sendError(res, 'Không tìm thấy đơn Pre-order.', 404);

    const order = rows[0];
    if (order.loai_don_hang !== ORDER_TYPE.PRE_ORDER || order.trang_thai_don_hang !== ORDER_STATUS.WAITING_SETTLEMENT) {
      return sendError(res, 'Đơn hàng chưa đến bước tất toán hoặc đã hoàn tất thanh toán.', 400);
    }
    if (order.han_tat_toan_pre_order && new Date(order.han_tat_toan_pre_order) < new Date()) {
      return sendError(res, 'Đơn Pre-order đã quá hạn tất toán 7 ngày.', 400);
    }

    // Khởi tạo giao dịch MoMo với số tiền còn lại và extraData.type = 'PREORDER_SETTLE'
    const settleAmount = Math.round(Number(order.tien_con_lai_phai_tra || 0));
    const ts = Date.now();
    const payRes = await createPayment({
      orderId: `${order.ma_hien_thi}-SETTLE-${ts}`,
      requestId: `${order.ma_hien_thi}-SETTLE-${ts}`,
      amount: settleAmount,
      orderInfo: `Tất toán phần còn lại Pre-order #${order.ma_hien_thi}`,
      extraData: { ma_don_hang: order.ma_don_hang, type: 'PREORDER_SETTLE' },
    });

    if (!payRes?.payUrl) {
      return sendError(res, payRes?.message || 'Không thể khởi tạo link tất toán MoMo.', 502);
    }

    return sendSuccess(res, { payUrl: payRes.payUrl, amount: settleAmount }, 'Khởi tạo link tất toán MoMo thành công.');
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/:id/cancel — Quy trình 2.5.5: Khách hàng hủy đơn hàng trước bước Đã xác nhận.
 * - Yêu cầu đăng nhập (chính chủ đơn hàng).
 * - Trong transaction: khóa đơn (`FOR UPDATE`), hoàn tồn khả dụng / slot cọc Pre-order, hoàn lượt voucher và chuyển trạng thái `DA_HUY`.
 * - Ngoài transaction: nếu đơn đã thanh toán / đặt cọc qua MoMo thì gọi MoMo Refund API và cập nhật `DA_HOAN_TIEN` khi thành công.
 */
router.post('/:id/cancel', async (req, res, next) => {
  try {
    const lyDo = String(req.body.ly_do || 'Khách hàng chủ động hủy đơn').trim();

    const txResult = await db.withTransaction(async (client) => {
      // Khóa bản ghi đơn hàng để tránh xung đột đồng thời khi nhân viên đang xác nhận đơn
      const { rows } = await client.query(
        `SELECT * FROM don_hang WHERE ma_don_hang = $1 AND ma_nguoi_dung = $2 FOR UPDATE`,
        [req.params.id, req.user.ma_nguoi_dung]
      );
      if (rows.length === 0) return { ok: false, status: 404, message: 'Không tìm thấy đơn hàng.' };

      const order = rows[0];
      const cancellable = [ORDER_STATUS.PENDING_PAYMENT, ORDER_STATUS.PENDING_CONFIRM];
      if (!cancellable.includes(order.trang_thai_don_hang)) {
        return {
          ok: false,
          status: 400,
          message: 'Không thể hủy đơn từ trạng thái Đã xác nhận / Đang đóng gói trở đi.',
        };
      }

      const { rows: items } = await client.query(
        `SELECT ma_san_pham, so_luong FROM chi_tiet_don_hang WHERE ma_don_hang = $1`,
        [order.ma_don_hang]
      );

      // Hoàn tồn khả dụng (hoặc slot cọc Pre-order)
      for (const item of items) {
        if (order.loai_don_hang === ORDER_TYPE.PRE_ORDER) {
          await client.query(
            `UPDATE san_pham SET so_slot_pre_order = so_slot_pre_order + $1 WHERE ma_san_pham = $2`,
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

      // Hoàn lượt sử dụng Coupon
      if (order.ma_voucher) {
        await client.query(
          `UPDATE ma_giam_gia SET so_luong_con_lai = so_luong_con_lai + 1 WHERE ma_voucher = $1`,
          [order.ma_voucher]
        );
      }

      // Xác định đơn hàng có cần gọi hoàn tiền MoMo tự động hay không và số tiền cần hoàn
      const shouldRefundMoMo =
        order.phuong_thuc_thanh_toan === 'MOMO' &&
        [PAYMENT_STATUS.PAID, PAYMENT_STATUS.DEPOSITED].includes(order.trang_thai_thanh_toan) &&
        Boolean(order.ma_giao_dich_momo);

      const refundAmount =
        order.trang_thai_thanh_toan === PAYMENT_STATUS.DEPOSITED
          ? Number(order.tien_coc_da_tra)
          : Number(order.tong_thanh_toan);

      const historyEntry = {
        status: ORDER_STATUS.CANCELLED,
        note: `Khách hủy đơn (${lyDo})`,
        at: new Date().toISOString(),
      };

      // Chuyển đơn sang DA_HUY trước; chỉ đánh dấu DA_HOAN_TIEN sau khi MoMo Refund API xác nhận resultCode === 0
      await client.query(
        `UPDATE don_hang
         SET trang_thai_don_hang = $1,
             lich_su_trang_thai = lich_su_trang_thai || $2::jsonb,
             ngay_cap_nhat = NOW()
         WHERE ma_don_hang = $3`,
        [ORDER_STATUS.CANCELLED, JSON.stringify([historyEntry]), order.ma_don_hang]
      );

      return { ok: true, order, shouldRefundMoMo, refundAmount };
    });

    if (!txResult.ok) return sendError(res, txResult.message, txResult.status);

    // Thực hiện hoàn tiền MoMo ngoài transaction DB; nếu lỗi kết nối sẽ trả về cảnh báo để Admin đối soát thủ công
    let refundResponse = null;
    let refundWarning = null;
    if (txResult.shouldRefundMoMo) {
      try {
        refundResponse = await refundPayment({
          orderId: `${txResult.order.ma_hien_thi}-REFUND-${Date.now()}`,
          requestId: `RF-${Date.now()}`,
          amount: Math.round(txResult.refundAmount),
          transId: txResult.order.ma_giao_dich_momo,
          description: `Hoàn tiền hủy đơn ${txResult.order.ma_hien_thi}`,
        });

        if (Number(refundResponse?.resultCode) === 0) {
          const rfEntry = {
            status: ORDER_STATUS.CANCELLED,
            note: `MoMo hoàn tiền tự động thành công (transId: ${refundResponse.transId || 'OK'})`,
            at: new Date().toISOString(),
          };
          await db.query(
            `UPDATE don_hang
             SET trang_thai_thanh_toan = $1,
                 lich_su_trang_thai = lich_su_trang_thai || $2::jsonb,
                 ngay_cap_nhat = NOW()
             WHERE ma_don_hang = $3`,
            [PAYMENT_STATUS.REFUNDED, JSON.stringify([rfEntry]), txResult.order.ma_don_hang]
          );
        } else {
          refundWarning = refundResponse?.message || 'Lệnh hoàn tiền MoMo cần Quản trị viên đối soát thủ công.';
        }
      } catch (rfErr) {
        refundWarning = rfErr.message || 'Lỗi kết nối MoMo Refund, Quản trị viên sẽ hỗ trợ hoàn tiền thủ công.';
      }
    }

    return sendSuccess(
      res,
      { ma_don_hang: txResult.order.ma_don_hang, refundResponse, refundWarning },
      refundWarning
        ? `Đã hủy đơn và hoàn tồn kho. Lưu ý hoàn tiền MoMo: ${refundWarning}`
        : 'Đã hủy đơn hàng, hoàn tồn kho khả dụng và hoàn lượt mã giảm giá.'
    );
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/:id/returns — Quy trình 2.5.6: Khách hàng gửi yêu cầu đổi trả / hoàn tiền kèm ảnh part lỗi và Video Unboxing.
 * - Yêu cầu đăng nhập (chính chủ đơn hàng), hỗ trợ upload multipart (`video_unboxing` tối đa 1 file, `anh_part_loi` tối đa 3 file) hoặc truyền URL.
 * - Kiểm tra điều kiện: đơn đã `HOAN_THANH`, nằm trong thời hạn `RULES.RETURN_MAX_DAYS`, chưa có phiếu đổi trả hợp lệ nào khác.
 * - Tự động dọn dẹp file vừa upload (`cleanupUploadedFiles`) nếu validation thất bại hoặc xảy ra lỗi.
 */
router.post(
  '/:id/returns',
  uploadReturnMedia.fields([
    { name: 'video_unboxing', maxCount: 1 },
    { name: 'anh_part_loi', maxCount: 3 },
  ]),
  async (req, res, next) => {
    try {
      const { ly_do_doi_tra, nguyen_vong, link_video_unboxing, link_anh_part_loi } = req.body;
      const validReasons = ['GAY_RUNNER', 'THIEU_PART', 'MOP_HOP_NANG', 'GIAO_SAI_HANG'];
      const validWishes = ['DOI_KIT_MOI', 'HOAN_TIEN'];

      // Kiểm tra lý do đổi trả và nguyện vọng xử lý hợp lệ
      if (!validReasons.includes(ly_do_doi_tra) || !validWishes.includes(nguyen_vong)) {
        cleanupUploadedFiles(req);
        return sendError(res, 'Lý do đổi trả hoặc nguyện vọng không hợp lệ.', 400);
      }

      // Ưu tiên lấy đường dẫn file vừa upload qua multer, nếu không có thì dùng link chuỗi do client cung cấp
      const uploadedVideo = req.files?.video_unboxing?.[0]
        ? `/uploads/videos/${req.files.video_unboxing[0].filename}`
        : String(link_video_unboxing || '').trim();
      const uploadedImages = req.files?.anh_part_loi?.length
        ? req.files.anh_part_loi.map((f) => `/uploads/images/${f.filename}`).join(',')
        : String(link_anh_part_loi || '').trim();

      if (!uploadedVideo || !uploadedImages) {
        cleanupUploadedFiles(req);
        return sendError(res, 'Bắt buộc cung cấp ảnh chụp part lỗi và Video Unboxing liền mạch từ lúc nguyên seal.', 400);
      }

      // Kiểm tra đơn hàng thuộc về khách hàng, đã hoàn thành và còn trong thời hạn đổi trả quy định
      const { rows } = await db.query(
        `SELECT * FROM don_hang WHERE ma_don_hang = $1 AND ma_nguoi_dung = $2`,
        [req.params.id, req.user.ma_nguoi_dung]
      );
      if (rows.length === 0) {
        cleanupUploadedFiles(req);
        return sendError(res, 'Không tìm thấy đơn hàng.', 404);
      }

      const order = rows[0];
      if (order.trang_thai_don_hang !== ORDER_STATUS.COMPLETED) {
        cleanupUploadedFiles(req);
        return sendError(res, 'Chỉ chấp nhận yêu cầu đổi trả cho đơn hàng đã HOÀN_THÀNH.', 400);
      }

      const completedAt = new Date(order.ngay_hoan_thanh || order.ngay_cap_nhat);
      const elapsedDays = (Date.now() - completedAt.getTime()) / (1000 * 60 * 60 * 24);
      if (elapsedDays > RULES.RETURN_MAX_DAYS) {
        cleanupUploadedFiles(req);
        return sendError(
          res,
          `Đơn hàng đã quá thời hạn đổi trả (${RULES.RETURN_MAX_DAYS} ngày kể từ khi Hoàn thành). Hệ thống từ chối tự động.`,
          400
        );
      }

      // Chặn tạo trùng yêu cầu đổi trả nếu đơn đã có phiếu đang xử lý hoặc đã được duyệt
      const dupCheck = await db.query(
        `SELECT ma_yeu_cau FROM yeu_cau_doi_tra WHERE ma_don_hang = $1 AND trang_thai_yeu_cau <> 'TU_CHOI'`,
        [order.ma_don_hang]
      );
      if (dupCheck.rows.length > 0) {
        cleanupUploadedFiles(req);
        return sendError(res, 'Đơn hàng này đã có yêu cầu đổi trả đang xử lý hoặc đã được duyệt.', 409);
      }

      // Tạo phiếu yêu cầu đổi trả mới trong DB
      const { rows: created } = await db.query(
        `INSERT INTO yeu_cau_doi_tra (
           ma_yeu_cau, ma_don_hang, ma_nguoi_dung, ly_do_doi_tra,
           link_video_unboxing, link_anh_part_loi, nguyen_vong, so_tien_hoan
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          uuidv4(),
          order.ma_don_hang,
          req.user.ma_nguoi_dung,
          ly_do_doi_tra,
          uploadedVideo,
          uploadedImages,
          nguyen_vong,
          nguyen_vong === 'HOAN_TIEN' ? order.tong_thanh_toan : 0,
        ]
      );

      return sendSuccess(
        res,
        created[0],
        'Đã gửi phiếu yêu cầu đổi trả thành công. Vui lòng gửi bưu kiện hoàn về để nhân viên kiểm định.',
        201
      );
    } catch (err) {
      cleanupUploadedFiles(req);
      return next(err);
    }
  }
);

module.exports = router;
