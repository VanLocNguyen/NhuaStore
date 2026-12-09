/**
 * @file ProductCard.jsx
 * @description Thẻ hiển thị sản phẩm mô hình dùng trên trang chủ, danh sách yêu thích và gợi ý liên quan.
 * Hiển thị ảnh, nhãn trạng thái (Hết hàng / Flash Sale / Pre-Order / Có sẵn), cấp độ Grade,
 * giá bán hiện hành, tồn kho/tiền cọc cùng các nút thao tác: Yêu thích, Mua ngay/Đặt cọc, Thêm giỏ, So sánh.
 */

import { Link } from 'react-router-dom';
import { ShoppingCart, Zap, Clock, Scale, Heart } from 'lucide-react';
import { formatVnd, getEffectivePrice, getPreOrderDeposit, handleImgError, resolveAssetUrl } from '../utils/format';

/**
 * ProductCard chuẩn Japanese Minimal (Hướng A: Navy #151D2A + Runner Orange #CA743E + Hobby Red #DC2626)
 * - Góc trên phải: Trái tim Yêu thích
 * - Hàng nút chính: Mua ngay / Đặt cọc ngay
 * - Hàng nút phụ: Thêm giỏ + So sánh
 *
 * @param {Object} props - Props truyền vào thẻ sản phẩm.
 * @param {Object} props.product - Dữ liệu chi tiết sản phẩm cần hiển thị.
 * @param {Function} [props.onAddToCart] - Callback khi bấm "Thêm giỏ".
 * @param {Function} [props.onQuickBuy] - Callback khi bấm "Mua ngay" hoặc "Đặt cọc ngay".
 * @param {boolean} [props.isCompared] - Đánh dấu sản phẩm có đang nằm trong danh sách so sánh không.
 * @param {Function} [props.onToggleCompare] - Callback bật/tắt sản phẩm trong danh sách so sánh.
 * @param {boolean} [props.isWishlisted] - Đánh dấu sản phẩm có đang trong Yêu thích không.
 * @param {Function} [props.onToggleWishlist] - Callback bật/tắt trạng thái Yêu thích.
 * @returns {JSX.Element} Thẻ sản phẩm hoàn chỉnh.
 */
