/**
 * @file CheckoutResultPage.jsx
 * @description Trang hiển thị kết quả trả về sau khi khách hàng hoàn tất hoặc hủy thanh toán qua cổng MoMo (`/checkout/result`).
 * Đọc các query params từ MoMo (`resultCode`, `orderId`, `amount`, `transId`, `message`),
 * phân loại trạng thái (thành công / đang chờ đối soát / thất bại) và đồng bộ lại giỏ hàng từ server.
 */

import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Clock } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { formatVnd } from '../utils/format';

/**
 * Component trang kết quả thanh toán MoMo (áp dụng cho cả thanh toán đơn mới, thanh toán lại và tất toán Pre-order).
 * @returns {JSX.Element} Tóm tắt kết quả giao dịch và nút điều hướng sang danh sách đơn hàng hoặc trang chủ.
 */
export default function CheckoutResultPage() {
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { fetchServerCart, setBuyNowItem } = useCart();

  // Đọc các tham số callback do cổng thanh toán MoMo gắn trên URL
  const resultCode = searchParams.get('resultCode');
  const orderId = searchParams.get('orderId') || '';
  const amount = searchParams.get('amount');
  const transId = searchParams.get('transId') || '';
  const message = searchParams.get('message') || '';

  // Phân tích kết quả giao dịch: `0` là thành công, `1000`/`7000`/rỗng là đang chờ xử lý, còn lại là thất bại
  const isSuccess = resultCode === '0';
  const isPending = resultCode === null || resultCode === '' || resultCode === '1000' || resultCode === '7000';
  // Nhận diện giao dịch tất toán Pre-order và loại bỏ hậu tố `-SETTLE` / `-RETRY` để hiển thị mã đơn gốc
  const isSettle = /-SETTLE(?:-\d+)?$/.test(orderId);
  const displayOrderCode = orderId.replace(/-(?:SETTLE|RETRY)(?:-\d+)?$/, '');

  // Xóa trạng thái "Mua ngay" và làm mới giỏ hàng server sau khi quay về từ cổng thanh toán
  useEffect(() => {
    setBuyNowItem(null);
    if (isAuthenticated) {
      fetchServerCart();
    }
  }, [isAuthenticated, fetchServerCart, setBuyNowItem]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-6 sm:p-8">
        {/* Biểu tượng và thông điệp trạng thái giao dịch */}
        <div className="flex items-start gap-4 border-b border-neutral-200 pb-5">
          {isSuccess ? (
            <CheckCircle2 className="h-10 w-10 shrink-0 text-emerald-600" />
          ) : isPending ? (
            <Clock className="h-10 w-10 shrink-0 text-amber-500" />
          ) : (
            <XCircle className="h-10 w-10 shrink-0 text-red-600" />
          )}

          <div>
            <div
              className={`font-mono text-xs font-bold ${
                isSuccess ? 'text-emerald-700' : isPending ? 'text-amber-700' : 'text-red-600'
              }`}
            >
              {isSuccess
                ? 'THANH TOÁN MOMO THÀNH CÔNG'
                : isPending
                  ? 'ĐANG CHỜ XÁC NHẬN GIAO DỊCH'
                  : 'THANH TOÁN MOMO CHƯA HOÀN TẤT'}
            </div>
            <h1 className="mt-1 text-xl font-black text-brand-navy">
              {isSuccess
                ? isSettle
                  ? 'Đã tất toán đơn Pre-order thành công!'
                  : 'Cảm ơn bạn đã thanh toán tại Nhựa Store!'
                : isPending
                  ? 'Giao dịch đang được hệ thống MoMo đối soát'
                  : 'Giao dịch đã bị hủy hoặc gặp lỗi'}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600">
              {isSuccess
                ? 'Hệ thống đã tiếp nhận kết quả thanh toán qua MoMo IPN và đang tự động cập nhật trạng thái đơn hàng của bạn.'
                : message ||
                  'Đơn hàng vẫn được giữ tồn kho/slot trong thời hạn 20 phút. Bạn có thể bấm "Thanh toán lại MoMo" trong mục Đơn hàng của tôi.'}
            </p>
          </div>
        </div>

        {/* Khối thông tin đối chiếu giao dịch (mã đơn, mã MoMo, số tiền, mã phản hồi) */}
        <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-4 text-xs">
          {displayOrderCode && (
            <div className="flex justify-between">
              <span className="text-neutral-500">Mã đơn hàng</span>
              <span className="font-mono font-bold text-brand-navy">{displayOrderCode}</span>
            </div>
          )}
          {transId && (
            <div className="flex justify-between">
              <span className="text-neutral-500">Mã giao dịch MoMo</span>
              <span className="font-mono font-bold text-brand-navy">{transId}</span>
            </div>
          )}
          {amount && (
            <div className="flex justify-between">
              <span className="text-neutral-500">Số tiền giao dịch</span>
              <span className="font-mono font-black text-red-600">{formatVnd(amount)}</span>
            </div>
          )}
          {resultCode !== null && (
            <div className="flex justify-between">
              <span className="text-neutral-500">Mã phản hồi MoMo</span>
              <span className="font-mono">{resultCode}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/tai-khoan"
            className="rounded-md bg-brand-navy px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-orange"
          >
            Xem đơn hàng của tôi →
          </Link>
          <Link
            to="/"
            className="rounded-md border border-neutral-300 px-5 py-2.5 text-xs font-bold text-neutral-700 hover:border-brand-navy"
          >
            Quay về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
