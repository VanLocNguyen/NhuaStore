/**
 * @file CartPage.jsx
 * @description Trang Giỏ hàng (`/gio-hang`) tự động phân tách sản phẩm thành 2 nhóm độc lập:
 * Hàng Có Sẵn (`IN_STOCK`) và Đặt Cọc Pre-order (`PRE_ORDER`).
 * Cho phép điều chỉnh số lượng, xóa từng sản phẩm hoặc làm trống giỏ, xem tạm tính/tiền cọc
 * và chuyển sang quy trình thanh toán Checkout.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { formatVnd, getEffectivePrice, getPreOrderDeposit, handleImgError, resolveAssetUrl } from '../utils/format';

/**
 * Component trang Giỏ hàng với 2 tab tách biệt giữa hàng có sẵn và hàng đặt trước.
 * @returns {JSX.Element} Danh sách sản phẩm trong giỏ và bảng tóm tắt đơn hàng.
 */
export default function CartPage() {
  const { cartItems, updateQuantity, removeFromCart, clearCart } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('IN_STOCK');
  // Lưu danh sách mã sản phẩm bị bỏ tích (mặc định tất cả sản phẩm trong giỏ đều được tích chọn)
  const [unselectedIds, setUnselectedIds] = useState(() => new Set());

  // Phân nhóm sản phẩm trong giỏ thành hàng có sẵn và hàng Pre-order
  const inStockItems = cartItems.filter(
    (i) => !i.la_pre_order && i.trang_thai_hang !== 'PRE_ORDER'
  );
  const preOrderItems = cartItems.filter(
    (i) => Boolean(i.la_pre_order || i.trang_thai_hang === 'PRE_ORDER')
  );

  // Xác định danh sách đang hiển thị theo tab và kiểm tra xem giỏ có đồng thời cả 2 nhóm không
  const currentList = activeTab === 'PRE_ORDER' ? preOrderItems : inStockItems;
  const isPre = activeTab === 'PRE_ORDER';

  // Lọc các sản phẩm được tích chọn trong tab hiện tại và trên toàn giỏ
  const selectedCurrentList = currentList.filter((i) => !unselectedIds.has(i.ma_san_pham));
  const selectedInStock = inStockItems.filter((i) => !unselectedIds.has(i.ma_san_pham));
  const selectedPreOrder = preOrderItems.filter((i) => !unselectedIds.has(i.ma_san_pham));
  const selectedAll = cartItems.filter((i) => !unselectedIds.has(i.ma_san_pham));
  const hasBothGroups = selectedInStock.length > 0 && selectedPreOrder.length > 0;
  const allCurrentSelected = currentList.length > 0 && selectedCurrentList.length === currentList.length;

  const toggleSelectItem = (productId) => {
    setUnselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleSelectAllCurrent = () => {
    setUnselectedIds((prev) => {
      const next = new Set(prev);
      if (allCurrentSelected) {
        currentList.forEach((i) => next.add(i.ma_san_pham));
      } else {
        currentList.forEach((i) => next.delete(i.ma_san_pham));
      }
      return next;
    });
  };

  // Tính tổng tiền hàng và tổng tiền đặt cọc chỉ trên các sản phẩm được tích chọn
  const totalGoods = selectedCurrentList.reduce((sum, i) => sum + getEffectivePrice(i) * Number(i.so_luong || 1), 0);
  const totalDeposit = isPre
    ? selectedCurrentList.reduce((sum, i) => sum + getPreOrderDeposit(i) * Number(i.so_luong || 1), 0)
    : 0;

  /**
   * Điều hướng sang trang Checkout kèm danh sách mã sản phẩm được tích chọn;
   * nếu chưa đăng nhập sẽ chuyển qua `/dang-nhap` với tham số `redirect`.
   */
  const handleCheckout = () => {
    const checkoutItems = hasBothGroups ? selectedAll : selectedCurrentList;
    if (checkoutItems.length === 0) return;
    const selectedParam = encodeURIComponent(checkoutItems.map((i) => i.ma_san_pham).join(','));
    const dest = `/checkout?mode=cart&group=${activeTab}&selected=${selectedParam}`;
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

        {/* Cảnh báo khi giỏ hàng chứa song song cả hàng có sẵn và Pre-order */}
        {hasBothGroups && (
          <div className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Lưu ý tự động tách đơn:</strong> Giỏ hàng đang có cả <strong>Hàng Có Sẵn</strong> ({inStockItems.length} mã) và <strong>Pre-order</strong> ({preOrderItems.length} mã). Khi sang bước Thanh toán, hệ thống sẽ tự động tách thành <strong>2 đơn hàng độc lập</strong> (mỗi đơn có phí vận chuyển riêng và đơn Pre-order bắt buộc đặt cọc qua MoMo).
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            {isPre && (
              <div className="rounded border border-brand-orange/40 bg-brand-orangeSoft p-3 text-xs text-brand-navy">
                <strong>Quy tắc đặt cọc Pre-order:</strong> Bắt buộc đặt cọc trực tuyến qua MoMo để giữ slot. Khi hàng về kho, bạn sẽ nhận Email nhắc tất toán phần còn lại trong 7 ngày.
              </div>
            )}

            {currentList.length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
                <p className="text-sm font-bold text-brand-navy">
                  Nhóm {isPre ? 'Đặt cọc Pre-order' : 'Hàng Có Sẵn'} đang trống.
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {isPre && inStockItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('IN_STOCK')}
                      className="rounded-md border border-brand-navy px-4 py-2 text-xs font-bold text-brand-navy hover:bg-neutral-100"
                    >
                      Xem nhóm Hàng Có Sẵn ({inStockItems.length})
                    </button>
                  )}
                  {!isPre && preOrderItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('PRE_ORDER')}
                      className="rounded-md border border-brand-orange px-4 py-2 text-xs font-bold text-brand-orange hover:bg-brand-orangeSoft"
                    >
                      Xem nhóm Pre-order ({preOrderItems.length})
                    </button>
                  )}
                  <Link
                    to="/"
                    className="inline-block rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
                  >
                    Tiếp tục chọn mô hình
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-md border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 font-bold text-brand-navy">
                    <input
                      type="checkbox"
                      checked={allCurrentSelected}
                      onChange={toggleSelectAllCurrent}
                      className="h-4 w-4 cursor-pointer accent-brand-orange"
                    />
                    Chọn tất cả ({selectedCurrentList.length}/{currentList.length} sản phẩm)
                  </label>
                </div>
                {currentList.map((item) => {
                  const isChecked = !unselectedIds.has(item.ma_san_pham);
                  return (
                    <div
                      key={item.ma_san_pham}
                      className={`flex flex-wrap items-center gap-4 rounded-md border p-3.5 transition sm:flex-nowrap ${
                        isChecked ? 'border-neutral-200 bg-white' : 'border-neutral-200 bg-neutral-50/70 opacity-75'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectItem(item.ma_san_pham)}
                        aria-label={`Chọn ${item.ten_san_pham}`}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-brand-orange"
                      />
                      <Link
                        to={`/san-pham/${item.duong_dan_slug}`}
                        className="h-20 w-24 shrink-0 overflow-hidden rounded border border-neutral-200 bg-white p-1"
                      >
                        <img
                          src={resolveAssetUrl(item.anh_chinh)}
                          alt={item.ten_san_pham}
                          onError={handleImgError}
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
                            {formatVnd(getEffectivePrice(item))}
                          </span>
                          {isPre && (
                            <span className="rounded bg-brand-orangeSoft px-2 py-0.5 text-xs font-bold text-brand-orange">
                              Cọc: {formatVnd(getPreOrderDeposit(item))}/slot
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
                  );
                })}
              </>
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

          {/* Cột tóm tắt giá trị nhóm hàng hiện tại và nút tiến hành thanh toán */}
          <aside className="lg:col-span-4">
            <div className="space-y-4 rounded-md border border-neutral-200 bg-neutral-50 p-4">
              <h2 className="border-b border-neutral-200 pb-2 text-xs font-black uppercase tracking-wider text-brand-navy">
                Tóm tắt đơn {isPre ? 'Pre-order' : 'Có sẵn'}
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-neutral-600">Số mặt hàng đã chọn</span>
                  <span className="font-mono font-bold">{selectedCurrentList.length} mã</span>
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
                disabled={selectedCurrentList.length === 0}
                onClick={handleCheckout}
                className={`w-full rounded-md py-2.5 text-xs font-bold text-white transition ${
                  selectedCurrentList.length === 0
                    ? 'cursor-not-allowed bg-neutral-300 text-neutral-500'
                    : isPre
                      ? 'bg-brand-orange hover:bg-brand-orangeHover'
                      : 'bg-brand-navy hover:bg-brand-orange'
                }`}
              >
                {hasBothGroups
                  ? 'Thanh toán toàn bộ giỏ (Tự tách 2 đơn) →'
                  : isPre
                    ? 'Tiến hành Đặt cọc Pre-order →'
                    : 'Tiến hành Thanh toán Checkout →'}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
