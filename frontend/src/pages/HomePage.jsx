/**
 * @file HomePage.jsx
 * @description Trang chủ & Danh mục sản phẩm chính của cửa hàng Nhựa Store.
 * Bao gồm banner sản phẩm nổi bật (spotlight) + bảng tin kho/Pre-order,
 * thanh lọc đa tiêu chí đồng bộ URL query params (danh mục 2 cấp, Flash Sale, trạng thái hàng,
 * khoảng giá, cấp độ Grade, tỉ lệ Scale, thương hiệu), danh sách sản phẩm chế độ Lưới / Bảng Spec
 * có phân trang, khối mã giảm giá khả dụng và tin tức hobby mới nhất.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGrid, List, Heart, Scale, Copy } from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import ProductCard from '../components/ProductCard';
import { formatVnd, formatDate, getEffectivePrice, handleImgError, resolveAssetUrl } from '../utils/format';

// Danh sách các khoảng giá cố định cho bộ lọc nhanh bên trái
const PRICE_RANGES = [
  { label: 'Tất cả mức giá', min: '', max: '' },
  { label: 'Dưới 400.000đ', min: '', max: '400000' },
  { label: '400.000đ – 800.000đ', min: '400000', max: '800000' },
  { label: '800.000đ – 1.500.000đ', min: '800000', max: '1500000' },
  { label: '1.500.000đ – 4.000.000đ', min: '1500000', max: '4000000' },
  { label: 'Trên 4.000.000đ', min: '4000000', max: '' },
];

// Chỉ áp dụng các dòng cấp độ (Grade) cho sản phẩm Gundam thuộc thương hiệu Bandai Spirits
const QUICK_GRADES = ['SD', 'EG', 'HG', 'HGUC', 'RG', 'MG', 'MG Ver.Ka', 'MGEX', 'PG', 'PG Unleashed', 'FM', 'RE/100'];
// Danh sách tỉ lệ (Scale) phổ biến của các dòng mô hình lắp ráp
const QUICK_SCALES = ['1/144', '1/100', '1/72', '1/60', '1/12', 'Non-scale'];

/**
 * Component Trang chủ cửa hàng Nhựa Store.
 * Đồng bộ toàn bộ bộ lọc, sắp xếp và số trang qua `URLSearchParams` để hỗ trợ chia sẻ link và nút Back trình duyệt.
 *
 * @returns {JSX.Element} Giao diện trang chủ & danh mục sản phẩm.
 */
