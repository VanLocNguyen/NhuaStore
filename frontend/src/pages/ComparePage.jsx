/**
 * @file ComparePage.jsx
 * @description Trang So sánh mô hình (`/so-sanh`), cho phép đối chiếu tối đa 3 sản phẩm cùng lúc.
 * Gồm biểu đồ cột đối chiếu chiều cao trực quan (cm), bảng thông số kỹ thuật chi tiết
 * kèm chế độ lọc "Chỉ hiện điểm khác biệt", và nút Mua ngay/Đặt cọc/Thêm giỏ trực tiếp.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Scale, X } from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import {
  formatVnd,
  getEffectivePrice,
  getPreOrderDeposit,
  handleImgError,
  resolveAssetUrl,
  DIFFICULTY_LABELS,
} from '../utils/format';

/**
 * Component trang So sánh sản phẩm, tải dữ liệu từ API `/products/compare` dựa theo `compareIds`.
 * @returns {JSX.Element} Biểu đồ đối chiếu chiều cao và bảng so sánh thông số kỹ thuật.
 */
export default function ComparePage() {
  const { compareIds, toggleCompare, setCompareIds, addToCart, setBuyNowItem } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [loading, setLoading] = useState(false);

  // Tải thông tin chi tiết của các sản phẩm đang nằm trong danh sách so sánh
  useEffect(() => {
    if (!compareIds.length) {
      setItems([]);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .get('/products/compare', { params: { ids: compareIds.join(',') } })
      .then((res) => {
        if (!active) return;
        setItems(res.data?.data || []);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [compareIds]);

  /**
   * Đặt sản phẩm vào chế độ "Mua ngay" (số lượng 1) và điều hướng sang Checkout
   * (hoặc trang Đăng nhập kèm redirect nếu chưa đăng nhập).
   * @param {Object} product - Sản phẩm người dùng chọn mua ngay/đặt cọc.
   */
  const handleQuickBuy = (product) => {
    setBuyNowItem({ ...product, so_luong: 1 });
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/checkout?mode=buy-now');
      return;
    }
    navigate('/checkout?mode=buy-now');
  };

  // Xác định mốc chiều cao lớn nhất (tối thiểu 24 cm) để chia tỉ lệ cho biểu đồ cột
  const maxH = Math.max(...items.map((i) => Number(i.chieu_cao_cm || 0)), 24);

  // Cấu hình các hàng thông số cần đối chiếu; lọc bỏ hàng giống nhau hoàn toàn khi bật `onlyDiff`
  const specRows = [
    { label: 'Thương hiệu', fn: (i) => i.ten_thuong_hieu || '—' },
    { label: 'Danh mục', fn: (i) => i.ten_danh_muc || '—' },
    { label: 'Cấp độ (Gundam Bandai)', fn: (i) => i.cap_do_grade || 'Không áp dụng', mono: true },
    { label: 'Tỉ lệ (Scale)', fn: (i) => i.ti_le_scale || '—', mono: true },
    { label: 'Chiều cao', fn: (i) => (i.chieu_cao_cm ? `~${i.chieu_cao_cm} cm` : '—'), mono: true },
    { label: 'Độ khó', fn: (i) => DIFFICULTY_LABELS[i.do_kho] || i.do_kho || 'Trung bình' },
    { label: 'Chất liệu', fn: (i) => i.chat_lieu_nhua || '—' },
    {
      label: 'Tình trạng kho',
      fn: (i) =>
        i.la_pre_order || i.trang_thai_hang === 'PRE_ORDER'
          ? `Pre-order (Cọc ${formatVnd(getPreOrderDeposit(i))} • Còn ${i.so_slot_pre_order} slot)`
          : i.trang_thai_hang === 'HET_HANG' || Number(i.so_luong_kha_dung || 0) <= 0
            ? 'Tạm hết hàng'
            : `Có sẵn (${i.so_luong_kha_dung} hộp)`,
    },
    { label: 'Phụ kiện kèm theo', fn: (i) => i.phu_kien_kem_theo || '—', preLine: true },
  ].filter((r) => {
    if (!onlyDiff || items.length < 2) return true;
    return new Set(items.map(r.fn)).size > 1;
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-4">
          <div>
            <div className="font-mono text-xs text-neutral-500">ĐỐI CHIẾU THÔNG SỐ // TỐI ĐA 3 MẪU</div>
            <h1 className="mt-1 flex items-center gap-2 text-xl font-black text-brand-navy">
              <Scale className="h-5 w-5 text-brand-orange" />
              So sánh mô hình ({compareIds.length}/3)
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-neutral-700">
              <input
                type="checkbox"
                checked={onlyDiff}
                onChange={(e) => setOnlyDiff(e.target.checked)}
                className="accent-brand-orange"
              />
              Chỉ hiện điểm khác biệt
            </label>
            {compareIds.length > 0 && (
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="rounded border border-neutral-300 px-3 py-1.5 font-semibold text-neutral-600 hover:border-red-500 hover:text-red-600"
              >
                Xóa tất cả
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="h-64 animate-pulse rounded bg-neutral-100" />
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
            <p className="text-sm font-bold text-brand-navy">Chưa chọn sản phẩm nào để so sánh.</p>
            <Link
              to="/"
              className="mt-3 inline-block rounded-md bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
            >
              Quay lại chọn mô hình
            </Link>
          </div>
        ) : (
          <>
            {/* Visual Height Bar Chart */}
            <section className="rounded-md border border-neutral-200 bg-neutral-50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-brand-navy">
                  Biểu đồ đối chiếu chiều cao trực quan (cm)
                </h2>
                <span className="font-mono text-xs text-neutral-500">Thang đo tối đa: {maxH} cm</span>
              </div>
              <div className="flex h-40 items-end justify-around gap-6 border-b-2 border-brand-navy pt-4">
                {items.map((item) => {
                  const h = Number(item.chieu_cao_cm || 0);
                  const pct = h > 0 ? Math.max(20, Math.round((h / maxH) * 100)) : 12;
                  return (
                    <div
                      key={item.ma_san_pham}
                      className="flex h-full max-w-[180px] flex-1 flex-col items-center justify-end"
                    >
                      <span className="mb-1.5 rounded border border-neutral-300 bg-white px-2 py-0.5 font-mono text-xs font-black text-brand-navy">
                        {h > 0 ? `${h} cm` : 'N/A'}
                      </span>
                      <div
                        className="w-16 rounded-t border-t-4 border-brand-orange bg-brand-navy sm:w-24"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-2.5 flex justify-around gap-6 text-center text-xs font-bold text-neutral-800">
                {items.map((item) => (
                  <div key={item.ma_san_pham} className="max-w-[180px] flex-1 truncate">
                    {item.ten_san_pham}
                  </div>
                ))}
              </div>
            </section>

            {/* Spec Table */}
            <div className="overflow-x-auto rounded-md border border-neutral-200">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-white align-top">
                    <th className="w-40 bg-neutral-50 p-4 font-bold text-neutral-500">Sản phẩm</th>
                    {items.map((p) => {
                      const isPre = Boolean(p.la_pre_order || p.trang_thai_hang === 'PRE_ORDER');
                      const isOut = isPre
                        ? Number(p.so_slot_pre_order || 0) <= 0
                        : p.trang_thai_hang === 'HET_HANG' || Number(p.so_luong_kha_dung || 0) <= 0;
                      const displayPrice = getEffectivePrice(p);
                      return (
                        <th key={p.ma_san_pham} className="border-l border-neutral-200 p-4">
                          <div className="relative mb-2.5 aspect-[4/3] overflow-hidden rounded border border-neutral-200 bg-white">
                            <img
                              src={resolveAssetUrl(p.anh_chinh)}
                              alt={p.ten_san_pham}
                              onError={handleImgError}
                              className="h-full w-full object-contain p-1.5"
                            />
                            <button
                              type="button"
                              onClick={() => toggleCompare(p.ma_san_pham)}
                              className="absolute right-2 top-2 rounded border border-neutral-300 bg-white/95 p-1 text-neutral-600 hover:border-red-600 hover:text-red-600"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <Link
                            to={`/san-pham/${p.duong_dan_slug}`}
                            className="text-xs font-black text-brand-navy hover:text-brand-orange"
                          >
                            {p.ten_san_pham}
                          </Link>
                          <div className="mt-1 flex items-baseline gap-1.5">
                            <span className="font-mono text-base font-black text-red-600">
                              {formatVnd(displayPrice)}
                            </span>
                            {p.dang_flash_sale && (
                              <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                FLASH
                              </span>
                            )}
                          </div>
                          <div className="mt-2.5 flex gap-1.5">
                            <button
                              type="button"
                              disabled={isOut}
                              onClick={() => handleQuickBuy(p)}
                              className={`flex-1 rounded py-1.5 font-bold text-white ${
                                isOut
                                  ? 'cursor-not-allowed bg-neutral-300 text-neutral-500'
                                  : isPre
                                    ? 'bg-brand-orange hover:bg-brand-orangeHover'
                                    : 'bg-brand-navy hover:bg-brand-orange'
                              }`}
                            >
                              {isOut ? 'Hết hàng' : isPre ? 'Đặt cọc' : 'Mua ngay'}
                            </button>
                            <button
                              type="button"
                              disabled={isOut}
                              onClick={() => addToCart(p, 1)}
                              className="rounded border border-neutral-300 px-2.5 py-1.5 font-semibold hover:border-brand-navy disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              + Giỏ
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {specRows.map((r) => (
                    <tr key={r.label}>
                      <td className="bg-neutral-50 p-3.5 font-semibold text-neutral-600">{r.label}</td>
                      {items.map((p) => (
                        <td
                          key={p.ma_san_pham}
                          className={`border-l border-neutral-200 p-3.5 ${
                            r.mono
                              ? 'font-mono font-bold text-brand-navy'
                              : r.preLine
                                ? 'whitespace-pre-line align-top leading-relaxed text-neutral-800'
                                : 'text-neutral-800'
                          }`}
                        >
                          {r.fn(p)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
