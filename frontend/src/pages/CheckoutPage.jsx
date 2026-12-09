/**
 * @file CheckoutPage.jsx
 * @description Trang thanh toán & đặt cọc Pre-order của Nhựa Store.
 * Hỗ trợ 2 chế độ: thanh toán từ Giỏ hàng (`CART`) và Mua ngay (`BUY_NOW`),
 * tự động tách đơn độc lập giữa hàng có sẵn (`IN_STOCK`) và hàng đặt trước (`PRE_ORDER`),
 * quản lý địa chỉ giao hàng 2 cấp, tính phí vận chuyển GHN/GHTK, áp mã giảm giá theo hạng thành viên,
 * xác thực OTP 6 số cho đơn COD trên 3.000.000đ và đếm ngược 20 phút thanh toán MoMo.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { formatVnd, getEffectivePrice, getPreOrderDeposit, TIER_RANK } from '../utils/format';

/**
 * Component trang Thanh toán đơn hàng.
 * Yêu cầu người dùng đã đăng nhập; tính toán chi phí, chiết khấu và tiền cọc khớp với backend
 * trước khi gọi `POST /orders/checkout`.
 *
 * @returns {JSX.Element} Giao diện biểu mẫu thanh toán hoặc màn hình kết quả tạo đơn.
 */
