import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { formatVnd, resolveAssetUrl } from '../utils/format';

export default function CartPage() {
  const { cartItems, updateQuantity, removeFromCart, clearCart } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('IN_STOCK');

  const inStockItems = cartItems.filter(
    (i) => !i.la_pre_order && i.trang_thai_hang !== 'PRE_ORDER'
  );
  const preOrderItems = cartItems.filter(
    (i) => Boolean(i.la_pre_order || i.trang_thai_hang === 'PRE_ORDER')
  );

  const currentList = activeTab === 'PRE_ORDER' ? preOrderItems : inStockItems;
  const isPre = activeTab === 'PRE_ORDER';

  const unitPrice = (p) => (p.dang_flash_sale ? Number(p.gia_flash_sale) : Number(p.gia_khuyen_mai));
  const totalGoods = currentList.reduce((sum, i) => sum + unitPrice(i) * Number(i.so_luong || 1), 0);
  const totalDeposit = isPre
    ? currentList.reduce((sum, i) => {
        const dep =
          Number(i.tien_coc_pre_order || 0) > 0
            ? Number(i.tien_coc_pre_order)
            : Math.round((unitPrice(i) * Number(i.ty_le_coc_pre_order || 25)) / 100);
        return sum + dep * Number(i.so_luong || 1);
      }, 0)
    : 0;

  const handleCheckout = () => {
    const dest = `/checkout?mode=cart&group=${activeTab}`;
    if (!isAuthenticated) {
      navigate(`/dang-nhap?redirect=${encodeURIComponent(dest)}`);
      return;
    }
    navigate(dest);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-4">
          <div>
            <div className="font-mono text-xs text-neutral-500">GIỎ HÀNG ĐỒNG BỘ // TÁCH IN_STOCK &amp; PRE_ORDER</div>
            <h1 className="mt-1 flex items-center gap-2 text-xl font-black text-brand-navy">
              <ShoppingCart className="h-5 w-5 text-brand-orange" />
              Giỏ hàng của bạn ({cartItems.reduce((s, i) => s + Number(i.so_luong || 0), 0)})
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('IN_STOCK')}
              className={`rounded-md border px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'IN_STOCK'
                  ? 'border-brand-navy bg-brand-navy text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:border-brand-navy'
              }`}
            >
              Hàng Có Sẵn ({inStockItems.reduce((s, i) => s + Number(i.so_luong || 0), 0)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('PRE_ORDER')}
              className={`rounded-md border px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'PRE_ORDER'
                  ? 'border-brand-orange bg-brand-orange text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:border-brand-orange'
              }`}
            >
              Đặt Cọc Pre-order ({preOrderItems.reduce((s, i) => s + Number(i.so_luong || 0), 0)})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            {isPre && (
              <div className="rounded border border-brand-orange/40 bg-brand-orangeSoft p-3 text-xs text-brand-navy">
                <strong>Quy tắc tách đơn Pre-order:</strong> Khi thanh toán, hệ thống tự tách riêng đơn đặt cọc (MoMo) và đơn hàng có sẵn để giữ slot độc lập.
              </div>
            )}

            {currentList.length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
                <p className="text-sm font-bold text-brand-navy">
                  Nhóm {isPre ? 'Đặt cọc Pre-order' : 'Hàng Có Sẵn'} đang trống.
                </p>
                <Link
                  to="/"
                  className="mt-3 inline-block rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
                >
                  Tiếp tục chọn mô hình
                </Link>
              </div>
            ) : (
              currentList.map((item) => (
                <div
                  key={item.ma_san_pham}
                  className="flex flex-wrap items-center gap-4 rounded-md border border-neutral-200 bg-white p-3.5 sm:flex-nowrap"
                >
                  <Link
                    to={`/san-pham/${item.duong_dan_slug}`}
                    className="h-20 w-24 shrink-0 overflow-hidden rounded border border-neutral-200 bg-white p-1"
                  >
                    <img
                      src={resolveAssetUrl(item.anh_chinh)}
                      alt={item.ten_san_pham}
                      className="h-full w-full object-contain"
                    />
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[11px] text-neutral-500">
                      {item.ten_thuong_hieu || 'Nhựa Store'} {item.cap_do_grade ? `• ${item.cap_do_grade}` : ''}
                    </div>
                    <Link
                      to={`/san-pham/${item.duong_dan_slug}`}
                      className="text-sm font-bold text-brand-navy hover:text-brand-orange"
                    >
                      {item.ten_san_pham}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-baseline gap-2">
                      <span className="font-mono text-sm font-black text-red-600">
                        {formatVnd(unitPrice(item))}
                      </span>
                      {isPre && (
                        <span className="rounded bg-brand-orangeSoft px-2 py-0.5 text-xs font-bold text-brand-orange">
                          Cọc: {formatVnd(item.tien_coc_pre_order)}/slot
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center rounded border border-neutral-300">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.ma_san_pham, Number(item.so_luong) - 1)}
                        className="px-2.5 py-1 text-xs font-bold hover:bg-neutral-100"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-mono text-xs font-bold">
                        {item.so_luong}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.ma_san_pham, Number(item.so_luong) + 1)}
                        className="px-2.5 py-1 text-xs font-bold hover:bg-neutral-100"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.ma_san_pham)}
                      className="rounded border border-neutral-200 p-2 text-neutral-500 hover:border-red-500 hover:text-red-600"
                      title="Xóa khỏi giỏ"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}

            {cartItems.length > 0 && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-semibold text-neutral-500 hover:text-red-600 hover:underline"
                >
                  Làm trống toàn bộ giỏ hàng
                </button>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4">
            <div className="space-y-4 rounded-md border border-neutral-200 bg-neutral-50 p-4">
              <h2 className="border-b border-neutral-200 pb-2 text-xs font-black uppercase tracking-wider text-brand-navy">
                Tóm tắt đơn {isPre ? 'Pre-order' : 'Có sẵn'}
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-neutral-600">Số mặt hàng</span>
                  <span className="font-mono font-bold">{currentList.length} mã</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-600">Tổng tiền hàng</span>
                  <span className="font-mono font-bold">{formatVnd(totalGoods)}</span>
                </div>
                {isPre ? (
                  <>
                    <div className="flex justify-between text-brand-orange">
                      <span className="font-bold">Tiền cọc thanh toán ngay</span>
                      <span className="font-mono text-base font-black">{formatVnd(totalDeposit)}</span>
                    </div>
                    <div className="flex justify-between text-neutral-500">
                      <span>Tất toán khi hàng về</span>
                      <span className="font-mono">{formatVnd(Math.max(0, totalGoods - totalDeposit))}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between border-t border-neutral-200 pt-2.5">
                    <span className="font-bold text-brand-navy">Tạm tính</span>
                    <span className="font-mono text-lg font-black text-red-600">{formatVnd(totalGoods)}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={cartItems.length === 0}
                onClick={handleCheckout}
                className={`w-full rounded-md py-2.5 text-xs font-bold text-white transition ${
                  cartItems.length === 0
                    ? 'cursor-not-allowed bg-neutral-300 text-neutral-500'
                    : isPre
                      ? 'bg-brand-orange hover:bg-brand-orangeHover'
                      : 'bg-brand-navy hover:bg-brand-orange'
                }`}
              >
                {isPre ? 'Tiến hành Đặt cọc Pre-order →' : 'Tiến hành Thanh toán Checkout →'}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