export default function ProductCard({
  product,
  onAddToCart,
  onQuickBuy,
  isCompared,
  onToggleCompare,
  isWishlisted,
  onToggleWishlist,
}) {
  // Xác định trạng thái kinh doanh của sản phẩm (Pre-Order, Flash Sale, Hết hàng/Hết slot)
  const isPreOrder = Boolean(product.la_pre_order || product.trang_thai_hang === 'PRE_ORDER');
  const isFlashSale = Boolean(product.dang_flash_sale);
  const isOutOfStock = isPreOrder
    ? Number(product.so_slot_pre_order || 0) <= 0
    : product.trang_thai_hang === 'HET_HANG' || Number(product.so_luong_kha_dung || 0) <= 0;

  // Tính giá hiệu lực hiện tại và kiểm tra xem có đang giảm so với giá niêm yết hay không
  const displayPrice = getEffectivePrice(product);
  const hasDiscount = Number(displayPrice) < Number(product.gia_niem_yet);

  /**
   * Render nhãn (badge) trạng thái chính ở góc trên trái ảnh theo thứ tự ưu tiên:
   * Hết hàng > Flash Sale > Pre-Order > Có sẵn.
   * @returns {JSX.Element} Badge trạng thái sản phẩm.
   */
  const renderBadge = () => {
    if (isOutOfStock) {
      return (
        <span className="rounded bg-neutral-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
          HẾT HÀNG
        </span>
      );
    }
    if (isFlashSale) {
      return (
        <span className="inline-flex items-center gap-0.5 rounded bg-red-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
          <Zap className="h-3 w-3" /> FLASH SALE
        </span>
      );
    }
    if (isPreOrder) {
      return (
        <span className="inline-flex items-center gap-0.5 rounded bg-brand-orange px-2 py-0.5 font-mono text-[11px] font-bold text-white">
          <Clock className="h-3 w-3" /> PRE-ORDER
        </span>
      );
    }
    return (
      <span className="rounded bg-brand-navy px-2 py-0.5 font-mono text-[11px] font-bold text-white">
        CÓ SẴN
      </span>
    );
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white transition hover:border-brand-navy hover:shadow-sm">
      {/* Image Stage */}
      <div className="relative aspect-[4/3] overflow-hidden border-b border-neutral-100 bg-white">
        <Link to={`/san-pham/${product.duong_dan_slug}`} className="block h-full w-full">
          <img
            src={resolveAssetUrl(product.anh_chinh)}
            alt={product.ten_san_pham}
            onError={handleImgError}
            className="h-full w-full object-contain p-2 transition duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        </Link>

        {/* Top-left Status & Grade Badges */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
          {renderBadge()}
          {product.cap_do_grade && (
            <span className="rounded border border-neutral-300 bg-white/95 px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-navy">
              {product.cap_do_grade}
            </span>
          )}
        </div>

        {/* Top-right Heart Wishlist Icon */}
        {onToggleWishlist && (
          <button
            type="button"
            onClick={() => onToggleWishlist(product)}
            title={isWishlisted ? 'Bỏ khỏi danh sách Yêu thích' : 'Lưu vào Yêu thích'}
            aria-label="Yêu thích"
            className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border shadow-sm transition active:scale-110 ${
              isWishlisted
                ? 'border-red-200 bg-red-50 text-red-600'
                : 'border-neutral-200 bg-white/95 text-neutral-500 hover:border-red-300 hover:text-red-600'
            }`}
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-red-600 text-red-600' : ''}`} />
          </button>
        )}
      </div>

      {/* Info & Actions */}
      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-neutral-500">
          <span className="truncate">{product.ten_thuong_hieu || 'Nhựa Store'}</span>
          {product.ti_le_scale && <span className="shrink-0">{product.ti_le_scale}</span>}
        </div>

        <Link
          to={`/san-pham/${product.duong_dan_slug}`}
          className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-snug text-brand-navy hover:text-brand-orange"
        >
          {product.ten_san_pham}
        </Link>

        <div className="mt-2.5">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-base font-black text-red-600">
              {formatVnd(displayPrice)}
            </span>
            {hasDiscount && (
              <span className="font-mono text-xs text-neutral-400 line-through">
                {formatVnd(product.gia_niem_yet)}
              </span>
            )}
          </div>

          {isPreOrder && !isOutOfStock ? (
            <p className="mt-1 text-xs font-semibold text-brand-orange">
              Cọc {formatVnd(getPreOrderDeposit(product))} • Còn {product.so_slot_pre_order} slot
            </p>
          ) : (
            <p className="mt-1 text-xs text-neutral-500">
              {isOutOfStock
                ? 'Tạm hết tồn khả dụng'
                : `Kho khả dụng: ${product.so_luong_kha_dung} hộp`}
            </p>
          )}
        </div>

        {/* 3 Required Buttons: Mua ngay / Đặt cọc + Thêm giỏ + So sánh */}
        <div className="mt-auto space-y-1.5 pt-3.5">
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={() => onQuickBuy?.(product)}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition ${
              isOutOfStock
                ? 'cursor-not-allowed bg-neutral-200 text-neutral-500'
                : isPreOrder
                  ? 'bg-brand-orange text-white hover:bg-brand-orangeHover'
                  : 'bg-brand-navy text-white hover:bg-brand-orange'
            }`}
          >
            {isOutOfStock ? (
              'Hết hàng'
            ) : isPreOrder ? (
              <>
                <Clock className="h-3.5 w-3.5" /> Đặt cọc ngay
              </>
            ) : (
              <>
                <Zap className="h-3.5 w-3.5" /> Mua ngay
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => onAddToCart?.(product)}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold transition ${
                isOutOfStock
                  ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-400'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:border-brand-navy hover:bg-neutral-50'
              }`}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Thêm giỏ</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleCompare?.(product.ma_san_pham)}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold transition ${
                isCompared
                  ? 'border-brand-orange bg-brand-orangeSoft text-brand-orange'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:border-brand-navy hover:bg-neutral-50'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span>{isCompared ? 'Đã chọn' : 'So sánh'}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