export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // State dữ liệu sản phẩm, phân trang, dữ liệu danh mục phụ trợ và trạng thái giao diện
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0 });
  const [categories, setCategories] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [articles, setArticles] = useState([]);
  const [viewMode, setViewMode] = useState('grid');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    addToCart,
    setBuyNowItem,
    compareIds,
    toggleCompare,
    wishlistIds,
    toggleWishlist,
    showToast,
  } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // Đọc các tham số lọc, tìm kiếm, sắp xếp và phân trang từ URL query string
  const q = searchParams.get('q') || '';
  const danh_muc = searchParams.get('danh_muc') || '';
  const thuong_hieu = searchParams.get('thuong_hieu') || '';
  const grade = searchParams.get('grade') || '';
  const ti_le = searchParams.get('ti_le') || '';
  const trang_thai = searchParams.get('trang_thai') || '';
  const flash_sale = searchParams.get('flash_sale') || '';
  const gia_tu = searchParams.get('gia_tu') || '';
  const gia_den = searchParams.get('gia_den') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Number(searchParams.get('page') || 1);

  /**
   * Cập nhật một hoặc nhiều tham số lọc/sắp xếp trên URL query string.
   * Tự động xóa tham số có giá trị rỗng và reset về trang 1 nếu không cập nhật riêng `page`.
   *
   * @param {Record<string, string | number | null | undefined>} updates - Các cặp key/value cần cập nhật.
   */
  const updateParam = (updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k);
      else next.set(k, String(v));
    });
    if (!('page' in updates)) next.delete('page');
    setSearchParams(next);
  };

  // Tải một lần dữ liệu danh mục, thương hiệu, mã giảm giá và 3 bài viết tin tức mới nhất
  useEffect(() => {
    Promise.all([
      api.get('/catalog/categories').catch(() => ({ data: { data: [] } })),
      api.get('/catalog/brands').catch(() => ({ data: { data: [] } })),
      api.get('/catalog/coupons').catch(() => ({ data: { data: [] } })),
      api.get('/articles').catch(() => ({ data: { data: [] } })),
    ]).then(([catRes, brRes, cpRes, artRes]) => {
      const cats = catRes.data?.data || [];
      setAllCategories(cats);
      // Lấy các danh mục cấp 1 nằm trực tiếp dưới danh mục gốc (nếu có)
      const root = cats.find((c) => !c.ma_danh_muc_cha);
      const primaryCats = root ? cats.filter((c) => c.ma_danh_muc_cha === root.ma_danh_muc) : cats;
      setCategories(primaryCats.length ? primaryCats : cats);
      setBrands(brRes.data?.data || []);
      setCoupons(cpRes.data?.data || []);
      setArticles((artRes.data?.data || []).slice(0, 3));
    });
  }, []);

  // Gọi API lấy danh sách sản phẩm theo bộ lọc, sắp xếp và phân trang mỗi khi URL query thay đổi
  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg('');

    const params = { page, limit: 12, sort };
    if (q) params.q = q;
    if (danh_muc) params.danh_muc = danh_muc;
    if (thuong_hieu) params.thuong_hieu = thuong_hieu;
    if (grade) params.grade = grade;
    if (ti_le) params.ti_le = ti_le;
    if (trang_thai) params.trang_thai = trang_thai;
    if (flash_sale === 'true') params.flash_sale = 'true';
    if (gia_tu) params.gia_tu = gia_tu;
    if (gia_den) params.gia_den = gia_den;

    api
      .get('/products', { params })
      .then((res) => {
        if (!active) return;
        const rawItems = res.data?.data?.items || [];
        setProducts(rawItems);
        setPagination(res.data?.data?.pagination || { page: 1, limit: 12, total: rawItems.length });
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg(
          'Chưa kết nối được API Backend hoặc PostgreSQL. Hãy khởi chạy Backend (npm run dev) và nạp database/schema.sql + seed.sql.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Hủy cập nhật state nếu effect chạy lại hoặc component unmount
    return () => {
      active = false;
    };
  }, [q, danh_muc, thuong_hieu, grade, ti_le, trang_thai, flash_sale, gia_tu, gia_den, sort, page]);

  /**
   * Đặt nhanh 1 sản phẩm vào phiên Mua ngay (`BUY_NOW`) và điều hướng tới trang thanh toán.
   * Nếu chưa đăng nhập thì chuyển sang `/dang-nhap` kèm đường dẫn quay lại checkout.
   *
   * @param {Object} product - Đối tượng sản phẩm được chọn mua nhanh.
   */
  const handleQuickBuy = (product) => {
    setBuyNowItem({ ...product, so_luong: 1 });
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/checkout?mode=buy-now');
      return;
    }
    navigate('/checkout?mode=buy-now');
  };

  // Lấy sản phẩm đầu tiên làm banner nổi bật (spotlight) khi người dùng chưa bật bộ lọc
  const spotlight = products[0];
  const spotlightPrice = spotlight ? getEffectivePrice(spotlight) : 0;
  const spotlightOutOfStock = spotlight
    ? spotlight.la_pre_order || spotlight.trang_thai_hang === 'PRE_ORDER'
      ? Number(spotlight.so_slot_pre_order || 0) <= 0
      : spotlight.trang_thai_hang === 'HET_HANG' || Number(spotlight.so_luong_kha_dung || 0) <= 0
    : false;
  const totalPages = Math.max(1, Math.ceil((pagination.total || 0) / (pagination.limit || 12)));
  const hasFilters = Boolean(q || danh_muc || thuong_hieu || grade || ti_le || trang_thai || flash_sale || gia_tu || gia_den);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* Banner sản phẩm nổi bật & bảng tin kho/Pre-order (chỉ hiện khi không có bộ lọc) */}
      {!hasFilters && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6 lg:col-span-8">
            <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <span className="inline-block rounded bg-brand-navy px-2.5 py-1 font-mono text-xs font-bold text-brand-orange">
                  NHỰA STORE // CHÍNH HÃNG NHẬT BẢN &amp; THIRD-PARTY
                </span>
                <h1 className="mt-3 text-2xl font-black tracking-tight text-brand-navy sm:text-3xl leading-tight">
                  {spotlight ? spotlight.ten_san_pham : 'Thế Giới Mô Hình Lắp Ráp Chính Hãng'}
                </h1>
                <p className="mt-2 text-xs leading-relaxed text-neutral-600">
                  Tồn kho 2 lớp minh bạch, đặt cọc Pre-order giữ slot an toàn qua MoMo, giao hàng GHN/GHTK toàn quốc và bảo hành part lỗi 7 ngày kèm Video Unboxing.
                </p>
                {spotlight && (
                  <div className="mt-3 flex items-baseline gap-2.5">
                    <span className="font-mono text-2xl font-black text-red-600">
                      {formatVnd(spotlightPrice)}
                    </span>
                    {spotlightPrice < Number(spotlight.gia_niem_yet) && (
                      <span className="font-mono text-xs text-neutral-400 line-through">
                        {formatVnd(spotlight.gia_niem_yet)}
                      </span>
                    )}
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {spotlight ? (
                    <>
                      <button
                        type="button"
                        disabled={spotlightOutOfStock}
                        onClick={() => handleQuickBuy(spotlight)}
                        className={`rounded-md px-4 py-2 text-xs font-bold transition ${
                          spotlightOutOfStock
                            ? 'cursor-not-allowed bg-neutral-200 text-neutral-500'
                            : 'bg-brand-navy text-white hover:bg-brand-orange'
                        }`}
                      >
                        {spotlightOutOfStock
                          ? 'Tạm hết hàng'
                          : spotlight.la_pre_order
                            ? 'Đặt cọc ngay'
                            : 'Mua ngay'}
                      </button>
                      <Link
                        to={`/san-pham/${spotlight.duong_dan_slug}`}
                        className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-xs font-bold text-brand-navy hover:border-brand-navy"
                      >
                        Xem chi tiết
                      </Link>
                    </>
                  ) : (
                    <Link
                      to="/?trang_thai=PRE_ORDER"
                      className="rounded-md bg-brand-orange px-4 py-2 text-xs font-bold text-white hover:bg-brand-orangeHover"
                    >
                      Xem hàng Pre-order
                    </Link>
                  )}
                </div>
              </div>

              <div className="sm:col-span-5">
                <Link
                  to={spotlight ? `/san-pham/${spotlight.duong_dan_slug}` : '/'}
                  className="block aspect-[4/3] overflow-hidden rounded-md border border-neutral-200 bg-white p-2"
                >
                  <img
                    src={resolveAssetUrl(spotlight?.anh_chinh || '/logo-nhua-store.jpg')}
                    alt={spotlight?.ten_san_pham || 'Nhựa Store'}
                    onError={handleImgError}
                    className="h-full w-full object-contain"
                  />
                </Link>
              </div>
            </div>
          </div>

          {/* Cột phải: Bảng tin kho hàng & sự kiện Hobby */}
          <div className="flex flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5">
                <span className="text-xs font-black uppercase tracking-wider text-brand-navy">
                  Bảng tin Kho &amp; Pre-order
                </span>
                <span className="font-mono text-xs font-bold text-brand-orange">LIVE</span>
              </div>
              <ul className="mt-2 divide-y divide-neutral-100 text-xs">
                <li className="py-2.5">
                  <Link to="/?trang_thai=PRE_ORDER" className="hover:text-brand-orange">
                    <span className="font-mono font-bold text-brand-orange">[PRE-ORDER]</span> Đặt cọc 25% giữ slot qua MoMo, thanh toán nốt trong 7 ngày khi hàng về.
                  </Link>
                </li>
                <li className="py-2.5">
                  <Link to="/?danh_muc=gunpla" className="hover:text-brand-orange">
                    <span className="font-mono font-bold text-emerald-700">[GUNPLA]</span> Đầy đủ HG, RG, MG Ver.Ka, MGEX &amp; PG Unleashed chính hãng Bandai.
                  </Link>
                </li>
                <li className="py-2.5">
                  <Link to="/?danh_muc=mecha-third-party" className="hover:text-brand-orange">
                    <span className="font-mono font-bold text-brand-navy">[DIE-CAST]</span> Motor Nuclear Ao Bing, Bai Qi, Zhao Yun &amp; HEMOXIAN Thor sẵn kho.
                  </Link>
                </li>
                <li className="py-2.5">
                  <Link to="/tin-tuc" className="hover:text-brand-orange">
                    <span className="font-mono font-bold text-red-600">[WORKSHOP]</span> Hướng dẫn chọn kềm &amp; giao lưu lắp ráp cuối tuần.
                  </Link>
                </li>
              </ul>
            </div>
            <div className="mt-3 rounded border border-brand-orange/30 bg-brand-orangeSoft px-3 py-2 text-xs text-brand-navy">
              Giao nhanh <strong>GHN / GHTK</strong> • Đổi trả part lỗi <strong>7 ngày</strong> có Video Unboxing.
            </div>
          </div>
        </section>
      )}

      {/* Khu vực danh mục 2 cột: Thanh lọc bên trái + Danh sách sản phẩm bên phải */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Thanh lọc sản phẩm & mã giảm giá */}
        <aside className="space-y-4 lg:col-span-3">
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-brand-navy">
                Bộ lọc sản phẩm
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="text-xs font-bold text-red-600 hover:underline"
                >
                  Xóa lọc
                </button>
              )}
            </div>

            {/* Danh mục */}
            <div className="mt-3.5">
              <div className="text-xs font-bold text-brand-navy">Danh mục</div>
              <div className="mt-2 flex flex-wrap gap-1 lg:flex-col">
                <button
                  type="button"
                  onClick={() => updateParam({ danh_muc: '' })}
                  className={`rounded px-2.5 py-1.5 text-left text-xs transition ${
                    !danh_muc
                      ? 'bg-brand-navy font-bold text-white'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  Tất cả sản phẩm
                </button>
                {categories.map((c) => {
                  const children = allCategories.filter((ch) => ch.ma_danh_muc_cha === c.ma_danh_muc);
                  const isParentOrChildActive =
                    danh_muc === c.duong_dan_slug || children.some((ch) => ch.duong_dan_slug === danh_muc);
                  return (
                    <div key={c.ma_danh_muc} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => updateParam({ danh_muc: c.duong_dan_slug })}
                        className={`w-full rounded px-2.5 py-1.5 text-left text-xs transition ${
                          danh_muc === c.duong_dan_slug
                            ? 'bg-brand-navy font-bold text-white'
                            : 'font-semibold text-neutral-700 hover:bg-neutral-100'
                        }`}
                      >
                        {c.ten_danh_muc}
                      </button>
                      {children.length > 0 && isParentOrChildActive && (
                        <div className="ml-3 space-y-0.5 border-l border-neutral-200 pl-2">
                          {children.map((ch) => (
                            <button
                              key={ch.ma_danh_muc}
                              type="button"
                              onClick={() => updateParam({ danh_muc: ch.duong_dan_slug })}
                              className={`block w-full rounded px-2 py-1 text-left text-[11px] transition ${
                                danh_muc === ch.duong_dan_slug
                                  ? 'bg-brand-orangeSoft font-bold text-brand-orange'
                                  : 'text-neutral-600 hover:bg-neutral-100'
                              }`}
                            >
                              {ch.ten_danh_muc}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bộ lọc Flash Sale */}
            <div className="mt-4 border-t border-neutral-200 pt-3.5">
              <label className="flex cursor-pointer items-center justify-between rounded border border-red-200 bg-red-50/70 px-2.5 py-2 text-xs font-bold text-red-700">
                <span>⚡ Chỉ hiện Flash Sale</span>
                <input
                  type="checkbox"
                  checked={flash_sale === 'true'}
                  onChange={(e) => updateParam({ flash_sale: e.target.checked ? 'true' : '' })}
                  className="accent-red-600"
                />
              </label>
            </div>

            {/* Trạng thái hàng */}
            <div className="mt-4 border-t border-neutral-200 pt-3.5">
              <div className="text-xs font-bold text-brand-navy">Trạng thái hàng</div>
              <div className="mt-2 flex flex-wrap gap-1 lg:flex-col">
                {[
                  ['', 'Tất cả trạng thái'],
                  ['CO_SAN', 'Có sẵn tại kho'],
                  ['PRE_ORDER', 'Đặt cọc Pre-order'],
                  ['HET_HANG', 'Tạm hết hàng'],
                ].map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => updateParam({ trang_thai: val })}
                    className={`rounded px-2.5 py-1.5 text-left text-xs transition ${
                      trang_thai === val
                        ? 'bg-brand-orangeSoft font-bold text-brand-orange'
                        : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Khoảng giá */}
            <div className="mt-4 border-t border-neutral-200 pt-3.5">
              <div className="text-xs font-bold text-brand-navy">Mức giá</div>
              <div className="mt-2 flex flex-wrap gap-1 lg:flex-col">
                {PRICE_RANGES.map((pr) => {
                  const active = gia_tu === pr.min && gia_den === pr.max;
                  return (
                    <button
                      key={pr.label}
                      type="button"
                      onClick={() => updateParam({ gia_tu: pr.min, gia_den: pr.max })}
                      className={`rounded px-2.5 py-1.5 text-left text-xs transition ${
                        active
                          ? 'bg-brand-orangeSoft font-bold text-brand-orange'
                          : 'text-neutral-600 hover:bg-neutral-100'
                      }`}
                    >
                      {pr.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cấp độ Grade (Chỉ Gundam Bandai) */}
            <div className="mt-4 border-t border-neutral-200 pt-3.5">
              <div className="text-xs font-bold text-brand-navy">Cấp độ Grade (Gundam Bandai)</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => updateParam({ grade: grade === g ? '' : g })}
                    className={`rounded border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                      grade === g
                        ? 'border-brand-orange bg-brand-orange text-white'
                        : 'border-neutral-300 text-neutral-700 hover:border-brand-navy'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* Tỉ lệ (Scale) */}
            <div className="mt-4 border-t border-neutral-200 pt-3.5">
              <div className="text-xs font-bold text-brand-navy">Tỉ lệ (Scale)</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_SCALES.map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => updateParam({ ti_le: ti_le === sc ? '' : sc })}
                    className={`rounded border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                      ti_le === sc
                        ? 'border-brand-navy bg-brand-navy text-white'
                        : 'border-neutral-300 text-neutral-700 hover:border-brand-navy'
                    }`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>

            {/* Thương hiệu */}
            {brands.length > 0 && (
              <div className="mt-4 border-t border-neutral-200 pt-3.5">
                <div className="text-xs font-bold text-brand-navy">Thương hiệu</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {brands.map((b) => (
                    <button
                      key={b.ma_thuong_hieu}
                      type="button"
                      onClick={() =>
                        updateParam({
                          thuong_hieu: thuong_hieu === b.ma_thuong_hieu ? '' : b.ma_thuong_hieu,
                        })
                      }
                      className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                        thuong_hieu === b.ma_thuong_hieu
                          ? 'border-brand-navy bg-brand-navy text-white'
                          : 'border-neutral-300 text-neutral-700 hover:border-brand-navy'
                      }`}
                    >
                      {b.ten_thuong_hieu}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Danh sách mã giảm giá lấy từ cơ sở dữ liệu */}
          {coupons.length > 0 && (
            <div className="space-y-2.5 rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-black uppercase tracking-wider text-brand-navy">
                Mã giảm giá khả dụng
              </div>
              {coupons.map((cp) => (
                <div
                  key={cp.ma_voucher}
                  className="flex items-center justify-between gap-2 rounded border border-dashed border-brand-orange/60 bg-brand-orangeSoft/60 p-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-black text-brand-orange">{cp.ma_code}</div>
                    <div className="text-xs font-semibold text-brand-navy">
                      {cp.loai_giam_gia === 'PHAN_TRAM'
                        ? `Giảm ${Number(cp.gia_tri_giam)}%`
                        : cp.loai_giam_gia === 'FREESHIP'
                          ? `Freeship ${formatVnd(cp.gia_tri_giam)}`
                          : `Giảm ${formatVnd(cp.gia_tri_giam)}`}
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      Đơn ≥ {formatVnd(cp.don_hang_toi_thieu)} • {cp.hang_ap_dung}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(cp.ma_code).catch(() => {});
                      showToast(`Đã sao chép mã: ${cp.ma_code}`);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-brand-navy px-2 py-1 text-[11px] font-bold text-white hover:bg-brand-orange"
                  >
                    <Copy className="h-3 w-3" /> Lưu
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Cột phải: Thanh công cụ sắp xếp, lưới/bảng sản phẩm và phân trang */}
        <div className="lg:col-span-9">
          <div className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-5">
            {/* Thanh công cụ kết quả, sắp xếp và chuyển đổi chế độ hiển thị */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
              <div className="text-xs font-bold text-neutral-700">
                {q && <span className="mr-2 text-brand-orange">Kết quả cho &ldquo;{q}&rdquo; •</span>}
                Hiển thị <span className="font-mono text-red-600">{pagination.total}</span> sản phẩm
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sort}
                  onChange={(e) => updateParam({ sort: e.target.value })}
                  className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 focus:border-brand-navy focus:outline-none"
                >
                  <option value="newest">Sắp xếp: Mới nhất</option>
                  <option value="bestseller">Sắp xếp: Bán chạy nhất</option>
                  <option value="price_asc">Giá: Thấp đến Cao</option>
                  <option value="price_desc">Giá: Cao đến Thấp</option>
                </select>

                <div className="inline-flex overflow-hidden rounded border border-neutral-300">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold ${
                      viewMode === 'grid'
                        ? 'bg-brand-navy text-white'
                        : 'bg-white text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" /> Lưới
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`inline-flex items-center gap-1 border-l border-neutral-300 px-2.5 py-1.5 text-xs font-semibold ${
                      viewMode === 'list'
                        ? 'bg-brand-navy text-white'
                        : 'bg-white text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" /> Bảng Spec
                  </button>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-80 animate-pulse rounded-lg bg-neutral-100" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
                <p className="text-sm font-bold text-brand-navy">
                  Không tìm thấy mô hình phù hợp với bộ lọc hiện tại.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="mt-3 rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
                >
                  Xem lại tất cả sản phẩm
                </button>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => (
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
            ) : (
              /* Chế độ xem dạng bảng thông số kỹ thuật gọn kiểu Nhật (Spec Table) */
              <div className="overflow-x-auto rounded-md border border-neutral-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-100 text-neutral-700">
                    <tr>
                      <th className="p-2.5">Sản phẩm</th>
                      <th className="p-2.5">Grade / Tỉ lệ</th>
                      <th className="p-2.5">Trạng thái</th>
                      <th className="p-2.5 text-right">Giá bán</th>
                      <th className="p-2.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {products.map((p) => {
                      const isPre = Boolean(p.la_pre_order || p.trang_thai_hang === 'PRE_ORDER');
                      const isOut = isPre
                        ? Number(p.so_slot_pre_order || 0) <= 0
                        : p.trang_thai_hang === 'HET_HANG' || Number(p.so_luong_kha_dung || 0) <= 0;
                      const price = getEffectivePrice(p);
                      const wished = wishlistIds.includes(p.ma_san_pham);
                      const compared = compareIds.includes(p.ma_san_pham);
                      return (
                        <tr key={p.ma_san_pham} className="hover:bg-neutral-50">
                          <td className="p-2.5">
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => toggleWishlist(p)}
                                className="shrink-0 text-neutral-400 hover:text-red-600"
                              >
                                <Heart className={`h-4 w-4 ${wished ? 'fill-red-600 text-red-600' : ''}`} />
                              </button>
                              <img
                                src={resolveAssetUrl(p.anh_chinh)}
                                alt={p.ten_san_pham}
                                onError={handleImgError}
                                className="h-10 w-10 shrink-0 rounded border border-neutral-200 bg-white object-contain p-0.5"
                              />
                              <div>
                                <Link
                                  to={`/san-pham/${p.duong_dan_slug}`}
                                  className="font-bold text-brand-navy hover:text-brand-orange"
                                >
                                  {p.ten_san_pham}
                                </Link>
                                <div className="text-[11px] text-neutral-500">{p.ten_thuong_hieu}</div>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap p-2.5 font-mono">
                            {[p.cap_do_grade, p.ti_le_scale].filter(Boolean).join(' • ') || '—'}
                          </td>
                          <td className="whitespace-nowrap p-2.5">
                            {isPre ? (
                              <span className="font-semibold text-brand-orange">
                                Pre-order ({p.so_slot_pre_order} slot)
                              </span>
                            ) : isOut ? (
                              <span className="text-neutral-400">Hết hàng</span>
                            ) : (
                              <span className="font-semibold text-emerald-700">
                                Sẵn {p.so_luong_kha_dung}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap p-2.5 text-right font-mono font-black text-red-600">
                            {formatVnd(price)}
                          </td>
                          <td className="whitespace-nowrap p-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isOut}
                                onClick={() => handleQuickBuy(p)}
                                className={`rounded px-2.5 py-1 font-bold ${
                                  isOut
                                    ? 'cursor-not-allowed bg-neutral-200 text-neutral-500'
                                    : isPre
                                      ? 'bg-brand-orange text-white hover:bg-brand-orangeHover'
                                      : 'bg-brand-navy text-white hover:bg-brand-orange'
                                }`}
                              >
                                {isOut ? 'Hết' : isPre ? 'Đặt cọc' : 'Mua ngay'}
                              </button>
                              <button
                                type="button"
                                disabled={isOut}
                                onClick={() => addToCart(p)}
                                className="rounded border border-neutral-300 px-2 py-1 font-semibold hover:border-brand-navy disabled:opacity-40"
                              >
                                + Giỏ
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleCompare(p.ma_san_pham)}
                                className={`rounded border px-2 py-1 font-semibold ${
                                  compared
                                    ? 'border-brand-orange bg-brand-orangeSoft text-brand-orange'
                                    : 'border-neutral-300 hover:border-brand-navy'
                                }`}
                              >
                                <Scale className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Thanh điều hướng phân trang */}
            {totalPages > 1 && (
              <div className="mt-6 flex items-center justify-center gap-1.5 border-t border-neutral-200 pt-4">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => updateParam({ page: page - 1 })}
                  className="rounded border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:border-brand-navy disabled:opacity-40"
                >
                  ← Trước
                </button>
                <span className="px-3 font-mono text-xs font-bold text-brand-navy">
                  Trang {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => updateParam({ page: page + 1 })}
                  className="rounded border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:border-brand-navy disabled:opacity-40"
                >
                  Sau →
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Khối bài viết tin tức, sự kiện & hướng dẫn lắp ráp mới nhất */}
      {articles.length > 0 && (
        <section className="rounded-lg border border-neutral-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between border-b border-neutral-200 pb-2.5">
            <h2 className="text-sm font-black uppercase tracking-wider text-brand-navy">
              Tin tức, Sự kiện &amp; Hướng dẫn lắp ráp
            </h2>
            <Link to="/tin-tuc" className="text-xs font-bold text-brand-orange hover:underline">
              Xem tất cả →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {articles.map((a) => (
              <Link
                key={a.ma_bai_viet}
                to={`/tin-tuc/${a.duong_dan_slug}`}
                className="group rounded-md border border-neutral-200 bg-white p-4 transition hover:border-brand-navy"
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-bold text-brand-orange">{a.chuyen_muc}</span>
                  <span className="text-neutral-400">{formatDate(a.ngay_xuat_ban)}</span>
                </div>
                <h3 className="mt-2 text-sm font-bold leading-snug text-brand-navy group-hover:text-brand-orange">
                  {a.tieu_de}
                </h3>
                <div className="mt-2 text-xs text-neutral-500">Tác giả: {a.ten_tac_gia}</div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
