/**
 * @file ArticleDetailPage.jsx
 * @description Trang xem chi tiết một bài viết tin tức, sự kiện hoặc hướng dẫn lắp ráp theo slug (`/tin-tuc/:slug`).
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api';
import { formatDate, handleImgError, resolveAssetUrl } from '../utils/format';

/**
 * Component trang chi tiết bài viết, tự động gọi API `/articles/:slug` mỗi khi tham số `slug` thay đổi.
 * @returns {JSX.Element} Nội dung chi tiết bài viết, skeleton đang tải hoặc thông báo không tìm thấy.
 */
export default function ArticleDetailPage() {
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);

  // Tải nội dung bài viết theo slug; dùng cờ `active` để tránh cập nhật state sau khi unmount
  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get(`/articles/${slug}`)
      .then((res) => {
        if (active) setArticle(res.data?.data || null);
      })
      .catch(() => {
        if (active) setArticle(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  // Hiển thị khung skeleton trong lúc đang tải bài viết
  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="h-80 animate-pulse rounded-lg bg-white border border-neutral-200" />
      </main>
    );
  }

  // Trường hợp slug không tồn tại hoặc lỗi tải dữ liệu
  if (!article) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center">
          <p className="text-sm font-bold text-brand-navy">Không tìm thấy bài viết.</p>
          <Link to="/tin-tuc" className="mt-4 inline-block rounded bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange">
            ← Quay lại danh sách
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
      <div className="text-xs text-neutral-500">
        <Link to="/tin-tuc" className="font-semibold text-brand-navy hover:text-brand-orange">
          ← Quay lại Tin tức &amp; Hướng dẫn
        </Link>
      </div>

      <article className="space-y-6 rounded-lg border border-neutral-200 bg-white p-6 sm:p-8">
        <header className="border-b border-neutral-200 pb-5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded bg-brand-orange px-2 py-0.5 font-bold text-white">
              {article.chuyen_muc}
            </span>
            <span className="text-neutral-400">{formatDate(article.ngay_xuat_ban)}</span>
          </div>
          <h1 className="mt-3 text-2xl font-black leading-snug text-brand-navy">
            {article.tieu_de}
          </h1>
          <div className="mt-2 text-xs text-neutral-500">
            Tác giả: <strong className="text-brand-navy">{article.ten_tac_gia}</strong>
          </div>
        </header>

        {article.anh_bia_url && (
          <div className="overflow-hidden rounded-md border border-neutral-200 bg-neutral-50">
            <img
              src={resolveAssetUrl(article.anh_bia_url)}
              alt={article.tieu_de}
              onError={handleImgError}
              className="max-h-[420px] w-full object-contain"
            />
          </div>
        )}

        <div className="whitespace-pre-line text-sm leading-relaxed text-neutral-800">
          {article.noi_dung_bai_viet}
        </div>
      </article>
    </main>
  );
}
