import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { formatVnd } from '../utils/format';

export default function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'buy-now' ? 'BUY_NOW' : 'CART';
  const navigate = useNavigate();

  const { isAuthenticated } = useAuth();
  const { cartItems, buyNowItem, fetchServerCart, showToast } = useCart();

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

  const [carrier, setCarrier] = useState('GHN');
  const [shippingFee, setShippingFee] = useState(30000);
  const [coupons, setCoupons] = useState([]);
  const [voucherCode, setVoucherCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('MOMO');
  const [note, setNote] = useState('');

  // Rule 2.5.3: COD > 3.000.000đ requires 6-digit OTP (XAC_NHAN_COD)
  const [codOtpCode, setCodOtpCode] = useState('');
  const [codOtpSent, setCodOtpSent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [momoCountdown, setMomoCountdown] = useState(20 * 60);

  const items = mode === 'BUY_NOW' && buyNowItem ? [buyNowItem] : cartItems;
  const hasPreOrder = items.some((i) => Boolean(i.la_pre_order || i.trang_thai_hang === 'PRE_ORDER'));

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/checkout');
      return;
    }
    Promise.all([
      api.get('/addresses').catch(() => ({ data: { data: [] } })),
      api.get('/catalog/coupons').catch(() => ({ data: { data: [] } })),
    ]).then(([addrRes, cpRes]) => {
      const list = addrRes.data?.data || [];
      setAddresses(list);
      const def = list.find((a) => a.la_dia_chi_mac_dinh) || list[0];
      if (def) setSelectedAddressId(def.ma_dia_chi);
      setCoupons(cpRes.data?.data || []);
    });
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (hasPreOrder) setPaymentMethod('MOMO');
  }, [hasPreOrder]);

  useEffect(() => {
    if (!selectedAddressId || items.length === 0) return;
    const totalQty = items.reduce((s, i) => s + Number(i.so_luong || 1), 0);
    const totalGoods = items.reduce(
      (s, i) => s + Number(i.dang_flash_sale ? i.gia_flash_sale : i.gia_khuyen_mai) * Number(i.so_luong || 1),
      0
    );
    api
      .post('/orders/shipping-fee', {
        ma_dia_chi: selectedAddressId,
        don_vi_van_chuyen: carrier,
        tong_tien_hang: totalGoods,
        tong_so_luong: totalQty,
      })
      .then((res) => {
        const fee = Number(res.data?.data?.fee ?? 30000);
        setShippingFee(fee);
      })
      .catch(() => setShippingFee(carrier === 'GHN' ? 30000 : 25000));
  }, [selectedAddressId, carrier, items.length]);

  useEffect(() => {
    if (!resultData?.momoPayments?.length) return undefined;
    const t = setInterval(() => {
      setMomoCountdown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resultData]);

  const subtotal = items.reduce(
    (s, i) => s + Number(i.dang_flash_sale ? i.gia_flash_sale : i.gia_khuyen_mai) * Number(i.so_luong || 1),
    0
  );

  const selectedCoupon = coupons.find((c) => c.ma_code === voucherCode);
  let discount = 0;
  if (selectedCoupon && subtotal >= Number(selectedCoupon.don_hang_toi_thieu)) {
    const v = Number(selectedCoupon.gia_tri_giam);
    if (selectedCoupon.loai_giam_gia === 'PHAN_TRAM') discount = Math.round((subtotal * v) / 100);
    else if (selectedCoupon.loai_giam_gia === 'SO_TIEN_CO_DINH') discount = Math.min(subtotal, v);
    else if (selectedCoupon.loai_giam_gia === 'FREESHIP') discount = Math.min(shippingFee, v);
  }

  const grandTotal = Math.max(0, subtotal + shippingFee - discount);
  const needsCodOtp = !hasPreOrder && paymentMethod === 'COD' && grandTotal > 3000000;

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

  const handleRequestCodOtp = async () => {
    try {
      await api.post('/auth/request-otp', { otp_loai: 'XAC_NHAN_COD' });
      setCodOtpSent(true);
      showToast('Đã gửi mã OTP 6 số xác nhận đơn COD > 3 triệu về Email');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi mã OTP');
    }
  };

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
      const payload = {
        mode,
        items:
          mode === 'BUY_NOW'
            ? items.map((i) => ({ ma_san_pham: i.ma_san_pham, so_luong: Number(i.so_luong || 1) }))
            : [],
        ma_dia_chi_giao: selectedAddressId,
        don_vi_van_chuyen: carrier,
        phuong_thuc_thanh_toan: paymentMethod,
        ma_code_voucher: voucherCode || undefined,
        phi_van_chuyen: shippingFee,
        ghi_chu_don_hang: note,
        otp_code: needsCodOtp ? codOtpCode.trim() : undefined,
      };
      const res = await api.post('/orders/checkout', payload);
      setResultData(res.data.data);
      if (mode === 'CART') await fetchServerCart();
      showToast('Tạo đơn hàng thành công!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Đặt hàng thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  // RESULT VIEW (MoMo 20-min countdown or COD Confirmed)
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
            <div className="rounded-md border border-brand-orange/40 bg-brand-orangeSoft p-4 text-xs space-y-2">
              <div className="flex items-center justify-between font-bold text-brand-navy">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-brand-orange" /> Thời hạn giữ tồn kho thanh toán MoMo (20 phút)
                </span>
                <span className="rounded bg-red-600 px-2 py-0.5 font-mono text-white">
                  {mins}:{secs}
                </span>
              </div>
              {momoPayments.map((mp) => (
                <div key={mp.ma_don_hang} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-3 border border-neutral-200">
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
                    <span className="text-neutral-500">{mp.message || 'Đang chờ cấu hình MoMo Sandbox'}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {orders.map((o) => (
              <div key={o.ma_don_hang} className="rounded border border-neutral-200 bg-neutral-50 p-3.5 text-xs space-y-1">
                <div className="flex justify-between font-bold">
                  <span className="font-mono text-brand-navy">{o.ma_hien_thi} ({o.loai_don_hang})</span>
                  <span className="font-mono text-red-600">{formatVnd(o.tong_thanh_toan)}</span>
                </div>
                <div className="text-neutral-600">
                  Giao đến: {o.ten_nguoi_nhan_snapshot} — {o.dia_chi_giao_snapshot}, {o.phuong_xa_snapshot}, {o.tinh_thanh_pho_snapshot}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/tai-khoan" className="rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange">
              Theo dõi đơn hàng trong Tài khoản
            </Link>
            <Link to="/" className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-bold text-neutral-800 hover:border-brand-navy">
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
            Không có sản phẩm nào để thanh toán.{' '}
            <Link to="/" className="font-bold text-brand-orange underline">Quay lại trang chủ</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {/* 1. Địa chỉ 2 cấp (phuong_xa, tinh_thanh_pho) */}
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
                    <div className="grid grid-cols-2 gap-2">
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
                    <div className="grid grid-cols-2 gap-2">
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
                          {a.ten_nguoi_nhan} <span className="font-mono font-normal text-neutral-500">• {a.sdt_nguoi_nhan}</span>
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
                <div className="grid grid-cols-2 gap-2">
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
                <label className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${paymentMethod === 'MOMO' ? 'border-brand-navy bg-neutral-50' : 'border-neutral-200'}`}>
                  <input
                    type="radio"
                    name="pay"
                    checked={paymentMethod === 'MOMO'}
                    onChange={() => setPaymentMethod('MOMO')}
                    className="mt-0.5 accent-brand-orange"
                  />
                  <div>
                    <div className="font-bold text-brand-navy">Ví điện tử MoMo (QR / App)</div>
                    <div className="text-neutral-500">Giữ tồn kho / slot trong 20 phút (<code>han_thanh_toan</code>).</div>
                  </div>
                </label>

                <label className={`flex items-start gap-3 rounded border p-3 ${hasPreOrder ? 'cursor-not-allowed bg-neutral-100 opacity-60' : paymentMethod === 'COD' ? 'cursor-pointer border-brand-navy bg-neutral-50' : 'cursor-pointer border-neutral-200'}`}>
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

            {/* Right Summary */}
            <aside className="lg:col-span-5">
              <div className="space-y-4 rounded-md border border-neutral-200 bg-neutral-50 p-4">
                <h2 className="border-b border-neutral-200 pb-2 text-xs font-black uppercase tracking-wider text-brand-navy">
                  Đơn hàng ({items.length} sản phẩm)
                </h2>
                <div className="space-y-2 text-xs">
                  {items.map((it) => (
                    <div key={it.ma_san_pham} className="flex justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-brand-navy">
                          {it.so_luong}× {it.ten_san_pham}
                        </div>
                        <div className="font-mono text-[11px] text-neutral-500">
                          {it.la_pre_order ? 'PRE_ORDER' : 'IN_STOCK'}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono font-bold">
                        {formatVnd(Number(it.dang_flash_sale ? it.gia_flash_sale : it.gia_khuyen_mai) * Number(it.so_luong || 1))}
                      </span>
                    </div>
                  ))}
                </div>

                {coupons.length > 0 && (
                  <div className="space-y-2 border-t border-neutral-200 pt-3">
                    <div className="text-xs font-bold text-brand-navy">Mã giảm giá</div>
                    <div className="flex flex-wrap gap-1.5">
                      {coupons.map((c) => (
                        <button
                          key={c.ma_voucher}
                          type="button"
                          onClick={() => setVoucherCode(voucherCode === c.ma_code ? '' : c.ma_code)}
                          className={`rounded border px-2 py-1 font-mono text-[11px] font-bold ${
                            voucherCode === c.ma_code
                              ? 'border-brand-orange bg-brand-orange text-white'
                              : 'border-neutral-300 bg-white text-neutral-700 hover:border-brand-navy'
                          }`}
                        >
                          {c.ma_code}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 border-t border-neutral-200 pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Tiền hàng</span>
                    <span className="font-mono">{formatVnd(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Phí vận chuyển ({carrier})</span>
                    <span className="font-mono">{formatVnd(shippingFee)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Giảm giá</span>
                    <span className="font-mono font-bold">−{formatVnd(discount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-neutral-300 pt-2.5 text-sm">
                    <span className="font-black text-brand-navy">Tổng thanh toán</span>
                    <span className="font-mono text-lg font-black text-red-600">{formatVnd(grandTotal)}</span>
                  </div>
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
                      ? `Thanh toán ${formatVnd(grandTotal)} qua MoMo`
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
