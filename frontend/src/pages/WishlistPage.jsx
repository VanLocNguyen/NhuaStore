/**
 * @file WishlistPage.jsx
 * @description Trang danh sách Sản phẩm yêu thích (`/yeu-thich`).
 * Hỗ trợ lọc theo trạng thái (Tất cả / Có sẵn / Pre-order), mua nhanh từng sản phẩm
 * và thêm hàng loạt toàn bộ sản phẩm có sẵn vào giỏ hàng.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import ProductCard from '../components/ProductCard';

/**
 * Component trang quản lý danh sách sản phẩm yêu thích của người dùng.
 * @returns {JSX.Element} Bộ lọc trạng thái, nút thêm nhanh hàng loạt và lưới `ProductCard`.
 */
export default function WishlistPage() {
  const {
    wishlistItems,
    wishlistIds,
    toggleWishlist,
    addToCart,
    setBuyNowItem,
    compareIds,
    toggleCompare,
    showToast,
  } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('ALL');

  // Lọc danh sách yêu thích theo tab trạng thái người dùng đang chọn
  const filtered = wishlistItems.filter((p) => {
    const isPre = Boolean(p.la_pre_order || p.trang_thai_hang === 'PRE_ORDER');
    if (filter === 'CO_SAN') return !isPre && p.trang_thai_hang !== 'HET_HANG' && Number(p.so_luong_kha_dung || 0) > 0;
    if (filter === 'PRE_ORDER') return isPre;
    return true;
  });

  /**
   * Lưu sản phẩm vào chế độ "Mua ngay" (số lượng 1) và chuyển sang trang Checkout
   * (hoặc chuyển tới trang Đăng nhập kèm redirect nếu chưa đăng nhập).
   * @param {Object} product - Sản phẩm cần mua ngay / đặt cọc ngay.
   */
  const handleQuickBuy = (product) => {
    setBuyNowItem({ ...product, so_luong: 1 });
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/checkout?mode=buy-now');
      return;
    }
    navigate('/checkout?mode=buy-now');
  };

  /**
   * Duyệt và thêm lần lượt tất cả sản phẩm có sẵn (không phải Pre-order và còn tồn kho)
   * trong danh sách yêu thích vào giỏ hàng.
   */
  const addAllInStock = async () => {
    const inStock = wishlistItems.filter(
      (p) => !p.la_pre_order && p.trang_thai_hang !== 'PRE_ORDER' && Number(p.so_luong_kha_dung || 0) > 0
    );
    if (!inStock.length) {
      showToast('Không có sản phẩm có sẵn nào trong danh sách yêu thích');
      return;
    }
    for (const p of inStock) {
      await addToCart(p, 1);
    }
    showToast(`Đã thêm ${inStock.length} sản phẩm có sẵn vào giỏ hàng`);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-4">
          <div>
            <Link to="/" className="text-xs font-semibold text-neutral-500 hover:text-brand-orange">
              ← Quay lại Trang chủ
            </Link>
            <h1 className="mt-1 flex items-center gap-2 text-xl font-black tracking-tight text-brand-navy">
              <Heart className="h-5 w-5 fill-red-600 text-red-600" />
              <span>Sản phẩm yêu thích ({wishlistItems.length})</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-md border border-neutral-300 text-xs">
              {[
                ['ALL', 'Tất cả'],
                ['CO_SAN', 'Có sẵn'],
                ['PRE_ORDER', 'Pre-order'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`px-3 py-1.5 font-semibold ${
                    filter === k
                      ? 'bg-brand-navy text-white'
                      : 'bg-white text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={addAllInStock}
              className="rounded-md bg-brand-orange px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-orangeHover"
            >
              Thêm tất cả hàng có sẵn vào giỏ
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-12 text-center">
            <Heart className="mx-auto mb-3 h-10 w-10 text-neutral-300" />
            <p className="text-sm font-bold text-brand-navy">Danh sách yêu thích đang trống</p>
            <p className="mt-1 text-xs text-neutral-500">
              Bấm biểu tượng trái tim ở góc trên bên phải mỗi sản phẩm để lưu lại mẫu yêu thích.
            </p>
            <Link
              to="/"
              className="mt-4 inline-block rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
            >
              Khám phá mô hình ngay
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filtered.map((product) => (
              <ProductCard
                key={product.ma_san_pham}
                product={product}
                onAddToCart={addToCart}
                onQuickBuy={handleQuickBuy}
                isCompared={compareIds.includes(product.ma_san_pham)}
                onToggleCompare={toggleCompare}
                isWishlisted={wishlistIds.includes(product.ma_san_pham)}
                onToggleWishlist={toggleWishlist}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
