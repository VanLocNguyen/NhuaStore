/**
 * @file NotFoundPage.jsx
 * @description Trang thông báo lỗi 404 hiển thị khi người dùng truy cập đường dẫn không tồn tại.
 */

import { Link } from 'react-router-dom';

/**
 * Component trang 404 kèm nút điều hướng quay về Trang chủ Nhựa Store.
 * @returns {JSX.Element} Giao diện thông báo không tìm thấy trang.
 */
export default function NotFoundPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
      <div className="rounded-lg border border-neutral-200 bg-white p-8 space-y-4">
        <div className="font-mono text-4xl font-black text-brand-orange">404</div>
        <h1 className="text-xl font-black text-brand-navy">Không tìm thấy trang bạn yêu cầu</h1>
        <p className="text-xs text-neutral-600">
          Đường dẫn có thể đã thay đổi hoặc mô hình không còn tồn tại trên hệ thống Nhựa Store.
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-block rounded-md bg-brand-navy px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-orange"
          >
            Quay về Trang chủ Nhựa Store
          </Link>
        </div>
      </div>
    </main>
  );
}