export default function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'buy-now' ? 'BUY_NOW' : 'CART';
  const navigate = useNavigate();

  const { user, isAuthenticated } = useAuth();
  const { cartItems, buyNowItem, setBuyNowItem, fetchServerCart, showToast } = useCart();

  // State quản lý danh sách & form thêm mới địa chỉ giao hàng 2 cấp
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [showNewAddr, setShowNewAddr] = useState(false);
  const [newAddr, setNewAddr] = useState({
    ten_nguoi_nhan: '',
    sdt_nguoi_nhan: '',
    dia_chi_chi_tiet: '',
    phuong_xa: '',
    tinh_thanh_pho: 'TP. Hồ Chí Minh',
  });

  // State vận chuyển, mã giảm giá (voucher), phương thức thanh toán và ghi chú
  const [carrier, setCarrier] = useState('GHN');
  const [shippingFee, setShippingFee] = useState(30000);
  const [coupons, setCoupons] = useState([]);
  const [voucherCode, setVoucherCode] = useState('');
  const [manualVoucherInput, setManualVoucherInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('MOMO');
  const [note, setNote] = useState('');

  // Quy tắc 2.5.3: Đơn COD vượt 3.000.000đ bắt buộc xác thực OTP 6 số (loại XAC_NHAN_COD)
  const [codOtpCode, setCodOtpCode] = useState('');
  const [codOtpSent, setCodOtpSent] = useState(false);

  // State tiến trình đặt hàng và màn hình kết quả + đếm ngược thanh toán MoMo (20 phút)
  const [submitting, setSubmitting] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [momoCountdown, setMomoCountdown] = useState(20 * 60);

  // Chế độ BUY_NOW tuyệt đối không fallback sang cartItems để tránh đặt nhầm giỏ hàng
  const selectedParam = searchParams.get('selected') || '';
  const selectedIds = useMemo(
    () => selectedParam.split(',').map((s) => s.trim()).filter(Boolean),
    [selectedParam]
  );
  const items = useMemo(() => {
    if (mode === 'BUY_NOW') return buyNowItem ? [buyNowItem] : [];
    if (selectedIds.length > 0) {
      const idSet = new Set(selectedIds);
      return cartItems.filter((i) => idSet.has(i.ma_san_pham));
    }
    return cartItems;
  }, [mode, buyNowItem, cartItems, selectedIds]);

  // Tách danh sách sản phẩm thành nhóm hàng có sẵn (IN_STOCK) và đặt trước (PRE_ORDER)
  const inStockItems = useMemo(
    () => items.filter((i) => !i.la_pre_order && i.trang_thai_hang !== 'PRE_ORDER'),
    [items]
  );
  const preOrderItems = useMemo(
    () => items.filter((i) => Boolean(i.la_pre_order || i.trang_thai_hang === 'PRE_ORDER')),
    [items]
  );

  const hasInStock = inStockItems.length > 0;
  const hasPreOrder = preOrderItems.length > 0;
  const isSplitOrder = hasInStock && hasPreOrder;
  const totalQty = items.reduce((s, i) => s + Number(i.so_luong || 1), 0);

  // Kiểm tra trạng thái đăng nhập và tải song song sổ địa chỉ + danh sách voucher khả dụng
  useEffect(() => {
    if (!isAuthenticated) {
      const target = mode === 'BUY_NOW' ? '/checkout?mode=buy-now' : '/checkout';
      navigate(`/dang-nhap?redirect=${encodeURIComponent(target)}`);
      return;
    }
    Promise.all([
      api.get('/addresses').catch(() => ({ data: { data: [] } })),
      api.get('/catalog/coupons').catch(() => ({ data: { data: [] } })),
    ]).then(([addrRes, cpRes]) => {
      const list = addrRes.data?.data || [];
      setAddresses(list);
      // Ưu tiên chọn sẵn địa chỉ mặc định của khách hàng
      const def = list.find((a) => a.la_dia_chi_mac_dinh) || list[0];
      if (def) setSelectedAddressId(def.ma_dia_chi);
      setCoupons(cpRes.data?.data || []);
    });
  }, [isAuthenticated, navigate, mode]);

  // Đơn có sản phẩm Pre-order bắt buộc đặt cọc qua ví MoMo (không cho phép COD)
  useEffect(() => {
    if (hasPreOrder) setPaymentMethod('MOMO');
  }, [hasPreOrder]);

  // Tính tạm tính tiền hàng riêng cho từng nhóm đơn và tổng cộng
  const inStockSubtotal = inStockItems.reduce(
    (s, i) => s + getEffectivePrice(i) * Number(i.so_luong || 1),
    0
  );
  const preOrderSubtotal = preOrderItems.reduce(
    (s, i) => s + getEffectivePrice(i) * Number(i.so_luong || 1),
    0
  );
  const subtotal = inStockSubtotal + preOrderSubtotal;

  // Gọi API ước tính phí vận chuyển mỗi khi địa chỉ, hãng vận chuyển hoặc tổng đơn thay đổi
  useEffect(() => {
    if (!selectedAddressId || items.length === 0) return;
    api
      .post('/orders/shipping-fee', {
        ma_dia_chi: selectedAddressId,
        don_vi_van_chuyen: carrier,
        tong_tien_hang: subtotal,
        tong_so_luong: totalQty,
      })
      .then((res) => {
        const fee = Number(res.data?.data?.fee ?? 30000);
        setShippingFee(fee);
      })
      .catch(() => setShippingFee(30000));
  }, [selectedAddressId, carrier, totalQty, subtotal, items.length]);

  // Khởi chạy bộ đếm ngược 20 phút giữ tồn kho khi đơn hàng có liên kết thanh toán MoMo
  useEffect(() => {
    if (!resultData?.momoPayments?.length) return undefined;
    const t = setInterval(() => {
      setMomoCountdown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resultData]);

  const userTierRank = TIER_RANK[user?.hang_thanh_vien] ?? 0;

  // Khớp chính xác logic tách đơn & áp Voucher của backend (order.routes.js)
  const selectedCoupon = coupons.find((c) => c.ma_code.toUpperCase() === voucherCode.trim().toUpperCase());
  const couponTierEligible =
    !selectedCoupon || userTierRank >= (TIER_RANK[selectedCoupon.hang_ap_dung] ?? 0);

  /**
   * Tính số tiền được giảm của mã voucher hiện tại trên một nhóm đơn cụ thể.
   * Hỗ trợ 3 loại voucher: `PHAN_TRAM`, `SO_TIEN_CO_DINH` và `FREESHIP`.
   *
   * @param {number} groupSubtotal - Tiền hàng của nhóm đơn (IN_STOCK hoặc PRE_ORDER).
   * @returns {number} Số tiền giảm giá hợp lệ (VNĐ).
   */
  const computeGroupDiscount = (groupSubtotal) => {
    if (!selectedCoupon || !couponTierEligible) return 0;
    if (groupSubtotal < Number(selectedCoupon.don_hang_toi_thieu || 0)) return 0;
    const v = Number(selectedCoupon.gia_tri_giam || 0);
    if (selectedCoupon.loai_giam_gia === 'PHAN_TRAM') return Math.min(groupSubtotal, Math.round((groupSubtotal * v) / 100));
    if (selectedCoupon.loai_giam_gia === 'SO_TIEN_CO_DINH') return Math.min(groupSubtotal, v);
    if (selectedCoupon.loai_giam_gia === 'FREESHIP') return Math.min(shippingFee, v);
    return 0;
  };

  // Phân bổ voucher duy nhất 1 lần: ưu tiên áp vào đơn IN_STOCK trước, nếu chưa áp được mới xét đơn PRE_ORDER
  let voucherUsed = false;
  let inStockDiscount = 0;
  let preOrderDiscount = 0;
  if (hasInStock) {
    const d = computeGroupDiscount(inStockSubtotal);
    if (d > 0) {
      inStockDiscount = d;
      voucherUsed = true;
    }
  }
  if (hasPreOrder && !voucherUsed) {
    const d = computeGroupDiscount(preOrderSubtotal);
    if (d > 0) {
      preOrderDiscount = d;
      voucherUsed = true;
    }
  }

  // Tổng hợp phí ship (tách 2 đơn sẽ tính phí ship riêng từng đơn), tổng thanh toán và số tiền cọc MoMo
  const totalShippingFee = (hasInStock ? shippingFee : 0) + (hasPreOrder ? shippingFee : 0);
  const discount = inStockDiscount + preOrderDiscount;
  const inStockTotal = hasInStock ? Math.max(0, inStockSubtotal + shippingFee - inStockDiscount) : 0;
  const preOrderTotal = hasPreOrder ? Math.max(0, preOrderSubtotal + shippingFee - preOrderDiscount) : 0;
  const grandTotal = inStockTotal + preOrderTotal;

  const rawPreOrderDeposit = hasPreOrder
    ? preOrderItems.reduce((s, i) => s + getPreOrderDeposit(i) * Number(i.so_luong || 1), 0)
    : 0;
  const preOrderDepositDue = hasPreOrder ? Math.min(preOrderTotal, rawPreOrderDeposit) : 0;
  const momoPayNow = inStockTotal + preOrderDepositDue;

  // Kiểm tra điều kiện bắt buộc nhập OTP cho đơn COD > 3.000.000đ
  const needsCodOtp = !hasPreOrder && paymentMethod === 'COD' && grandTotal > 3000000;

  /**
   * Áp dụng mã voucher do người dùng nhập tay vào ô input.
   * Kiểm tra nhanh hạng thành viên tối thiểu trước khi kích hoạt mã.
   */
  const handleApplyManualVoucher = () => {
    const code = manualVoucherInput.trim().toUpperCase();
    if (!code) {
      setVoucherCode('');
      return;
    }
    const found = coupons.find((c) => c.ma_code.toUpperCase() === code);
    if (found && userTierRank < (TIER_RANK[found.hang_ap_dung] ?? 0)) {
      showToast(`Mã ${found.ma_code} chỉ áp dụng từ hạng ${found.hang_ap_dung} trở lên`);
      return;
    }
    setVoucherCode(code);
    showToast(`Đã áp dụng mã ${code}`);
  };

  /**
   * Thêm mới địa chỉ giao hàng 2 cấp qua `POST /addresses`, tự động chọn địa chỉ vừa tạo
   * và đặt làm mặc định nếu đây là địa chỉ đầu tiên của khách hàng.
   *
   * @param {React.FormEvent} e - Sự kiện submit form địa chỉ mới.
   */
  const handleCreateAddress = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/addresses', { ...newAddr, la_dia_chi_mac_dinh: addresses.length === 0 });
      const created = res.data.data;
      setAddresses((prev) => [...prev, created]);
      setSelectedAddressId(created.ma_dia_chi);
      setShowNewAddr(false);
      showToast('Đã thêm địa chỉ giao hàng 2 cấp');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu địa chỉ');
    }
  };

  /**
   * Yêu cầu hệ thống gửi mã OTP 6 số loại `XAC_NHAN_COD` về Email cho đơn COD > 3.000.000đ.
   */
  const handleRequestCodOtp = async () => {
    try {
      await api.post('/auth/request-otp', { loai: 'XAC_NHAN_COD' });
      setCodOtpSent(true);
      showToast('Đã gửi mã OTP 6 số xác nhận đơn COD > 3 triệu về Email');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi mã OTP');
    }
  };

  /**
   * Kiểm tra điều kiện hợp lệ (địa chỉ giao hàng, OTP COD nếu cần) và gọi `POST /orders/checkout`.
   * Sau khi tạo đơn thành công sẽ đồng bộ lại giỏ hàng từ server (hoặc xóa phiên Mua ngay)
   * và chuyển sang giao diện kết quả đơn hàng.
   */
  const handlePlaceOrder = async () => {
    if (!selectedAddressId) {
      showToast('Vui lòng chọn hoặc thêm địa chỉ giao hàng');
      return;
    }
    if (needsCodOtp && codOtpCode.trim().length < 6) {
      showToast('Đơn COD vượt 3.000.000đ bắt buộc nhập mã OTP 6 số');
      return;
    }

    setSubmitting(true);
    try {
      // Đóng gói payload; ở chế độ CART backend sẽ đọc danh sách sản phẩm trong DB giỏ hàng (lọc theo selected_product_ids nếu có)
      const payload = {
        mode,
        items:
          mode === 'BUY_NOW'
            ? items.map((i) => ({ ma_san_pham: i.ma_san_pham, so_luong: Number(i.so_luong || 1) }))
            : [],
        selected_product_ids: mode === 'CART' && selectedIds.length > 0 ? selectedIds : undefined,
        ma_dia_chi_giao: selectedAddressId,
        don_vi_van_chuyen: carrier,
        phuong_thuc_thanh_toan: paymentMethod,
        ma_code_voucher: voucherCode.trim() || undefined,
        ghi_chu_don_hang: note,
        otp_code: needsCodOtp ? codOtpCode.trim() : undefined,
      };
      const res = await api.post('/orders/checkout', payload);
      setResultData(res.data.data);
      // Làm mới giỏ hàng hoặc dọn trạng thái Buy Now sau khi đặt đơn thành công
      if (mode === 'CART') await fetchServerCart();
      else setBuyNowItem(null);
      showToast('Tạo đơn hàng thành công!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Đặt hàng thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  // Màn hình kết quả sau khi khởi tạo đơn hàng thành công (kèm đồng hồ đếm ngược MoMo 20 phút)
  if (resultData) {
    const orders = resultData.orders || [];
    const momoPayments = resultData.momoPayments || [];
    const mins = String(Math.floor(momoCountdown / 60)).padStart(2, '0');
    const secs = String(momoCountdown % 60).padStart(2, '0');

    return (
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-6">
          <div className="flex items-start gap-3 border-b border-neutral-200 pb-4">
            <CheckCircle2 className="h-9 w-9 shrink-0 text-emerald-600" />
            <div>
              <div className="font-mono text-xs font-bold text-emerald-700">KHỞI TẠO ĐƠN HÀNG THÀNH CÔNG</div>
              <h1 className="mt-0.5 text-lg font-black text-brand-navy">
                Cảm ơn bạn đã đặt hàng tại Nhựa Store!
              </h1>
              <p className="mt-1 text-xs text-neutral-600">
                Đã tạo {orders.length} đơn hàng {orders.length > 1 ? '(tự động tách IN_STOCK & PRE_ORDER)' : ''}.
              </p>
            </div>
          </div>

          {momoPayments.length > 0 && (
            <div className="space-y-2 rounded-md border border-brand-orange/40 bg-brand-orangeSoft p-4 text-xs">
              <div className="flex items-center justify-between font-bold text-brand-navy">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-brand-orange" /> Thời hạn giữ tồn kho thanh toán MoMo (20 phút)
                </span>
                <span className="rounded bg-red-600 px-2 py-0.5 font-mono text-white">
                  {mins}:{secs}
                </span>
              </div>
              {momoPayments.map((mp) => (
                <div
                  key={mp.ma_don_hang}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-200 bg-white p-3"
                >
                  <span className="font-mono font-bold text-brand-navy">{mp.ma_hien_thi}</span>
                  {mp.payUrl ? (
                    <a
                      href={mp.payUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded bg-brand-navy px-3.5 py-1.5 font-bold text-white hover:bg-brand-orange"
                    >
                      Mở cổng thanh toán MoMo →
                    </a>
                  ) : (
                    <span className="text-neutral-500">
                      {mp.message || 'Chưa cấu hình MoMo Sandbox — bạn có thể thanh toán lại trong Đơn hàng của tôi'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {orders.map((o) => (
              <div key={o.ma_don_hang} className="space-y-1 rounded border border-neutral-200 bg-neutral-50 p-3.5 text-xs">
                <div className="flex justify-between font-bold">
                  <span className="font-mono text-brand-navy">
                    {o.ma_hien_thi} ({o.loai_don_hang})
                  </span>
                  <span className="font-mono text-red-600">{formatVnd(o.tong_thanh_toan)}</span>
                </div>
                {o.loai_don_hang === 'PRE_ORDER' && o.momo_amount_due !== undefined && (
                  <div className="text-brand-orange font-semibold">
                    Tiền đặt cọc cần thanh toán ngay: {formatVnd(o.momo_amount_due)}
                  </div>
                )}
                <div className="text-neutral-600">
                  Giao đến: {o.ten_nguoi_nhan_snapshot} — {o.dia_chi_giao_snapshot}, {o.phuong_xa_snapshot},{' '}
                  {o.tinh_thanh_pho_snapshot}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/tai-khoan"
              className="rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
            >
              Theo dõi đơn hàng trong Tài khoản
            </Link>
            <Link
              to="/"
              className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-bold text-neutral-800 hover:border-brand-navy"
            >
              Tiếp tục mua sắm
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-5">
        <div className="border-b border-neutral-200 pb-4">
          <div className="font-mono text-xs text-neutral-500">CHECKOUT // CHẾ ĐỘ {mode}</div>
          <h1 className="mt-1 text-xl font-black text-brand-navy">
            {hasPreOrder ? 'Thanh toán & Đặt cọc Pre-order' : 'Thanh toán Đơn hàng'}
          </h1>
        </div>

        {items.length === 0 ? (
          <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center text-xs text-neutral-500">
            {mode === 'BUY_NOW'
              ? 'Phiên Mua ngay đã hết hạn hoặc chưa chọn sản phẩm.'
              : 'Giỏ hàng của bạn đang trống.'}{' '}
            <Link to="/" className="font-bold text-brand-orange underline">
              Quay lại trang chủ
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {isSplitOrder && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <strong>Hệ thống tự động tách thành 2 đơn hàng độc lập:</strong>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    <li>
                      Đơn 1 (<strong>IN_STOCK</strong>): {inStockItems.length} sản phẩm — giao ngay ({formatVnd(inStockTotal)}).
                    </li>
                    <li>
                      Đơn 2 (<strong>PRE_ORDER</strong>): {preOrderItems.length} sản phẩm — đặt cọc trước{' '}
                      <strong>{formatVnd(preOrderDepositDue)}</strong> (tổng đơn {formatVnd(preOrderTotal)}).
                    </li>
                  </ul>
                </div>
              )}

              {/* 1. Địa chỉ 2 cấp */}
              <section className="space-y-2.5 rounded-md border border-neutral-200 p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-black uppercase tracking-wider text-brand-navy">
                    1. Địa chỉ giao hàng (2 cấp: Phường/Xã – Tỉnh/Thành phố)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowNewAddr((v) => !v)}
                    className="text-xs font-bold text-brand-orange hover:underline"
                  >
                    {showNewAddr ? 'Đóng' : '+ Thêm mới'}
                  </button>
                </div>

                {showNewAddr && (
                  <form onSubmit={handleCreateAddress} className="space-y-2.5 rounded border border-neutral-300 bg-neutral-50 p-3 text-xs">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        required
                        placeholder="Tên người nhận *"
                        value={newAddr.ten_nguoi_nhan}
                        onChange={(e) => setNewAddr({ ...newAddr, ten_nguoi_nhan: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                      <input
                        required
                        placeholder="Số điện thoại *"
                        value={newAddr.sdt_nguoi_nhan}
                        onChange={(e) => setNewAddr({ ...newAddr, sdt_nguoi_nhan: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        required
                        placeholder="Phường / Xã *"
                        value={newAddr.phuong_xa}
                        onChange={(e) => setNewAddr({ ...newAddr, phuong_xa: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                      <input
                        required
                        placeholder="Tỉnh / Thành phố *"
                        value={newAddr.tinh_thanh_pho}
                        onChange={(e) => setNewAddr({ ...newAddr, tinh_thanh_pho: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <input
                      required
                      placeholder="Số nhà, tên đường chi tiết *"
                      value={newAddr.dia_chi_chi_tiet}
                      onChange={(e) => setNewAddr({ ...newAddr, dia_chi_chi_tiet: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                    />
                    <button type="submit" className="rounded bg-brand-navy px-3 py-1.5 font-bold text-white hover:bg-brand-orange">
                      Lưu địa chỉ
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  {addresses.length === 0 && !showNewAddr && (
                    <div className="rounded border border-dashed border-neutral-300 p-3 text-xs text-neutral-500">
                      Chưa có địa chỉ giao hàng. Vui lòng bấm <strong>+ Thêm mới</strong> ở trên.
                    </div>
                  )}
                  {addresses.map((a) => (
                    <label
                      key={a.ma_dia_chi}
                      className={`flex cursor-pointer items-start gap-3 rounded border p-3 text-xs ${
                        selectedAddressId === a.ma_dia_chi
                          ? 'border-brand-navy bg-neutral-50'
                          : 'border-neutral-200 hover:border-neutral-400'
                      }`}
                    >
                      <input
                        type="radio"
                        name="addr"
                        checked={selectedAddressId === a.ma_dia_chi}
                        onChange={() => setSelectedAddressId(a.ma_dia_chi)}
                        className="mt-0.5 accent-brand-orange"
                      />
                      <div>
                        <div className="font-bold text-brand-navy">
                          {a.ten_nguoi_nhan}{' '}
                          <span className="font-mono font-normal text-neutral-500">• {a.sdt_nguoi_nhan}</span>
                        </div>
                        <div className="mt-0.5 text-neutral-600">
                          {a.dia_chi_chi_tiet}, {a.phuong_xa}, {a.tinh_thanh_pho}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </section>

              {/* 2. Vận chuyển */}
              <section className="space-y-2.5 rounded-md border border-neutral-200 p-4 text-xs">
                <h2 className="font-black uppercase tracking-wider text-brand-navy">2. Đơn vị vận chuyển</h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {['GHN', 'GHTK'].map((c) => (
                    <label
                      key={c}
                      className={`flex cursor-pointer items-center justify-between rounded border p-3 ${
                        carrier === c ? 'border-brand-navy bg-neutral-50' : 'border-neutral-200'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold text-brand-navy">
                        <input
                          type="radio"
                          name="carrier"
                          checked={carrier === c}
                          onChange={() => setCarrier(c)}
                          className="accent-brand-orange"
                        />
                        {c === 'GHN' ? 'Giao Hàng Nhanh (GHN)' : 'GHTK Tiết kiệm'}
                      </span>
                    </label>
                  ))}
                </div>
              </section>

              {/* 3. Thanh toán + OTP COD > 3tr */}
              <section className="space-y-2.5 rounded-md border border-neutral-200 p-4 text-xs">
                <h2 className="font-black uppercase tracking-wider text-brand-navy">3. Phương thức thanh toán</h2>
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${
                    paymentMethod === 'MOMO' ? 'border-brand-navy bg-neutral-50' : 'border-neutral-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="pay"
                    checked={paymentMethod === 'MOMO'}
                    onChange={() => setPaymentMethod('MOMO')}
                    className="mt-0.5 accent-brand-orange"
                  />
                  <div>
                    <div className="font-bold text-brand-navy">Ví điện tử MoMo (QR / App)</div>
                    <div className="text-neutral-500">
                      Giữ tồn kho / slot trong 20 phút (<code>han_thanh_toan</code>).
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded border p-3 ${
                    hasPreOrder
                      ? 'cursor-not-allowed bg-neutral-100 opacity-60'
                      : paymentMethod === 'COD'
                        ? 'cursor-pointer border-brand-navy bg-neutral-50'
                        : 'cursor-pointer border-neutral-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="pay"
                    disabled={hasPreOrder}
                    checked={paymentMethod === 'COD' && !hasPreOrder}
                    onChange={() => setPaymentMethod('COD')}
                    className="mt-0.5 accent-brand-orange"
                  />
                  <div>
                    <div className="font-bold text-brand-navy">Thanh toán khi nhận hàng (COD)</div>
                    <div className="text-neutral-500">
                      {hasPreOrder
                        ? 'Không áp dụng cho sản phẩm Pre-order (bắt buộc cọc qua MoMo).'
                        : 'Đơn COD vượt 3.000.000đ bắt buộc xác thực mã OTP 6 số.'}
                    </div>
                  </div>
                </label>

                {needsCodOtp && (
                  <div className="space-y-2 rounded border border-brand-orange/50 bg-brand-orangeSoft p-3">
                    <div className="font-bold text-brand-navy">
                      Bắt buộc xác thực OTP cho đơn COD vượt 3.000.000đ (XAC_NHAN_COD)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={codOtpCode}
                        onChange={(e) => setCodOtpCode(e.target.value)}
                        placeholder="Nhập OTP 6 số..."
                        className="w-40 rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleRequestCodOtp}
                        className="rounded bg-brand-navy px-3 py-1.5 font-bold text-white hover:bg-brand-orange"
                      >
                        {codOtpSent ? 'Gửi lại OTP' : 'Gửi OTP về Email'}
                      </button>
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú đơn hàng (VD: bọc chống sốc kỹ 4 góc hộp)..."
                  className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                />
              </section>
            </div>

            {/* Cột phải: Tóm tắt đơn hàng, chọn voucher và nút xác nhận thanh toán */}
            <aside className="lg:col-span-5">
              <div className="space-y-4 rounded-md border border-neutral-200 bg-neutral-50 p-4">
                <h2 className="border-b border-neutral-200 pb-2 text-xs font-black uppercase tracking-wider text-brand-navy">
                  Đơn hàng ({items.length} sản phẩm)
                </h2>
                <div className="space-y-2 text-xs">
                  {items.map((it) => {
                    const isItemPre = Boolean(it.la_pre_order || it.trang_thai_hang === 'PRE_ORDER');
                    return (
                      <div key={it.ma_san_pham} className="flex justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-brand-navy">
                            {it.so_luong}× {it.ten_san_pham}
                          </div>
                          <div className="font-mono text-[11px] text-neutral-500">
                            {isItemPre
                              ? `PRE_ORDER • Cọc ${formatVnd(getPreOrderDeposit(it))}/slot`
                              : 'IN_STOCK'}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono font-bold">
                          {formatVnd(getEffectivePrice(it) * Number(it.so_luong || 1))}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Nhập mã giảm giá thủ công và chọn nhanh voucher từ hệ thống */}
                <div className="space-y-2 border-t border-neutral-200 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-brand-navy">Mã giảm giá (Voucher)</span>
                    <span className="font-mono text-[11px] text-neutral-500">
                      Hạng của bạn: <strong>{user?.hang_thanh_vien || 'NEWBIE'}</strong>
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={manualVoucherInput}
                      onChange={(e) => setManualVoucherInput(e.target.value.toUpperCase())}
                      placeholder="Nhập mã voucher..."
                      className="flex-1 rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleApplyManualVoucher}
                      className="rounded bg-brand-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-orange"
                    >
                      Áp dụng
                    </button>
                  </div>
                  {coupons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {coupons.map((c) => {
                        const eligible = userTierRank >= (TIER_RANK[c.hang_ap_dung] ?? 0);
                        const label =
                          c.loai_giam_gia === 'PHAN_TRAM'
                            ? `-${c.gia_tri_giam}%`
                            : c.loai_giam_gia === 'FREESHIP'
                              ? `Freeship ${formatVnd(c.gia_tri_giam)}`
                              : `-${formatVnd(c.gia_tri_giam)}`;
                        return (
                          <button
                            key={c.ma_voucher}
                            type="button"
                            disabled={!eligible}
                            title={`Đơn tối thiểu ${formatVnd(c.don_hang_toi_thieu)} • Hạng ${c.hang_ap_dung}`}
                            onClick={() => {
                              const next = voucherCode === c.ma_code ? '' : c.ma_code;
                              setVoucherCode(next);
                              setManualVoucherInput(next);
                            }}
                            className={`rounded border px-2 py-1 text-left font-mono text-[11px] font-bold transition ${
                              !eligible
                                ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-400'
                                : voucherCode === c.ma_code
                                  ? 'border-brand-orange bg-brand-orange text-white'
                                  : 'border-neutral-300 bg-white text-neutral-700 hover:border-brand-navy'
                            }`}
                          >
                            {c.ma_code} <span className="font-normal">({label})</span>
                            {c.hang_ap_dung !== 'TAT_CA' && (
                              <span className="ml-1 text-[10px] opacity-80">[{c.hang_ap_dung}]</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {voucherCode && selectedCoupon && !voucherUsed && (
                    <div className="text-[11px] text-amber-700">
                      Mã <strong>{selectedCoupon.ma_code}</strong> yêu cầu đơn tối thiểu{' '}
                      {formatVnd(selectedCoupon.don_hang_toi_thieu)}.
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-neutral-200 pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Tiền hàng</span>
                    <span className="font-mono">{formatVnd(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-600">
                      Phí vận chuyển ({carrier}){isSplitOrder ? ' × 2 đơn' : ''}
                    </span>
                    <span className="font-mono">{formatVnd(totalShippingFee)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Giảm giá</span>
                    <span className="font-mono font-bold">−{formatVnd(discount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-neutral-300 pt-2.5 text-sm">
                    <span className="font-black text-brand-navy">Tổng giá trị đơn</span>
                    <span className="font-mono text-lg font-black text-red-600">{formatVnd(grandTotal)}</span>
                  </div>
                  {hasPreOrder && (
                    <>
                      <div className="flex justify-between text-brand-orange">
                        <span className="font-bold">Thanh toán MoMo ngay (cọc + hàng sẵn)</span>
                        <span className="font-mono font-black">{formatVnd(momoPayNow)}</span>
                      </div>
                      <div className="flex justify-between text-neutral-500">
                        <span>Tất toán Pre-order khi hàng về</span>
                        <span className="font-mono">{formatVnd(Math.max(0, preOrderTotal - preOrderDepositDue))}</span>
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handlePlaceOrder}
                  className="w-full rounded-md bg-brand-navy py-3 text-xs font-bold text-white transition hover:bg-brand-orange disabled:opacity-50"
                >
                  {submitting
                    ? 'Đang xử lý đơn hàng...'
                    : paymentMethod === 'MOMO'
                      ? `Thanh toán ${formatVnd(momoPayNow)} qua MoMo`
                      : `Xác nhận đặt đơn COD (${formatVnd(grandTotal)})`}
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
