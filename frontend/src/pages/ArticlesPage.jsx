/**
 * @file ArticlesPage.jsx
 * @description Trang danh sách Tin tức, Sự kiện & Hướng dẫn lắp ráp (`/tin-tuc`).
 * Cho phép người dùng lọc bài viết theo chuyên mục và điều hướng sang trang đọc chi tiết.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { formatDate, handleImgError, resolveAssetUrl } from '../utils/format';

// Danh sách chuyên mục bài viết dùng cho bộ lọc tab
const ARTICLE_CATS = [
  { code: '', label: 'Tất cả chuyên mục' },
  { code: 'HUONG_DAN_RAP', label: 'Hướng dẫn lắp ráp' },
  { code: 'SU_KIEN_WORKSHOP', label: 'Sự kiện & Workshop' },
  { code: 'TIN_MO_BAN', label: 'Tin mở bán & Phát hành' },
];

/**
 * Component trang danh sách bài viết, tải dữ liệu từ API `/articles` theo chuyên mục đang chọn.
 * @returns {JSX.Element} Bộ lọc chuyên mục và lưới thẻ bài viết.
 */
export default function ArticlesPage() {
  const [articles, setArticles] = useState([]);
  const [cat, setCat] = useState('');
  const [loading, setLoading] = useState(true);

  // Gọi lại API lấy danh sách bài viết mỗi khi người dùng đổi chuyên mục lọc
  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get('/articles', { params: cat ? { chuyen_muc: cat } : {} })
      .then((res) => {
        if (active) setArticles(res.data?.data || []);
      })
      .catch(() => {
        if (active) setArticles([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cat]);

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      {/* Tiêu đề trang và thanh nút lọc theo chuyên mục */}
      <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
        <div className="border-b border-neutral-200 pb-3">
          <div className="font-mono text-xs text-neutral-500">HOBBY JOURNAL // bai_viet_tin_tuc</div>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-brand-navy">
            Tin tức, Sự kiện &amp; Hướng dẫn lắp ráp
          </h1>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {ARTICLE_CATS.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => setCat(c.code)}
              className={`rounded border px-3 py-1.5 font-bold transition ${
                cat === c.code
                  ? 'border-brand-navy bg-brand-navy text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:border-brand-navy'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </section>

      {/* Hiển thị skeleton đang tải, trạng thái rỗng hoặc lưới thẻ bài viết */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-lg bg-white border border-neutral-200" />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
          Chưa có bài viết nào thuộc chuyên mục này.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((a) => (
            <Link
              key={a.ma_bai_viet}
              to={`/tin-tuc/${a.duong_dan_slug}`}
              className="group flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white transition hover:border-brand-navy"
            >
              <div className="aspect-[16/9] overflow-hidden border-b border-neutral-100 bg-neutral-50">
                <img
                  src={resolveAssetUrl(a.anh_bia_url)}
                  alt={a.tieu_de}
                  onError={handleImgError}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="font-bold text-brand-orange">{a.chuyen_muc}</span>
                    <span className="text-neutral-400">{formatDate(a.ngay_xuat_ban)}</span>
                  </div>
                  <h2 className="mt-2 text-base font-black leading-snug text-brand-navy group-hover:text-brand-orange">
                    {a.tieu_de}
                  </h2>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-2.5 text-xs text-neutral-500">
                  <span>Tác giả: {a.ten_tac_gia}</span>
                  <span className="font-bold text-brand-navy">Đọc bài →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
