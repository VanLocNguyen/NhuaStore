/**
 * @file StoreInfoPage.jsx
 * @description Trang Thông tin Showroom, bản đồ vị trí cửa hàng và các Chính sách bán hàng
 * (Bảo hành runner & đổi trả 7 ngày, đóng gói & vận chuyển GHN/GHTK, đặt cọc Pre-order & thanh toán,
 * hạng thành viên & tích điểm). Phục vụ chung cho cả 2 route `/cua-hang` và `/chinh-sach`.
 */

import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MapPin, Phone, Clock, ShieldCheck, Truck, RotateCcw, CreditCard } from 'lucide-react';
import { getZaloChatUrl } from '../utils/zalo';

/**
 * Component trang thông tin cửa hàng & chính sách, tự động cuộn xuống mục `#chinh-sach`
 * nếu người dùng truy cập từ đường dẫn `/chinh-sach`.
 * @returns {JSX.Element} Nội dung showroom, bản đồ OpenStreetMap và lưới 4 chính sách chính.
 */
export default function StoreInfoPage() {
  const zaloUrl = getZaloChatUrl();
  const location = useLocation();

  // Tự động cuộn tới đúng khu vực tương ứng với route (`/chinh-sach` hoặc đầu trang `/cua-hang`)
  useEffect(() => {
    if (location.pathname === '/chinh-sach') {
      document.getElementById('chinh-sach')?.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <section className="rounded-lg border border-neutral-200 bg-brand-navy p-6 text-white sm:p-8">
        <div className="font-mono text-xs font-bold text-brand-orange">NHỰA STORE // SHOWROOM &amp; CHÍNH SÁCH</div>
        <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
          Thông tin Cửa hàng, Bảo hành Runner &amp; Chính sách Vận chuyển
        </h1>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-neutral-300">
          Nhựa Store chuyên cung cấp mô hình lắp ráp chính hãng Bandai Spirits, Kotobukiya, Motor Nuclear,
          SNAA, HEMOXIAN và Blokees. Cam kết đóng gói chống sốc 4 góc hộp và bảo hành part lỗi minh bạch.
        </p>
      </section>

      {/* Showroom + Map */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 lg:col-span-5">
          <h2 className="border-b border-neutral-200 pb-2.5 text-sm font-black uppercase tracking-wider text-brand-navy">
            Hệ thống Showroom &amp; Liên hệ
          </h2>
          <div className="space-y-3 text-xs text-neutral-700">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange" />
              <div>
                <div className="font-bold text-brand-navy">Showroom Nhựa Store TP. Hồ Chí Minh</div>
                <p className="mt-0.5 text-neutral-600">
                  12 Nguyễn Huệ, Phường Bến Nghé, TP. Hồ Chí Minh (Khu vực trưng bày Gunpla, Mecha Girl &amp; Bàn Workshop)
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange" />
              <div>
                <div className="font-bold text-brand-navy">Hotline &amp; Zalo CSKH</div>
                <p className="mt-0.5 font-mono text-neutral-600">0945 137 403 • support@nhuastore.vn</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange" />
              <div>
                <div className="font-bold text-brand-navy">Giờ mở cửa</div>
                <p className="mt-0.5 text-neutral-600">09:00 – 21:30 (Tất cả các ngày trong tuần, kể cả Thứ 7 &amp; CN)</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-[#0068FF] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#0052CC]"
            >
              Chat Zalo OA ngay
            </a>
            <Link
              to="/tin-tuc"
              className="rounded-md border border-brand-navy px-4 py-2 text-xs font-bold text-brand-navy hover:bg-neutral-100"
            >
              Xem lịch Workshop
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white lg:col-span-7">
          <iframe
            title="Bản đồ Showroom Nhựa Store"
            src="https://www.openstreetmap.org/export/embed.html?bbox=106.698%2C10.770%2C106.710%2C10.779&layer=mapnik&marker=10.7743%2C106.7037"
            className="h-72 w-full border-0 lg:h-full lg:min-h-[280px]"
            loading="lazy"
          />
        </div>
      </section>

      {/* Policies Grid */}
      <section id="chinh-sach" className="grid grid-cols-1 gap-5 md:grid-cols-2 scroll-mt-24">
        <article className="space-y-2.5 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
          <h2 className="flex items-center gap-2 border-b border-neutral-200 pb-2 text-sm font-black text-brand-navy">
            <RotateCcw className="h-4 w-4 text-brand-orange" />
            1. Chính sách Bảo hành Runner &amp; Đổi trả 7 ngày
          </h2>
          <ul className="list-disc space-y-1.5 pl-4 leading-relaxed text-neutral-700">
            <li>Áp dụng đổi kit mới hoặc hoàn tiền trong vòng <strong>7 ngày</strong> kể từ khi đơn hàng đạt trạng thái <strong>HOÀN_THÀNH</strong>.</li>
            <li>Hỗ trợ các lỗi từ nhà sản xuất / vận chuyển: <strong>Gãy runner, Thiếu part, Móp hộp nặng, Giao sai hàng</strong>.</li>
            <li><strong>Điều kiện bắt buộc:</strong> Khách hàng quay <strong>Video Unboxing liền mạch</strong> từ lúc kiện hàng còn nguyên seal/tem vận đơn và chụp cận cảnh vỉ part lỗi.</li>
            <li>Runner phải còn nguyên bọc nilon, chưa cắt part, chưa dán keo hoặc sơn phủ. Hàng lỗi sau khi Staff kiểm định đạt (<code>NGUYEN_VEN</code>) sẽ được chuyển Admin duyệt đổi kit mới hoặc hoàn tiền tự động qua MoMo.</li>
          </ul>
        </article>

        <article className="space-y-2.5 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
          <h2 className="flex items-center gap-2 border-b border-neutral-200 pb-2 text-sm font-black text-brand-navy">
            <Truck className="h-4 w-4 text-brand-orange" />
            2. Chính sách Đóng gói &amp; Vận chuyển (GHN / GHTK)
          </h2>
          <ul className="list-disc space-y-1.5 pl-4 leading-relaxed text-neutral-700">
            <li>Mọi hộp mô hình đều được bọc tối thiểu 2 lớp xốp hơi chống sốc, chèn góc cứng và dán tem Hàng Dễ Vỡ.</li>
            <li>Đối tác vận chuyển tích hợp API tính cước &amp; tạo mã vận đơn tự động: <strong>Giao Hàng Nhanh (GHN)</strong> và <strong>Giao Hàng Tiết Kiệm (GHTK)</strong>.</li>
            <li>Đơn hàng có sẵn (<code>IN_STOCK</code>) và đặt trước (<code>PRE_ORDER</code>) được tự động tách thành 2 vận đơn riêng để khách nhận hàng có sẵn sớm nhất.</li>
            <li>Trạng thái giao vận đồng bộ tự động qua Webhook từ hãng vận chuyển.</li>
          </ul>
        </article>

        <article className="space-y-2.5 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
          <h2 className="flex items-center gap-2 border-b border-neutral-200 pb-2 text-sm font-black text-brand-navy">
            <CreditCard className="h-4 w-4 text-brand-orange" />
            3. Chính sách Đặt cọc Pre-order &amp; Thanh toán
          </h2>
          <ul className="list-disc space-y-1.5 pl-4 leading-relaxed text-neutral-700">
            <li>Hỗ trợ 2 phương thức thanh toán: <strong>Ví điện tử MoMo</strong> (QR/App) và <strong>Thanh toán khi nhận hàng (COD)</strong>.</li>
            <li>Đơn <strong>COD trên 3.000.000 VNĐ</strong> bắt buộc xác thực mã <strong>OTP 6 số</strong> qua Email trước khi khởi tạo đơn.</li>
            <li>Sản phẩm <strong>Pre-order</strong> bắt buộc đặt cọc trực tuyến qua MoMo để giữ slot. Khi hàng về kho (<code>HANG_VE_KHO</code>), hệ thống gửi Email nhắc tất toán phần còn lại trong <strong>7 ngày</strong>; quá hạn đơn cọc tự động hủy.</li>
            <li>Đơn thanh toán MoMo chưa hoàn tất sau <strong>20 phút</strong> sẽ tự động hủy để hoàn trả tồn kho khả dụng / slot cọc.</li>
          </ul>
        </article>

        <article className="space-y-2.5 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
          <h2 className="flex items-center gap-2 border-b border-neutral-200 pb-2 text-sm font-black text-brand-navy">
            <ShieldCheck className="h-4 w-4 text-brand-orange" />
            4. Chương trình Hạng thành viên &amp; Tích điểm
          </h2>
          <ul className="list-disc space-y-1.5 pl-4 leading-relaxed text-neutral-700">
            <li>Mỗi <strong>10.000 VNĐ</strong> chi tiêu từ các đơn hàng <strong>HOÀN_THÀNH</strong> được tự động quy đổi thành <strong>1 điểm tích lũy</strong>.</li>
            <li>4 hạng thành viên tự động nâng hạng theo tổng chi tiêu:
              <span className="mt-1 block font-mono text-[11px] text-brand-navy">
                NEWBIE (0đ) → ME_NHUA (≥ 3 triệu) → NGHIEN_NHUA (≥ 10 triệu) → TRUM_NHUA (≥ 25 triệu)
              </span>
            </li>
            <li>Mỗi hạng mở khóa bộ mã giảm giá (Voucher) độc quyền hiển thị trực tiếp tại Trang chủ và bước Thanh toán.</li>
          </ul>
        </article>
      </section>
    </main>
  );
}
