/**
 * @file ProductDetailPage.jsx
 * @description Trang chi tiết sản phẩm mô hình lắp ráp của Nhựa Store.
 * Hiển thị bộ sưu tập ảnh chia 4 nhóm (hộp, mô hình, runner, phụ kiện), giá bán & Flash Sale,
 * tiến độ Pre-order 3 giai đoạn & tồn kho 2 lớp, nút Mua ngay / Thêm giỏ / So sánh / Yêu thích / Zalo OA,
 * mô tả & thông số kỹ thuật thu gọn/mở rộng, đánh giá xác thực từ khách đã mua,
 * sản phẩm liên quan và lịch sử sản phẩm đã xem.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Heart,
  ShoppingCart,
  Scale,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Video,
  Package,
  Truck,
  Star,
} from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import ProductCard from '../components/ProductCard';
import {
  formatVnd,
  formatDate,
  getEffectivePrice,
  getPreOrderDeposit,
  handleImgError,
  resolveAssetUrl,
  PREORDER_STAGE_LABELS,
  DIFFICULTY_LABELS,
  IMAGE_GROUP_LABELS,
  parseMultilineItems,
} from '../utils/format';
import { getZaloChatUrl } from '../utils/zalo';

/**
 * Component trang Chi tiết sản phẩm (route `/san-pham/:slug`).
 * Tải thông tin sản phẩm theo `slug`, tự động ghi nhận lịch sử đã xem và gợi ý sản phẩm cùng danh mục.
 *
 * @returns {JSX.Element} Giao diện chi tiết sản phẩm hoặc trạng thái đang tải / báo lỗi.
 */
