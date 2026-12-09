/**
 * @file ChatWidget.jsx
 * @description Nút nổi (floating widget) ở góc dưới bên phải giúp khách hàng mở nhanh kênh tư vấn Zalo.
 * Khi người dùng đang ở trang chi tiết sản phẩm, widget tự động sao chép tên và link sản phẩm vào clipboard
 * để khách dán nhanh vào khung chat Zalo.
 */

import { useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { getZaloChatUrl } from '../utils/zalo';

/**
 * Component nút tư vấn Zalo cố định ở góc dưới phải màn hình.
 * @returns {JSX.Element} Nút bấm mở Zalo kèm ngữ cảnh sản phẩm đang xem.
 */
export default function ChatWidget() {
  const { showToast } = useCart();
  const location = useLocation();
  const zaloUrl = getZaloChatUrl();

  /**
   * Xử lý khi người dùng bấm nút tư vấn Zalo:
   * - Nếu đang ở trang chi tiết sản phẩm (`/san-pham/...`), sao chép sẵn lời nhắn kèm tên & URL sản phẩm
   *   và hiển thị toast thông báo.
   * - Mở tab chat Zalo của Nhựa Store.
   */
  const handleOpenZalo = () => {
    if (location.pathname.startsWith('/san-pham/')) {
      const heading = document.querySelector('main h1')?.textContent?.trim();
      const label = heading || location.pathname.replace('/san-pham/', '');
      const contextText = `Mình cần tư vấn sản phẩm Nhựa Store: ${label} (${window.location.href})`;
      navigator.clipboard?.writeText(contextText).catch(() => {});
      showToast(`Đã sao chép tên sản phẩm "${label}" để dán vào Zalo!`);
    }
    window.open(zaloUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      <button
        type="button"
        onClick={handleOpenZalo}
        title="Tư vấn trực tiếp qua Zalo Nhựa Store"
        aria-label="Tư vấn qua Zalo"
        className="flex h-12 items-center gap-2 rounded-full bg-[#0068FF] px-4 text-xs font-bold text-white shadow-xl ring-4 ring-[#0068FF]/20 transition hover:scale-105 hover:bg-[#0052CC]"
      >
        <MessageCircle className="h-4 w-4" />
        <span>Tư vấn Zalo</span>
      </button>
    </div>
  );
}
