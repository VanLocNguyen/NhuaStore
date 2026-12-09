/**
 * @file Navbar.jsx
 * @description Thanh điều hướng chính (sticky header) của Nhựa Store.
 * Gồm 3 tầng: dải tiện ích trên cùng (sao chép mã giảm giá tân thủ), hàng tìm kiếm + nút Yêu thích/Giỏ hàng/Tài khoản,
 * và thanh điều hướng phụ chứa dropdown danh mục động, các liên kết nhanh (Flash Sale, Pre-order, Tin tức, Chính sách)
 * cùng lối vào So sánh, Đơn hàng và cổng Staff/Admin theo quyền tài khoản.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ShoppingCart,
  Heart,
  User,
  Search,
  Scale,
  LogOut,
  ShieldCheck,
  Wrench,
  Menu,
  ChevronDown,
  Zap,
  Package,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { handleImgError, resolveAssetUrl } from '../utils/format';

/**
 * Component thanh điều hướng cố định phía trên toàn bộ trang.
 * @returns {JSX.Element} Thanh utility strip và header chính của website.
 */
export default function Navbar() {
  const { totalCount, compareIds, wishlistIds, showToast } = useCart();
  const { user, isAuthenticated, isStaff, isAdmin, logout } = useAuth();
  const location = useLocation();
  const [keyword, setKeyword] = useState(() => new URLSearchParams(location.search).get('q') || '');
  const [catOpen, setCatOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const catMenuRef = useRef(null);
  const navigate = useNavigate();

  // Đồng bộ từ khóa ô tìm kiếm khi query string `?q=` trên URL thay đổi
  useEffect(() => {
    const qParam = new URLSearchParams(location.search).get('q') || '';
    setKeyword(qParam);
  }, [location.search]);

  // Tải cây danh mục sản phẩm từ backend để đổ vào dropdown "Danh mục"
  useEffect(() => {
    api
      .get('/catalog/categories')
      .then((res) => setCategories(res.data?.data || []))
      .catch(() => {});
  }, []);

  // Đóng dropdown danh mục khi người dùng nhấp chuột ra ngoài vùng menu
  useEffect(() => {
    /**
     * Kiểm tra vị trí click; nếu nằm ngoài `catMenuRef` thì ẩn dropdown danh mục.
     * @param {MouseEvent} e - Sự kiện mousedown trên document.
     */
    const handleClickOutside = (e) => {
      if (catMenuRef.current && !catMenuRef.current.contains(e.target)) {
        setCatOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Đọc các tham số lọc hiện tại trên URL để làm nổi bật mục đang chọn
  const searchParams = new URLSearchParams(location.search);
  const activeCat = searchParams.get('danh_muc') || '';
  const activeStatus = searchParams.get('trang_thai') || '';
  const isFlash = searchParams.get('flash_sale') === 'true';

  // Xây dựng danh sách danh mục cấp 1 động từ API; fallback về danh sách mặc định nếu API chưa trả về
  const rootCat = categories.find((c) => !c.ma_danh_muc_cha);
  const dynamicPrimaryCats = rootCat
    ? categories.filter((c) => c.ma_danh_muc_cha === rootCat.ma_danh_muc)
    : categories.filter((c) => !c.ma_danh_muc_cha);

  const navCategories =
    dynamicPrimaryCats.length > 0
      ? [
          { slug: '', label: 'Tất cả sản phẩm', hint: 'Toàn bộ kho' },
          ...dynamicPrimaryCats.map((c) => {
            const childCount = categories.filter((ch) => ch.ma_danh_muc_cha === c.ma_danh_muc).length;
            return {
              slug: c.duong_dan_slug,
              label: c.ten_danh_muc,
              hint: childCount > 0 ? `${childCount} mục con` : 'Chính hãng',
            };
          }),
        ]
      : [
          { slug: '', label: 'Tất cả sản phẩm', hint: 'Toàn bộ kho' },
          { slug: 'gunpla', label: 'Gunpla', hint: 'EG / HG / RG / MG / PG' },
          { slug: 'mecha-robot', label: 'Mecha Trung Quốc', hint: 'Motor Nuclear / HEMOXIAN / SNAA' },
          { slug: 'blokees-blind-box', label: 'Blokees & Blind Box', hint: 'Transformers / Ultraman / Marvel' },
          { slug: 'dung-cu-phu-kien', label: 'Dụng cụ & Phụ kiện', hint: 'Action Base / Trưng bày' },
          { slug: 'pre-order', label: 'Hàng Đặt Trước', hint: 'Pre-Order chính hãng' },
        ];

  /**
   * Đăng xuất tài khoản hiện tại, hiển thị thông báo toast và điều hướng về trang chủ.
   */
  const handleLogout = async () => {
    await logout();
    showToast('Đã đăng xuất tài khoản');
    navigate('/');
  };

  /**
   * Gửi form tìm kiếm sản phẩm bằng cách điều hướng về trang chủ kèm query `?q=...`.
   * @param {React.FormEvent} e - Sự kiện submit của form tìm kiếm.
   */
  const handleSearch = (e) => {
    e.preventDefault();
    const q = keyword.trim();
    navigate(q ? `/?q=${encodeURIComponent(q)}` : '/');
  };

  /**
   * Sao chép nhanh mã giảm giá dành cho thành viên mới (`NHUANEWBIE5`) vào clipboard.
   */
  const copyNewbieCode = () => {
    navigator.clipboard?.writeText('NHUANEWBIE5').catch(() => {});
    showToast('Đã sao chép mã giảm giá: NHUANEWBIE5');
  };

  /**
   * Kiểm tra đường dẫn hiện tại có trùng khớp chính xác với `path` để tô sáng trạng thái active.
   * @param {string} path - Đường dẫn cần so sánh.
   * @returns {boolean} `true` nếu đang ở đúng trang đó.
   */
  const isActivePath = (path) => location.pathname === path;

  return (
    <>
      {/* Top Utility Strip (Runner Navy #151D2A) */}
      <div className="bg-brand-navy text-xs text-neutral-300">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6">
          <span>Nhựa Store • Chính hãng Bandai Spirits • Kotobukiya • Motor Nuclear • Blokees</span>
          <div className="flex flex-wrap items-center gap-4">
            <span>
              Mã thành viên mới:{' '}
              <button
                type="button"
                onClick={copyNewbieCode}
                className="font-mono font-bold text-brand-orange underline hover:text-amber-300"
              >
                NHUANEWBIE5
              </button>
            </span>
            <span className="hidden md:inline text-neutral-400">
              Bảo hành part lỗi 7 ngày kèm Video Unboxing
            </span>
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/logo-nhua-store.jpg"
              alt="Nhựa Store"
              className="h-10 w-10 rounded border border-neutral-800 bg-brand-navy object-cover shadow-sm"
            />
            <div>
              <div className="text-base font-black leading-none tracking-tight text-brand-navy">
                NHỰA <span className="text-brand-orange">STORE</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] leading-none text-neutral-400">
                BUILD WITH PASSION • MODEL KIT
              </div>
            </div>
          </Link>

          {/* Search Bar */}
          <form
            onSubmit={handleSearch}
            className="order-3 w-full md:order-2 md:w-auto md:flex-1 md:max-w-lg"
          >
            <div className="flex overflow-hidden rounded-md border border-neutral-300 bg-white focus-within:border-brand-navy">
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm RG Hi-Nu, MG Barbatos, Motor Nuclear, Blokees Marvel..."
                className="w-full px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Tìm kiếm"
                className="inline-flex items-center justify-center bg-brand-navy px-3.5 text-white transition hover:bg-brand-orange"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
          </form>

          {/* Right Action Buttons: Yêu thích cạnh Giỏ hàng + Tài khoản */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            <Link
              to="/yeu-thich"
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-bold transition ${
                isActivePath('/yeu-thich')
                  ? 'border-red-600 bg-red-50 text-red-700'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:border-red-400 hover:text-red-600'
              }`}
            >
              <Heart
                className={`h-4 w-4 ${
                  wishlistIds.length > 0 || isActivePath('/yeu-thich')
                    ? 'fill-red-600 text-red-600'
                    : ''
                }`}
              />
              <span className="hidden sm:inline">Yêu thích</span>
              <span
                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-xs font-bold ${
                  wishlistIds.length > 0
                    ? 'bg-red-600 text-white'
                    : 'bg-neutral-200 text-neutral-700'
                }`}
              >
                {wishlistIds.length}
              </span>
            </Link>

            <Link
              to="/gio-hang"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-white transition ${
                isActivePath('/gio-hang')
                  ? 'bg-brand-orange'
                  : 'bg-brand-navy hover:bg-brand-orange'
              }`}
            >
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">Giỏ hàng</span>
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1.5 font-mono text-xs font-black text-brand-navy">
                {totalCount}
              </span>
            </Link>

            {isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <Link
                  to="/tai-khoan"
                  className="inline-flex items-center gap-1.5 rounded-md border border-brand-navy bg-white px-2.5 py-1.5 text-xs font-bold text-brand-navy transition hover:border-brand-orange hover:text-brand-orange"
                >
                  {user.anh_dai_dien ? (
                    <img
                      src={resolveAssetUrl(user.anh_dai_dien)}
                      alt={user.ho_ten}
                      onError={handleImgError}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <User className="h-4 w-4" />
                  )}
                  <span className="hidden max-w-[100px] truncate lg:inline">{user.ho_ten}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Đăng xuất"
                  className="rounded-md border border-neutral-300 p-2 text-neutral-600 transition hover:border-red-500 hover:text-red-600"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/dang-nhap"
                className="inline-flex items-center gap-1.5 rounded-md border border-brand-navy px-3 py-2 text-xs font-bold text-brand-navy transition hover:bg-brand-navy hover:text-white"
              >
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">Đăng nhập</span>
              </Link>
            )}
          </div>
        </div>

        {/* Sub-Navigation (Phương án 1: Dropdown Danh mục + 4 mục chính + So sánh/Đơn hàng bên phải) */}
        <div className="border-t border-neutral-100 bg-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 text-xs sm:px-6">
            {/* Left + Center */}
            <div className="flex items-center gap-4 sm:gap-5">
              {/* Dropdown Danh mục sản phẩm */}
              <div className="relative py-1.5" ref={catMenuRef}>
                <button
                  type="button"
                  onClick={() => setCatOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                    catOpen || activeCat
                      ? 'bg-brand-orange text-white'
                      : 'bg-brand-navy text-white hover:bg-brand-orange'
                  }`}
                >
                  <Menu className="h-3.5 w-3.5" />
                  <span>Danh mục</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition ${catOpen ? 'rotate-180' : ''}`} />
                </button>

                {catOpen && (
                  <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-lg border border-neutral-200 bg-white p-1.5 shadow-xl">
                    {navCategories.map((c) => {
                      const selected = isActivePath('/') && activeCat === c.slug && !activeStatus && !isFlash;
                      return (
                        <Link
                          key={c.slug || 'all'}
                          to={c.slug ? `/?danh_muc=${c.slug}` : '/'}
                          onClick={() => setCatOpen(false)}
                          className={`flex items-center justify-between rounded-md px-3 py-2 text-xs transition ${
                            selected
                              ? 'bg-brand-orangeSoft font-bold text-brand-orangeHover'
                              : 'text-neutral-700 hover:bg-neutral-50 hover:text-brand-navy'
                          }`}
                        >
                          <span className="font-semibold">{c.label}</span>
                          <span className="font-mono text-[10px] text-neutral-400">{c.hint}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4 Primary Links */}
              <nav className="flex items-center gap-4 sm:gap-5 overflow-x-auto no-scrollbar whitespace-nowrap">
                <Link
                  to="/"
                  className={`border-b-2 py-2.5 font-semibold transition ${
                    isActivePath('/') && !activeCat && !activeStatus && !isFlash
                      ? 'border-brand-orange font-bold text-brand-navy'
                      : 'border-transparent text-neutral-600 hover:text-brand-navy'
                  }`}
                >
                  Trang chủ
                </Link>

                <Link
                  to="/?flash_sale=true"
                  className={`border-b-2 py-2.5 font-semibold transition ${
                    isFlash
                      ? 'border-brand-orange font-bold text-brand-navy'
                      : 'border-transparent text-neutral-600 hover:text-brand-navy'
                  }`}
                >
                  Flash Sale
                </Link>

                <Link
                  to="/?trang_thai=PRE_ORDER"
                  className={`border-b-2 py-2.5 font-semibold transition ${
                    activeStatus === 'PRE_ORDER'
                      ? 'border-brand-orange font-bold text-brand-navy'
                      : 'border-transparent text-neutral-600 hover:text-brand-navy'
                  }`}
                >
                  Pre-order
                </Link>

                <Link
                  to="/tin-tuc"
                  className={`border-b-2 py-2.5 font-semibold transition ${
                    location.pathname.startsWith('/tin-tuc')
                      ? 'border-brand-orange font-bold text-brand-navy'
                      : 'border-transparent text-neutral-600 hover:text-brand-navy'
                  }`}
                >
                  Tin tức
                </Link>

                <Link
                  to="/cua-hang"
                  className={`border-b-2 py-2.5 font-semibold transition ${
                    isActivePath('/cua-hang') || isActivePath('/chinh-sach')
                      ? 'border-brand-orange font-bold text-brand-navy'
                      : 'border-transparent text-neutral-600 hover:text-brand-navy'
                  }`}
                >
                  Cửa hàng &amp; Chính sách
                </Link>
              </nav>
            </div>

            {/* Right Utilities */}
            <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
              <Link
                to="/so-sanh"
                className={`inline-flex items-center gap-1.5 font-semibold transition ${
                  isActivePath('/so-sanh') ? 'font-bold text-brand-orange' : 'text-neutral-600 hover:text-brand-navy'
                }`}
              >
                <Scale className="h-3.5 w-3.5" />
                <span className="hidden md:inline">So sánh</span>
                <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-navy">
                  {compareIds.length}/3
                </span>
              </Link>

              {isAuthenticated && (
                <>
                  <span className="hidden sm:inline text-neutral-200">|</span>
                  <Link
                    to="/tai-khoan"
                    className={`hidden sm:inline-flex items-center gap-1.5 font-semibold transition ${
                      isActivePath('/tai-khoan') ? 'font-bold text-brand-orange' : 'text-neutral-600 hover:text-brand-navy'
                    }`}
                  >
                    <Package className="h-3.5 w-3.5" />
                    <span>Đơn hàng</span>
                  </Link>
                </>
              )}

              {isStaff && (
                <Link
                  to="/staff"
                  className="inline-flex items-center gap-1 rounded bg-brand-navy px-2.5 py-1 font-bold text-white hover:bg-brand-orange"
                >
                  <Wrench className="h-3.5 w-3.5" /> Staff
                </Link>
              )}
              {isAdmin && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1 rounded bg-brand-orange px-2.5 py-1 font-bold text-white hover:bg-brand-orangeHover"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Admin
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