export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const {
    addToCart,
    setBuyNowItem,
    compareIds,
    toggleCompare,
    wishlistIds,
    toggleWishlist,
    recentlyViewed,
    recordRecentlyViewed,
    showToast,
  } = useCart();

  // State dữ liệu sản phẩm, thư viện ảnh, số lượng mua và tùy chọn mở rộng / lọc đánh giá
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [imgGroup, setImgGroup] = useState('ALL');
  const [imgIdx, setImgIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [descExpanded, setDescExpanded] = useState(true);
  const [specExpanded, setSpecExpanded] = useState(true);
  const [reviewFilter, setReviewFilter] = useState('ALL');

  // Tải chi tiết sản phẩm theo slug, ghi nhận vào danh sách đã xem và tải sản phẩm liên quan cùng danh mục
  useEffect(() => {
    let active = true;
    window.scrollTo(0, 0);
    setLoading(true);
    setError('');
    setImgGroup('ALL');
    setImgIdx(0);
    setQty(1);
    setDescExpanded(true);

    api
      .get(`/products/${slug}`)
      .then((res) => {
        if (!active) return;
        const data = res.data?.data;
        setProduct(data);
        recordRecentlyViewed(data);

        // Tải tối đa 5 sản phẩm liên quan khác mã nằm cùng danh mục
        if (data?.ma_danh_muc) {
          api
            .get('/products', { params: { danh_muc: data.ma_danh_muc, limit: 6 } })
            .then((relRes) => {
              if (!active) return;
              const list = (relRes.data?.data?.items || []).filter(
                (i) => i.ma_san_pham !== data.ma_san_pham
              );
              setRelated(list.slice(0, 5));
            })
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.response?.data?.message || 'Không tìm thấy sản phẩm.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Hủy cập nhật state khi đổi slug nhanh hoặc rời trang
    return () => {
      active = false;
    };
  }, [slug]);

  // Hiển thị skeleton khi đang tải dữ liệu sản phẩm
  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="h-96 animate-pulse rounded-lg bg-white border border-neutral-200" />
      </main>
    );
  }

  // Hiển thị thông báo lỗi nếu không tìm thấy sản phẩm
  if (error || !product) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center">
          <p className="text-sm font-bold text-brand-navy">{error || 'Không tìm thấy sản phẩm'}</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
          >
            ← Quay lại Trang chủ
          </Link>
        </div>
      </main>
    );
  }

  // Chuẩn hóa danh sách ảnh theo 4 nhóm (Ảnh hộp, Mô hình, Runner, Phụ kiện) và ảnh đang chọn
  const allImages =
    product.hinh_anh?.length > 0
      ? product.hinh_anh
      : [{ ma_hinh_anh: 'fallback', duong_dan_anh: '/logo-nhua-store.jpg', loai_hinh_anh: 'ANH_HOP' }];
  const availableGroups = ['ANH_HOP', 'ANH_MO_HINH', 'ANH_RUNNER', 'ANH_PHU_KIEN'].filter((g) =>
    allImages.some((im) => im.loai_hinh_anh === g)
  );
  const images =
    imgGroup === 'ALL'
      ? allImages
      : allImages.filter((im) => im.loai_hinh_anh === imgGroup);
  const safeImages = images.length > 0 ? images : allImages;
  const currentImg = safeImages[imgIdx] || safeImages[0];

  // Tính toán trạng thái hàng (Pre-order / Flash Sale / Hết hàng), tồn kho tối đa và đơn giá hiển thị
  const isPreOrder = Boolean(product.la_pre_order || product.trang_thai_hang === 'PRE_ORDER');
  const isFlashSale = Boolean(product.dang_flash_sale);
  const isOutOfStock = isPreOrder
    ? Number(product.so_slot_pre_order || 0) <= 0
    : product.trang_thai_hang === 'HET_HANG' || Number(product.so_luong_kha_dung || 0) <= 0;
  const maxQty = Math.max(1, isPreOrder ? Number(product.so_slot_pre_order || 0) : Number(product.so_luong_kha_dung || 0));

  const displayPrice = getEffectivePrice(product);
  const listPrice = Number(product.gia_niem_yet);
  const depositPerUnit = getPreOrderDeposit(product);

  const isWishlisted = wishlistIds.includes(product.ma_san_pham);
  const isCompared = compareIds.includes(product.ma_san_pham);

  // Quy đổi tiến độ Pre-order sang chỉ số bước (1: Đặt NSX, 2: Vận chuyển, 3: Hàng về kho)
  const stageStep =
    product.tien_do_pre_order === 'HANG_VE_KHO'
      ? 3
      : product.tien_do_pre_order === 'VAN_CHUYEN'
        ? 2
        : 1;

  // Lọc danh sách đánh giá theo tab đang chọn (Tất cả / Có ảnh thành phẩm / 5 sao)
  const reviews = (product.danh_gia || []).filter((r) => {
    if (reviewFilter === 'PHOTO') return Boolean(r.link_anh_thanh_pham);
    if (reviewFilter === '5STAR') return Number(r.so_sao) === 5;
    return true;
  });

  /**
   * Đưa sản phẩm cùng số lượng đã chọn vào luồng thanh toán Mua ngay (`BUY_NOW`).
   * Điều hướng tới trang đăng nhập trước nếu người dùng chưa xác thực.
   *
   * @param {Object} [target=product] - Sản phẩm cần mua ngay.
   * @param {number} [quantity=qty] - Số lượng đặt mua.
   */
  const handleQuickBuy = (target = product, quantity = qty) => {
    setBuyNowItem({ ...target, so_luong: quantity });
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/checkout?mode=buy-now');
      return;
    }
    navigate('/checkout?mode=buy-now');
  };

  // Lọc tối đa 5 sản phẩm đã xem gần đây (loại trừ chính sản phẩm hiện tại)
  const recentFiltered = recentlyViewed
    .filter((i) => i.ma_san_pham !== product.ma_san_pham)
    .slice(0, 5);

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
      {/* Thanh điều hướng Breadcrumb */}
      <nav className="text-xs text-neutral-500">
        <Link to="/" className="hover:text-brand-orange">Trang chủ</Link>
        <span className="mx-1.5">/</span>
        <Link to={`/?danh_muc=${product.ma_danh_muc}`} className="hover:text-brand-orange">
          {product.ten_danh_muc}
        </Link>
        <span className="mx-1.5">/</span>
        <span className="font-semibold text-brand-navy">{product.ten_san_pham}</span>
      </nav>

      {/* Khối Hero 3 cột: Thư viện ảnh | Thông tin & Mua hàng | Cam kết bán hàng */}
      <section className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột 1 (5 cột): Tab phân loại 4 nhóm ảnh + Danh sách ảnh thu nhỏ + Ảnh chính */}
          <div className="space-y-2.5 lg:col-span-5">
            {availableGroups.length > 1 && (
              <div className="flex flex-wrap gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => { setImgGroup('ALL'); setImgIdx(0); }}
                  className={`rounded border px-2 py-1 font-bold transition ${
                    imgGroup === 'ALL'
                      ? 'border-brand-navy bg-brand-navy text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-brand-navy'
                  }`}
                >
                  Tất cả ({allImages.length})
                </button>
                {availableGroups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => { setImgGroup(g); setImgIdx(0); }}
                    className={`rounded border px-2 py-1 font-bold transition ${
                      imgGroup === g
                        ? 'border-brand-orange bg-brand-orange text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-brand-navy'
                    }`}
                  >
                    {IMAGE_GROUP_LABELS[g] || g} ({allImages.filter((im) => im.loai_hinh_anh === g).length})
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
              <div className="flex shrink-0 gap-2 overflow-x-auto no-scrollbar sm:max-h-[340px] sm:w-16 sm:flex-col sm:overflow-y-auto">
                {safeImages.map((im, idx) => (
                  <button
                    key={im.ma_hinh_anh}
                    type="button"
                    onClick={() => setImgIdx(idx)}
                    title={IMAGE_GROUP_LABELS[im.loai_hinh_anh] || im.loai_hinh_anh}
                    className={`h-14 w-16 shrink-0 overflow-hidden rounded border-2 bg-white transition sm:h-16 sm:w-16 ${
                      idx === imgIdx
                        ? 'border-brand-navy'
                        : 'border-neutral-200 opacity-75 hover:border-neutral-400 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={resolveAssetUrl(im.duong_dan_anh)}
                      alt={IMAGE_GROUP_LABELS[im.loai_hinh_anh] || im.loai_hinh_anh}
                      onError={handleImgError}
                      className="h-full w-full object-contain p-0.5"
                    />
                  </button>
                ))}
              </div>

              <div className="relative aspect-[4/3] flex-1 overflow-hidden rounded-md border border-neutral-200 bg-white">
                <img
                  src={resolveAssetUrl(currentImg.duong_dan_anh)}
                  alt={product.ten_san_pham}
                  onError={handleImgError}
                  className="h-full w-full object-contain p-2"
                />

                {currentImg.loai_hinh_anh && (
                  <span className="absolute left-2.5 top-2.5 rounded bg-brand-navy/80 px-2 py-0.5 text-[10px] font-bold text-white">
                    {IMAGE_GROUP_LABELS[currentImg.loai_hinh_anh] || currentImg.loai_hinh_anh}
                  </span>
                )}

                {/* Nút yêu thích (Wishlist) góc trên bên phải ảnh */}
                <button
                  type="button"
                  onClick={() => toggleWishlist(product)}
                  title={isWishlisted ? 'Bỏ khỏi Yêu thích' : 'Lưu vào Yêu thích'}
                  className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border shadow-sm transition active:scale-110 ${
                    isWishlisted
                      ? 'border-red-200 bg-red-50 text-red-600'
                      : 'border-neutral-200 bg-white/95 text-neutral-600 hover:border-red-400 hover:text-red-600'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-red-600 text-red-600' : ''}`} />
                </button>

                {safeImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setImgIdx((i) => (i - 1 + safeImages.length) % safeImages.length)}
                      aria-label="Ảnh trước"
                      className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-neutral-200 bg-white/90 text-brand-navy shadow hover:bg-brand-navy hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImgIdx((i) => (i + 1) % safeImages.length)}
                      aria-label="Ảnh tiếp theo"
                      className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-neutral-200 bg-white/90 text-brand-navy shadow hover:bg-brand-navy hover:text-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <span className="absolute bottom-2 right-2 rounded bg-brand-navy/80 px-2 py-0.5 font-mono text-[11px] text-white">
                      {imgIdx + 1}/{safeImages.length}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Cột 2 (4 cột): Tên sản phẩm, trạng thái, giá, số lượng & các nút thao tác mua */}
          <div className="space-y-3 lg:col-span-4">
            <div>
              <h1 className="text-lg font-black leading-snug tracking-tight text-brand-navy">
                {product.ten_san_pham}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {isOutOfStock ? (
                  <span className="rounded bg-neutral-600 px-2 py-0.5 text-xs font-bold text-white">
                    Hết hàng
                  </span>
                ) : isPreOrder ? (
                  <span className="rounded bg-brand-orange px-2 py-0.5 text-xs font-bold text-white">
                    Pre-order
                  </span>
                ) : (
                  <span className="rounded bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">
                    Còn hàng
                  </span>
                )}
                {isFlashSale && (
                  <span className="rounded bg-red-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    FLASH SALE • Còn {product.flash_sale_so_luong} suất
                  </span>
                )}
              </div>
              <div className="mt-2 text-xs text-neutral-600">
                Thương hiệu: <strong className="text-brand-navy">{product.ten_thuong_hieu}</strong>
                {product.cap_do_grade && (
                  <>
                    <span className="mx-1.5 text-neutral-300">|</span>
                    Loại: <strong className="font-mono text-brand-navy">{product.cap_do_grade}</strong>
                  </>
                )}
                {product.ti_le_scale && (
                  <>
                    <span className="mx-1.5 text-neutral-300">|</span>
                    Tỉ lệ: <strong className="font-mono text-brand-navy">{product.ti_le_scale}</strong>
                  </>
                )}
              </div>
            </div>

            {/* Giá bán hiệu lực và giá niêm yết (nếu có giảm giá) */}
            <div className="flex items-baseline gap-2.5 pt-1">
              <span className="font-mono text-2xl font-black text-red-600">
                {formatVnd(displayPrice)}
              </span>
              {displayPrice < listPrice && (
                <>
                  <span className="font-mono text-xs text-neutral-400 line-through">
                    {formatVnd(listPrice)}
                  </span>
                  <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-xs font-bold text-red-600">
                    -{Math.round((1 - displayPrice / listPrice) * 100)}%
                  </span>
                </>
              )}
            </div>

            {/* Trạng thái bán & thanh tiến độ 3 giai đoạn Pre-order */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-600">Trạng thái bán:</div>
              <div className="flex flex-wrap gap-2">
                <span
                  className={`inline-flex items-center rounded border-2 px-2.5 py-1 text-xs font-bold ${
                    isPreOrder
                      ? 'border-brand-orange bg-brand-orangeSoft text-brand-orange'
                      : 'border-red-600 bg-red-50/40 text-brand-navy'
                  }`}
                >
                  {isPreOrder
                    ? `Đặt cọc ${Number(product.tien_coc_pre_order || 0) > 0 ? formatVnd(depositPerUnit) : `${product.ty_le_coc_pre_order || 30}% (${formatVnd(depositPerUnit)})`}`
                    : 'Hàng có sẵn'}
                </span>
                {product.chieu_cao_cm && (
                  <span className="inline-flex items-center rounded border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-mono text-xs text-neutral-600">
                    Cao ~{product.chieu_cao_cm} cm
                  </span>
                )}
              </div>

              {isPreOrder && (
                <div className="mt-2 space-y-1.5 rounded border border-brand-orange/40 bg-brand-orangeSoft p-2.5 text-xs text-brand-navy">
                  <div className="flex justify-between">
                    <span>
                      Tất toán khi về:{' '}
                      <strong className="font-mono">{formatVnd(Math.max(0, displayPrice - depositPerUnit))}</strong>
                    </span>
                    <span className="font-mono font-bold text-brand-orange">
                      Còn {product.so_slot_pre_order} slot
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-center font-mono text-[11px]">
                    <div className={`rounded py-1 font-bold ${stageStep >= 1 ? 'bg-brand-navy text-white' : 'bg-white text-neutral-400'}`}>
                      1. DAT_NSX
                    </div>
                    <div className={`rounded py-1 font-bold ${stageStep >= 2 ? 'bg-brand-orange text-white' : 'bg-white text-neutral-400'}`}>
                      2. VAN_CHUYEN
                    </div>
                    <div className={`rounded py-1 font-bold ${stageStep >= 3 ? 'bg-emerald-600 text-white' : 'bg-white text-neutral-400'}`}>
                      3. HANG_VE_KHO
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bộ chọn số lượng mua giới hạn theo tồn kho / slot khả dụng */}
            <div className="flex items-center gap-3 pt-1">
              <div className="inline-flex items-center rounded border border-neutral-300 bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3 py-1.5 text-xs font-bold hover:bg-neutral-100"
                >
                  −
                </button>
                <span className="w-10 text-center font-mono text-xs font-bold">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                  className="px-3 py-1.5 text-xs font-bold hover:bg-neutral-100"
                >
                  +
                </button>
              </div>
              <span className="text-xs text-neutral-500">
                {isPreOrder
                  ? `Phát hành dự kiến: ${formatDate(product.ngay_phat_hanh_du_kien)}`
                  : `Khả dụng: ${product.so_luong_kha_dung} hộp`}
              </span>
            </div>

            {/* Các nút hành động: Mua ngay/Đặt cọc, Thêm giỏ, So sánh, Tư vấn Zalo OA */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => handleQuickBuy(product, qty)}
                className={`w-full rounded-md py-2.5 text-center transition ${
                  isOutOfStock
                    ? 'cursor-not-allowed bg-neutral-200 text-neutral-500'
                    : isPreOrder
                      ? 'bg-brand-orange text-white hover:bg-brand-orangeHover'
                      : 'bg-brand-navy text-white hover:bg-brand-orange'
                }`}
              >
                <div className="text-xs font-black uppercase tracking-wide">
                  {isOutOfStock
                    ? 'TẠM HẾT HÀNG'
                    : isPreOrder
                      ? `ĐẶT CỌC NGAY (${formatVnd(depositPerUnit * qty)})`
                      : `MUA NGAY (${formatVnd(displayPrice * qty)})`}
                </div>
                {!isOutOfStock && (
                  <div className="text-[11px] opacity-85">
                    {isPreOrder
                      ? 'Giữ slot qua MoMo • Tất toán phần còn lại trong 7 ngày'
                      : 'Giao nhanh GHN/GHTK hoặc thanh toán MoMo'}
                  </div>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={() => addToCart(product, qty)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-brand-navy bg-white py-2 text-xs font-bold text-brand-navy hover:bg-neutral-100 disabled:opacity-40"
                >
                  <ShoppingCart className="h-3.5 w-3.5" /> Thêm vào giỏ
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(product.ma_san_pham)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border py-2 text-xs font-bold ${
                    isCompared
                      ? 'border-brand-orange bg-brand-orangeSoft text-brand-orange'
                      : 'border-neutral-300 bg-white text-neutral-800 hover:border-brand-navy'
                  }`}
                >
                  <Scale className="h-3.5 w-3.5" /> {isCompared ? 'Đã chọn SS' : 'So sánh'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const text = `Mình cần tư vấn sản phẩm Nhựa Store: ${product.ten_san_pham} (${window.location.href})`;
                  navigator.clipboard?.writeText(text).catch(() => {});
                  showToast(`Đã sao chép tên "${product.ten_san_pham}" — dán vào Zalo để gửi nhân viên!`);
                  window.open(getZaloChatUrl(), '_blank', 'noopener,noreferrer');
                }}
                className="w-full rounded-md border border-[#0068FF] bg-[#0068FF]/5 py-2 text-xs font-bold text-[#0068FF] transition hover:bg-[#0068FF] hover:text-white"
              >
                Tư vấn mẫu này qua Zalo OA (tự copy tên SP)
              </button>

              <div className="flex items-center justify-between rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                <span>
                  {isPreOrder ? (
                    <>
                      Tiến độ:{' '}
                      <strong className="text-brand-orange">
                        {PREORDER_STAGE_LABELS[product.tien_do_pre_order] || 'Đang đặt NSX'}
                      </strong>
                    </>
                  ) : (
                    <>
                      Kho khả dụng:{' '}
                      <strong className="font-mono text-emerald-700">{product.so_luong_kha_dung}</strong>{' '}
                      (Vật lý: <strong className="font-mono">{product.so_luong_ton_kho}</strong>)
                    </>
                  )}
                </span>
                <span className="font-mono text-[11px] text-neutral-400">2-LAYER</span>
              </div>
            </div>
          </div>

          {/* Cột 3 (3 cột): Bảng cam kết bán hàng & chính sách bảo hành */}
          <div className="lg:col-span-3">
            <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
              <div className="bg-emerald-600 px-3.5 py-2.5 text-xs font-black uppercase tracking-wide text-white">
                Cam kết bán hàng
              </div>
              <ul className="divide-y divide-neutral-100 p-3.5 text-xs text-neutral-700">
                <li className="flex items-start gap-2.5 pb-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <span><strong>Hàng chính hãng 100%</strong>, nguyên seal nhà sản xuất, nguồn gốc rõ ràng.</span>
                </li>
                <li className="flex items-start gap-2.5 py-2.5">
                  <Video className="mt-0.5 h-4 w-4 shrink-0 text-brand-navy" />
                  <span><strong>Bảo hành đổi part lỗi 7 ngày</strong> khi có Video Unboxing liền mạch.</span>
                </li>
                <li className="flex items-start gap-2.5 py-2.5">
                  <Package className="mt-0.5 h-4 w-4 shrink-0 text-brand-navy" />
                  <span><strong>Đóng gói 2 lớp chống sốc</strong>, hạn chế tối đa móp góc hộp sưu tầm.</span>
                </li>
                <li className="flex items-start gap-2.5 pt-2.5">
                  <Truck className="mt-0.5 h-4 w-4 shrink-0 text-brand-navy" />
                  <span><strong>Freeship 30k toàn quốc</strong> GHN/GHTK cho đơn từ 200k (mã <code className="font-mono font-bold text-brand-orange">FREESHIP</code>).</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Khối giữa 2 cột: Mô tả chi tiết sản phẩm (8 cột) + Bảng thông số kỹ thuật (4 cột) */}
      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {(() => {
          // Tách nội dung mô tả & phụ kiện thành từng dòng gạch đầu dòng và kiểm tra nhóm dụng cụ
          const introBullets = parseMultilineItems(product.mo_ta_chi_tiet);
          const accessoryItems = parseMultilineItems(product.phu_kien_kem_theo, true);
          const isTool =
            String(product.ten_danh_muc || '').toLowerCase().includes('dụng cụ') ||
            String(product.dong_san_pham || '').toLowerCase().includes('modeling tools');
          const visibleIntro = descExpanded ? introBullets : introBullets.slice(0, 3);
          const visibleAcc = descExpanded ? accessoryItems : accessoryItems.slice(0, 4);
          const hasMoreContent = introBullets.length > 3 || accessoryItems.length > 4;

          return (
            <div className="rounded-lg border border-neutral-200 bg-white p-5 lg:col-span-8">
              <h2 className="border-b border-neutral-200 pb-2.5 text-sm font-black uppercase tracking-wide text-brand-navy">
                Mô tả sản phẩm
              </h2>

              <div className="mt-4 space-y-5 text-sm leading-relaxed text-neutral-700">
                <div>
                  <h3 className="text-base font-bold text-brand-navy">Giới thiệu mô hình</h3>
                  {visibleIntro.length > 0 ? (
                    <ul className="mt-2.5 list-disc space-y-2 pl-5 text-xs sm:text-[13px]">
                      {visibleIntro.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs sm:text-[13px]">
                      Mô hình lắp ráp chính hãng phân phối bởi Nhựa Store.
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-bold text-brand-navy">Thông tin sản phẩm</h3>
                  <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs sm:text-[13px]">
                    {product.cap_do_grade && (
                      <li>
                        Cấp độ: <strong className="text-brand-navy">{product.cap_do_grade}</strong>
                      </li>
                    )}
                    <li>
                      {isTool ? (
                        <span>Sản phẩm hoàn chỉnh, sử dụng ngay</span>
                      ) : (
                        <span>Yêu cầu tự lắp ráp (dạng bấm khớp, không cần keo)</span>
                      )}
                    </li>
                    {product.chieu_cao_cm && (
                      <li>
                        Chiều cao mô hình: <strong className="text-brand-navy">~{product.chieu_cao_cm} cm</strong>
                      </li>
                    )}
                    {product.ti_le_scale && product.ti_le_scale !== 'N/A' && (
                      <li>
                        Tỉ lệ: <strong className="text-brand-navy">{product.ti_le_scale}</strong>
                      </li>
                    )}
                    {product.dong_san_pham && (
                      <li>
                        Dòng series: <strong className="text-brand-navy">{product.dong_san_pham}</strong>
                      </li>
                    )}
                    <li>
                      Độ khó:{' '}
                      <strong className="text-brand-navy">
                        {DIFFICULTY_LABELS[product.do_kho] || product.do_kho || 'Trung bình'}
                      </strong>
                    </li>
                    {product.chat_lieu_nhua && (
                      <li>
                        Chất liệu: <strong className="text-brand-navy">{product.chat_lieu_nhua}</strong>
                      </li>
                    )}
                  </ul>
                </div>

                {visibleAcc.length > 0 && (
                  <div>
                    <h3 className="text-base font-bold text-brand-navy">Phụ kiện đi kèm</h3>
                    <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs sm:text-[13px]">
                      {visibleAcc.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {hasMoreContent && (
                <button
                  type="button"
                  onClick={() => setDescExpanded((v) => !v)}
                  className="mt-5 w-full rounded border border-neutral-200 bg-neutral-50 py-2 text-xs font-bold text-neutral-700 hover:border-brand-navy hover:text-brand-navy"
                >
                  {descExpanded ? '− Thu gọn nội dung' : '+ Xem thêm nội dung'}
                </button>
              )}
            </div>
          );
        })()}

        <div className="rounded-lg border border-neutral-200 bg-white p-5 lg:col-span-4">
          <h2 className="border-b border-neutral-200 pb-2.5 text-sm font-black uppercase tracking-wide text-brand-navy">
            Thông số kỹ thuật
          </h2>
          <table className="mt-3 w-full text-xs">
            <tbody className="divide-y divide-neutral-100">
              <tr><td className="py-2 pr-2 text-neutral-500">Thương hiệu</td><td className="py-2 text-right font-bold text-brand-navy">{product.ten_thuong_hieu}</td></tr>
              <tr><td className="py-2 pr-2 text-neutral-500">Danh mục</td><td className="py-2 text-right font-medium text-neutral-900">{product.ten_danh_muc}</td></tr>
              {product.cap_do_grade && (
                <tr><td className="py-2 pr-2 text-neutral-500">Cấp độ (Gundam Bandai)</td><td className="py-2 text-right font-mono font-bold text-brand-navy">{product.cap_do_grade}</td></tr>
              )}
              <tr><td className="py-2 pr-2 text-neutral-500">Tỉ lệ (Scale)</td><td className="py-2 text-right font-mono font-bold text-brand-navy">{product.ti_le_scale || '—'}</td></tr>
              <tr><td className="py-2 pr-2 text-neutral-500">Chiều cao</td><td className="py-2 text-right font-mono font-bold text-brand-navy">{product.chieu_cao_cm ? `~${product.chieu_cao_cm} cm` : '—'}</td></tr>
              <tr><td className="py-2 pr-2 text-neutral-500">Độ khó</td><td className="py-2 text-right font-semibold text-neutral-900">{DIFFICULTY_LABELS[product.do_kho] || product.do_kho || 'Trung bình'}</td></tr>
              {specExpanded && (
                <>
                  <tr><td className="py-2 pr-2 text-neutral-500">Chất liệu</td><td className="py-2 text-right text-neutral-800">{product.chat_lieu_nhua || '—'}</td></tr>
                  <tr>
                    <td className="py-2 pr-2 align-top text-neutral-500">Phụ kiện</td>
                    <td className="py-2 text-right leading-relaxed text-neutral-700 whitespace-pre-line">
                      {product.phu_kien_kem_theo || '—'}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
          <button
            type="button"
            onClick={() => setSpecExpanded((v) => !v)}
            className="mt-4 w-full rounded border border-neutral-200 bg-neutral-50 py-2 text-xs font-bold text-neutral-700 hover:border-brand-navy hover:text-brand-navy"
          >
            {specExpanded ? '− Thu gọn thông số' : '+ Xem thêm'}
          </button>
        </div>
      </section>

      {/* Khối đánh giá đã xác thực từ khách hàng đã hoàn thành đơn hàng */}
      <section className="rounded-lg border border-neutral-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-brand-navy">
              Đánh giá từ khách đã mua ({product.danh_gia?.length || 0})
            </h2>
            <p className="text-xs text-neutral-500">Gắn trực tiếp với chi tiết đơn hàng đã hoàn thành.</p>
          </div>
          <div className="flex gap-1.5 text-xs">
            {[
              ['ALL', 'Tất cả'],
              ['PHOTO', 'Có ảnh thành phẩm'],
              ['5STAR', '5 sao'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setReviewFilter(k)}
                className={`rounded border px-2.5 py-1 font-semibold ${
                  reviewFilter === k
                    ? 'border-brand-navy bg-brand-navy text-white'
                    : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {reviews.length === 0 ? (
          <div className="rounded border border-dashed border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-500">
            Chưa có đánh giá nào cho sản phẩm này.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {reviews.map((r) => (
              <article key={r.ma_danh_gia} className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50/50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <strong className="text-brand-navy">{r.ho_ten}</strong>
                    {r.hang_thanh_vien && (
                      <span className="ml-1.5 rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-neutral-600">
                        {r.hang_thanh_vien}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-neutral-400">{formatDate(r.ngay_danh_gia)}</span>
                </div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`h-3.5 w-3.5 ${s <= Number(r.so_sao) ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`}
                    />
                  ))}
                  <span className="ml-2 font-semibold text-emerald-700">✓ Đã mua</span>
                </div>
                <p className="leading-relaxed text-neutral-700">{r.noi_dung_nhan_xet}</p>
                {r.link_anh_thanh_pham && (
                  <img
                    src={resolveAssetUrl(r.link_anh_thanh_pham)}
                    alt="Ảnh thành phẩm"
                    onError={handleImgError}
                    className="h-32 w-full rounded border border-neutral-200 bg-white object-cover"
                  />
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* SẢN PHẨM LIÊN QUAN */}
      {related.length > 0 && (
        <section className="rounded-lg border border-neutral-200 bg-white p-5">
          <div className="mb-5 text-center">
            <h2 className="text-sm font-black uppercase tracking-wider text-brand-navy">
              Sản phẩm liên quan
            </h2>
            <div className="mx-auto mt-1.5 h-0.5 w-12 bg-brand-orange" />
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {related.map((p) => (
              <ProductCard
                key={p.ma_san_pham}
                product={p}
                onAddToCart={addToCart}
                onQuickBuy={(prod) => handleQuickBuy(prod, 1)}
                isCompared={compareIds.includes(p.ma_san_pham)}
                onToggleCompare={toggleCompare}
                isWishlisted={wishlistIds.includes(p.ma_san_pham)}
                onToggleWishlist={toggleWishlist}
              />
            ))}
          </div>
        </section>
      )}

      {/* SẢN PHẨM ĐÃ XEM */}
      {recentFiltered.length > 0 && (
        <section className="rounded-lg border border-neutral-200 bg-white p-5">
          <div className="mb-5 text-center">
            <h2 className="text-sm font-black uppercase tracking-wider text-brand-navy">
              Sản phẩm đã xem
            </h2>
            <div className="mx-auto mt-1.5 h-0.5 w-12 bg-brand-navy" />
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {recentFiltered.map((p) => (
              <ProductCard
                key={p.ma_san_pham}
                product={p}
                onAddToCart={addToCart}
                onQuickBuy={(prod) => handleQuickBuy(prod, 1)}
                isCompared={compareIds.includes(p.ma_san_pham)}
                onToggleCompare={toggleCompare}
                isWishlisted={wishlistIds.includes(p.ma_san_pham)}
                onToggleWishlist={toggleWishlist}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
