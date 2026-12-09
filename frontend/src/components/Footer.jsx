/**
 * @file Footer.jsx
 * @description Chân trang (footer) dùng chung cho toàn bộ website Nhựa Store.
 * Hiển thị thông tin thương hiệu, đối tác vận chuyển, liên kết nhanh đến danh mục sản phẩm,
 * chính sách bảo hành/hỗ trợ và nút liên hệ tư vấn qua Zalo.
 */

import { Link } from 'react-router-dom';
import { getZaloChatUrl } from '../utils/zalo';

/**
 * Component chân trang bố cục 4 cột kèm thanh bản quyền phía dưới.
 * @returns {JSX.Element} Phần footer của ứng dụng.
 */
export default function Footer() {
  const zaloUrl = getZaloChatUrl();

  return (
    <footer className="mt-14 bg-brand-navy text-xs text-neutral-300">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        {/* Cột 1: Thương hiệu & Đơn vị vận chuyển */}
        <div className="space-y-4">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <img
              src="/logo-nhua-store.jpg"
              alt="Nhựa Store"
              className="h-9 w-9 rounded border border-white/15 bg-brand-navy object-cover"
            />
            <span className="text-base font-black tracking-tight text-white">
              NHỰA <span className="text-brand-orange">STORE</span>
            </span>
          </Link>

          <p className="leading-relaxed text-neutral-400">
            Hệ thống thương mại điện tử chuyên cung cấp mô hình lắp ráp Gunpla, Mecha Girl, dụng cụ
            và nhận đặt hàng Pre-order chính hãng.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="rounded-md border border-white/10 bg-brand-navyHover px-3 py-1.5 font-semibold text-neutral-200">
              GHN Express
            </span>
            <span className="rounded-md border border-white/10 bg-brand-navyHover px-3 py-1.5 font-semibold text-neutral-200">
              GHTK
            </span>
          </div>
        </div>

        {/* Cột 2: Danh mục chính */}
        <div>
          <h3 className="text-sm font-bold text-white">Danh mục chính</h3>
          <ul className="mt-4 space-y-2.5 text-neutral-400">
            <li>
              <Link to="/?danh_muc=gunpla" className="transition hover:text-brand-orange">
                Gunpla (EG, HG, RG, MG, PG)
              </Link>
            </li>
            <li>
              <Link to="/?danh_muc=blokees-blind-box" className="transition hover:text-brand-orange">
                Blokees &amp; Blind Box (Transformers, Ultraman, Marvel)
              </Link>
            </li>
            <li>
              <Link to="/?trang_thai=PRE_ORDER" className="transition hover:text-brand-orange">
                Pre-order Cọc Online
              </Link>
            </li>
            <li>
              <Link to="/?danh_muc=dung-cu-phu-kien" className="transition hover:text-brand-orange">
                Đế dựng &amp; Phụ kiện trưng bày
              </Link>
            </li>
          </ul>
        </div>

        {/* Cột 3: Hỗ trợ & Chính sách */}
        <div>
          <h3 className="text-sm font-bold text-white">Hỗ trợ &amp; Chính sách</h3>
          <ul className="mt-4 space-y-2.5 text-neutral-400">
            <li>
              <Link to="/cua-hang" className="transition hover:text-brand-orange">
                Showroom, Hotline &amp; Bản đồ cửa hàng
              </Link>
            </li>
            <li>
              <Link to="/chinh-sach" className="transition hover:text-brand-orange">
                Bảo hành Runner &amp; Đổi trả 7 ngày (Video Unboxing)
              </Link>
            </li>
            <li>
              <Link to="/tai-khoan" className="transition hover:text-brand-orange">
                Tra cứu đơn hàng &amp; Thanh toán Pre-order
              </Link>
            </li>
            <li>
              <Link to="/tai-khoan" className="transition hover:text-brand-orange">
                Hạng thành viên &amp; Tích điểm thưởng
              </Link>
            </li>
          </ul>
        </div>

        {/* Cột 4: Tư vấn Builder 24/7 */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-white">Tư vấn Builder 24/7</h3>
          <p className="leading-relaxed text-neutral-400">
            Cần tư vấn chọn kềm, sơn hoặc kiểm tra tiến độ hàng Pre-order?
          </p>
          <a
            href={zaloUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-lg bg-brand-orange px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-orangeHover"
          >
            Chat Hỗ Trợ Qua Zalo
          </a>
        </div>
      </div>

      {/* Bottom Copyright Bar */}
      <div className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-4 text-center text-xs text-neutral-400 sm:px-6">
          © 2026 Nhựa Store — Hệ thống Thương mại Điện tử Mô hình Lắp ráp Chính hãng.
        </div>
      </div>
    </footer>
  );
}
