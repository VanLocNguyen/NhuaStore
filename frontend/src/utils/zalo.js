/**
 * @file zalo.js
 * @description Các hàm tiện ích xây dựng đường dẫn và mở kênh hỗ trợ khách hàng qua Zalo.
 */

// Số điện thoại Zalo hỗ trợ mặc định khi không cấu hình biến môi trường
const DEFAULT_ZALO_PHONE = '0945137403';

/**
 * Tạo đường dẫn chat Zalo của cửa hàng, ưu tiên `VITE_ZALO_URL`,
 * nếu không có sẽ chuẩn hóa số điện thoại từ `VITE_ZALO_PHONE` hoặc số mặc định.
 * @returns {string} Đường dẫn đầy đủ đến trang chat Zalo.
 */
export function getZaloChatUrl() {
  const customUrl = import.meta.env.VITE_ZALO_URL?.trim();
  if (customUrl) {
    return customUrl;
  }

  // Lọc bỏ các ký tự không phải chữ số (khoảng trắng, dấu gạch ngang, dấu chấm...)
  const rawPhone = (import.meta.env.VITE_ZALO_PHONE || DEFAULT_ZALO_PHONE).trim();
  const normalizedPhone = rawPhone.replace(/[^\d]/g, '');
  return `https://zalo.me/${normalizedPhone || DEFAULT_ZALO_PHONE}`;
}

/**
 * Mở cửa sổ/tab mới dẫn tới trang chat Zalo của Nhựa Store một cách an toàn.
 */
export function openZaloChat() {
  window.open(getZaloChatUrl(), '_blank', 'noopener,noreferrer');
}
