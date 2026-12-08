import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatVnd, formatDateTime, ORDER_STATUS_LABELS } from '../utils/format';

export default function StaffPortalPage() {
  const { isStaff, user } = useAuth();
  const { showToast } = useCart();

  const [tab, setTab] = useState('orders'); // orders | inventory | returns | articles
  const [invSub, setInvSub] = useState('import'); // import | audit | logs

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [returns, setReturns] = useState([]);
  const [articles, setArticles] = useState([]);

  const [impForm, setImpForm] = useState({ ma_thuong_hieu_ncc: '', ma_san_pham: '', so_luong_nhap: 5, don_gia_nhap: 600000, ghi_chu_nhap: '' });
  const [audForm, setAudForm] = useState({ ma_san_pham: '', so_luong_thuc_dem: 0, ly_do_dieu_chinh: '' });
  const [artForm, setArtForm] = useState({ tieu_de: '', duong_dan_slug: '', chuyen_muc: 'HUONG_DAN_RAP', noi_dung_bai_viet: '', anh_bia_url: '' });

  const loadData = async () => {
    const [oRes, pRes, bRes, lRes, rRes, aRes] = await Promise.all([
      api.get('/staff/orders').catch(() => ({ data: { data: [] } })),
      api.get('/products', { params: { limit: 48 } }).catch(() => ({ data: { data: { items: [] } } })),
      api.get('/catalog/brands').catch(() => ({ data: { data: [] } })),
      api.get('/staff/inventory/audit-logs').catch(() => ({ data: { data: [] } })),
      api.get('/staff/returns').catch(() => ({ data: { data: [] } })),
      api.get('/staff/articles').catch(() => ({ data: { data: [] } })),
    ]);
    const prodItems = pRes.data?.data?.items || [];
    const brandItems = bRes.data?.data || [];
    setOrders(oRes.data?.data || []);
    setProducts(prodItems);
    setBrands(brandItems);
    setAuditLogs(lRes.data?.data || []);
    setReturns(rRes.data?.data || []);
    setArticles(aRes.data?.data || []);

    if (prodItems.length && !impForm.ma_san_pham) {
      setImpForm((f) => ({
        ...f,
        ma_san_pham: prodItems[0].ma_san_pham,
        ma_thuong_hieu_ncc: brandItems[0]?.ma_thuong_hieu || '',
      }));
      setAudForm((f) => ({
        ...f,
        ma_san_pham: prodItems[0].ma_san_pham,
        so_luong_thuc_dem: prodItems[0].so_luong_ton_kho,
      }));
    }
  };

  useEffect(() => {
    if (isStaff) loadData();
  }, [isStaff]);

  if (!isStaff) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center">
          <h1 className="text-lg font-black text-brand-navy">Cổng Nhân viên Vận hành (/staff)</h1>
          <p className="mt-2 text-xs text-neutral-600">
            Vui lòng đăng nhập bằng tài khoản vai trò <code>NHAN_VIEN</code> hoặc <code>QUAN_TRI_VIEN</code>.
          </p>
          <Link to="/dang-nhap?redirect=/staff" className="mt-4 inline-block rounded bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange">
            Đăng nhập ngay
          </Link>
        </div>
      </main>
    );
  }

  const handleOrderStep = async (orderId, step) => {
    try {
      await api.patch(`/staff/orders/${orderId}/step`, { step });
      showToast(`Đã cập nhật bước ${step} thành công!`);
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể chuyển bước đơn hàng');
    }
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/staff/inventory/import', {
        ma_thuong_hieu_ncc: impForm.ma_thuong_hieu_ncc,
        ghi_chu_nhap: impForm.ghi_chu_nhap,
        items: [{ ma_san_pham: impForm.ma_san_pham, so_luong_nhap: Number(impForm.so_luong_nhap), don_gia_nhap: Number(impForm.don_gia_nhap) }],
      });
      showToast('Đã lập phiếu NHAP_KHO & ghi Audit Log bất biến!');
      setInvSub('logs');
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Lập phiếu nhập kho thất bại');
    }
  };

  const handleAuditSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/staff/inventory/audit', {
        ly_do_dieu_chinh: audForm.ly_do_dieu_chinh,
        items: [{ ma_san_pham: audForm.ma_san_pham, so_luong_thuc_dem: Number(audForm.so_luong_thuc_dem) }],
      });
      showToast('Đã lập phiếu KIEM_KE_DIEU_CHINH bất biến!');
      setInvSub('logs');
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Kiểm kê thất bại');
    }
  };

  const handleInspectReturn = async (id, ket_qua_kiem_dinh) => {
    try {
      await api.patch(`/staff/returns/${id}/inspect`, { ket_qua_kiem_dinh });
      showToast(`Đã ghi nhận kết quả kiểm định: ${ket_qua_kiem_dinh}`);
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu kiểm định');
    }
  };

  const handleCreateArticle = async (e) => {
    e.preventDefault();
    try {
      const slug =
        artForm.duong_dan_slug.trim() ||
        artForm.tieu_de
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');
      await api.post('/staff/articles', { ...artForm, duong_dan_slug: slug });
      setArtForm({ tieu_de: '', duong_dan_slug: '', chuyen_muc: 'HUONG_DAN_RAP', noi_dung_bai_viet: '', anh_bia_url: '' });
      showToast('Đã xuất bản bài viết mới!');
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tạo bài viết');
    }
  };

  const handleDeleteArticle = async (id) => {
    await api.delete(`/staff/articles/${id}`);
    showToast('Đã xóa mềm bài viết');
    await loadData();
  };

  const stepMap = {
    CHO_XAC_NHAN: { step: 'CONFIRM', label: 'B1: Xác nhận đủ hàng (CONFIRM)' },
    DA_XAC_NHAN: { step: 'PACK', label: 'B2: Đóng gói & In nhãn (PACK)' },
    DANG_DONG_GOI: { step: 'SHIP', label: 'B3: Xuất kho & Tạo GHN/GHTK (SHIP)' },
    DANG_GIAO: { step: 'COMPLETE', label: 'B4: Xác nhận hoàn thành (COMPLETE)' },
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Runner Navy Command Sidebar */}
        <aside className="rounded-lg border border-neutral-800 bg-brand-navy p-4 text-white lg:col-span-3">
          <div className="border-b border-neutral-800 pb-3">
            <div className="font-mono text-xs font-bold text-brand-orange">CỔNG VẬN HÀNH STAFF</div>
            <div className="mt-1 text-sm font-black">{user?.ho_ten}</div>
            <div className="font-mono text-[11px] text-neutral-400">{user?.vai_tro}</div>
          </div>
          <nav className="mt-3 flex flex-row gap-1 overflow-x-auto no-scrollbar lg:flex-col">
            {[
              ['orders', `Đơn hàng 4 bước (${orders.length})`],
              ['inventory', 'Kho 2 lớp & Audit Log'],
              ['returns', `Kiểm định Đổi trả (${returns.length})`],
              ['articles', `Biên tập Bài viết (${articles.length})`],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-left text-xs font-bold transition ${
                  tab === k ? 'bg-brand-orange text-white' : 'text-neutral-300 hover:bg-white/10'
                }`}
              >
                {lbl}
              </button>
            ))}
          </nav>
        </aside>

        <section className="min-w-0 lg:col-span-9">
          {tab === 'orders' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Xử lý Đơn hàng 4 bước (Quy trình 2.5.7)
              </h1>
              <div className="space-y-3">
                {orders.map((o) => {
                  const act = stepMap[o.trang_thai_don_hang];
                  return (
                    <article key={o.ma_don_hang} className="space-y-2 rounded-md border border-neutral-200 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-brand-navy">{o.ma_hien_thi}</span>
                          <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono font-bold">{o.loai_don_hang}</span>
                          <strong className="text-neutral-700">{o.ten_khach_hang}</strong>
                          <span className="text-neutral-500">({o.don_vi_van_chuyen} • {o.phuong_thuc_thanh_toan})</span>
                        </div>
                        <span className="rounded bg-brand-navy px-2 py-0.5 font-mono font-bold text-white">
                          {ORDER_STATUS_LABELS[o.trang_thai_don_hang] || o.trang_thai_don_hang}
                        </span>
                      </div>
                      <div className="text-neutral-600">
                        Giao đến: {o.dia_chi_giao_snapshot}, {o.phuong_xa_snapshot}, {o.tinh_thanh_pho_snapshot}
                        {o.ma_van_don_buu_cuc && <span className="ml-2 font-mono font-bold text-brand-orange">• {o.ma_van_don_buu_cuc}</span>}
                      </div>
                      <div className="rounded bg-neutral-50 p-2.5 space-y-1">
                        {(o.chi_tiet || []).map((it) => (
                          <div key={it.ma_chi_tiet_don} className="flex justify-between">
                            <span><strong>{it.so_luong}×</strong> {it.ten_san_pham}</span>
                            <span className="font-mono text-neutral-500">Vật lý: {it.so_luong_ton_kho} | Khả dụng: {it.so_luong_kha_dung}</span>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-sm font-black text-red-600">{formatVnd(o.tong_thanh_toan)}</span>
                        {act && (
                          <button
                            type="button"
                            onClick={() => handleOrderStep(o.ma_don_hang, act.step)}
                            className="rounded bg-brand-navy px-3.5 py-1.5 font-bold text-white hover:bg-brand-orange"
                          >
                            {act.label}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
                <h1 className="text-base font-black text-brand-navy">Kho 2 lớp &amp; Nhật ký Audit Log Bất Biến (2.5.8)</h1>
                <div className="inline-flex overflow-hidden rounded border border-neutral-300 text-xs">
                  {[['import', '1. Nhập kho'], ['audit', '2. Kiểm kê'], ['logs', `3. Audit Log (${auditLogs.length})`]].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setInvSub(k)}
                      className={`px-3 py-1.5 font-bold ${invSub === k ? 'bg-brand-navy text-white' : 'bg-white text-neutral-700'}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {invSub === 'import' && (
                <form onSubmit={handleImportSubmit} className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold">Thương hiệu NCC</label>
                      <select
                        value={impForm.ma_thuong_hieu_ncc}
                        onChange={(e) => setImpForm({ ...impForm, ma_thuong_hieu_ncc: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2"
                      >
                        {brands.map((b) => (
                          <option key={b.ma_thuong_hieu} value={b.ma_thuong_hieu}>{b.ten_thuong_hieu}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Sản phẩm nhập</label>
                      <select
                        value={impForm.ma_san_pham}
                        onChange={(e) => setImpForm({ ...impForm, ma_san_pham: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2"
                      >
                        {products.map((p) => (
                          <option key={p.ma_san_pham} value={p.ma_san_pham}>{p.ten_san_pham} (Vật lý: {p.so_luong_ton_kho})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Số lượng nhập</label>
                      <input type="number" min="1" value={impForm.so_luong_nhap} onChange={(e) => setImpForm({ ...impForm, so_luong_nhap: e.target.value })} className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono" />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Đơn giá nhập (VNĐ)</label>
                      <input type="number" min="0" value={impForm.don_gia_nhap} onChange={(e) => setImpForm({ ...impForm, don_gia_nhap: e.target.value })} className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono" />
                    </div>
                  </div>
                  <input placeholder="Ghi chú nhập kho..." value={impForm.ghi_chu_nhap} onChange={(e) => setImpForm({ ...impForm, ghi_chu_nhap: e.target.value })} className="w-full rounded border border-neutral-300 bg-white px-3 py-2" />
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-red-700">⚠ Trigger PostgreSQL khóa sửa/xóa vĩnh viễn sau khi lưu</span>
                    <button type="submit" className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange">Lưu phiếu NHAP_KHO</button>
                  </div>
                </form>
              )}

              {invSub === 'audit' && (
                <form onSubmit={handleAuditSubmit} className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold">Sản phẩm kiểm kê</label>
                      <select value={audForm.ma_san_pham} onChange={(e) => setAudForm({ ...audForm, ma_san_pham: e.target.value })} className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2">
                        {products.map((p) => (
                          <option key={p.ma_san_pham} value={p.ma_san_pham}>{p.ten_san_pham} (HT: {p.so_luong_ton_kho})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Số lượng thực đếm</label>
                      <input type="number" min="0" value={audForm.so_luong_thuc_dem} onChange={(e) => setAudForm({ ...audForm, so_luong_thuc_dem: e.target.value })} className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono" />
                    </div>
                  </div>
                  <input required placeholder="Bắt buộc nhập lý do điều chỉnh tồn kho *" value={audForm.ly_do_dieu_chinh} onChange={(e) => setAudForm({ ...audForm, ly_do_dieu_chinh: e.target.value })} className="w-full rounded border border-neutral-300 bg-white px-3 py-2" />
                  <button type="submit" className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover">Ghi phiếu KIEM_KE_DIEU_CHINH</button>
                </form>
              )}

              {invSub === 'logs' && (
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-100">
                      <tr><th className="p-2.5">Loại phiếu</th><th className="p-2.5">NCC / NV</th><th className="p-2.5">Ghi chú / Lý do</th><th className="p-2.5 text-right">Tổng tiền</th><th className="p-2.5 text-right">Ngày</th></tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {auditLogs.map((l) => (
                        <tr key={l.ma_phieu_nhap}>
                          <td className="p-2.5 font-mono font-bold text-brand-navy">{l.loai_phieu}</td>
                          <td className="p-2.5">{l.ten_thuong_hieu || 'Nội bộ'} • {l.ten_nhan_vien}</td>
                          <td className="p-2.5 text-neutral-600">{l.ghi_chu_nhap || l.ly_do_dieu_chinh || '—'}</td>
                          <td className="p-2.5 text-right font-mono font-bold">{formatVnd(l.tong_tien_nhap)}</td>
                          <td className="p-2.5 text-right font-mono text-neutral-500">{formatDateTime(l.ngay_nhap_kho)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'returns' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Kiểm định Đổi trả &amp; Nhập Kho Lỗi (Quy trình 2.5.6)
              </h1>
              {returns.map((r) => (
                <article key={r.ma_yeu_cau} className="space-y-2.5 rounded border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="font-mono text-brand-navy">Đơn {r.ma_hien_thi}</strong> • {r.ten_khach_hang} ({r.ly_do_doi_tra} / {r.nguyen_vong})
                    </div>
                    <span className="rounded bg-brand-navy px-2 py-0.5 font-mono font-bold text-white">{r.ket_qua_kiem_dinh}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 rounded bg-neutral-50 p-2.5 sm:grid-cols-2">
                    <div>Video Unboxing: <a href={r.link_video_unboxing} target="_blank" rel="noreferrer" className="font-mono text-brand-orange underline">Mở video</a></div>
                    <div>Ảnh part lỗi: <a href={r.link_anh_part_loi} target="_blank" rel="noreferrer" className="font-mono text-brand-orange underline">Xem ảnh</a></div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => handleInspectReturn(r.ma_yeu_cau, 'NGUYEN_VEN')} className="rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700">
                      Đạt (NGUYEN_VEN) → Nhập kho lỗi &amp; Chuyển Admin
                    </button>
                    <button type="button" onClick={() => handleInspectReturn(r.ma_yeu_cau, 'KHONG_NGUYEN_VEN')} className="rounded border border-red-300 bg-red-50 px-3 py-1.5 font-bold text-red-700 hover:bg-red-100">
                      Từ chối (KHONG_NGUYEN_VEN)
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {tab === 'articles' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Biên tập Tin tức, Sự kiện &amp; Hướng dẫn lắp ráp
              </h1>
              <form onSubmit={handleCreateArticle} className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input required placeholder="Tiêu đề bài viết *" value={artForm.tieu_de} onChange={(e) => setArtForm({ ...artForm, tieu_de: e.target.value })} className="rounded border border-neutral-300 bg-white px-3 py-2" />
                  <select value={artForm.chuyen_muc} onChange={(e) => setArtForm({ ...artForm, chuyen_muc: e.target.value })} className="rounded border border-neutral-300 bg-white px-3 py-2 font-mono">
                    <option value="HUONG_DAN_RAP">HUONG_DAN_RAP</option>
                    <option value="SU_KIEN_WORKSHOP">SU_KIEN_WORKSHOP</option>
                    <option value="TIN_TUC_MO_HINH">TIN_TUC_MO_HINH</option>
                  </select>
                </div>
                <textarea required rows={3} placeholder="Nội dung bài viết *" value={artForm.noi_dung_bai_viet} onChange={(e) => setArtForm({ ...artForm, noi_dung_bai_viet: e.target.value })} className="w-full rounded border border-neutral-300 bg-white p-2.5" />
                <button type="submit" className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange">+ Xuất bản bài viết</button>
              </form>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                {articles.map((a) => (
                  <div key={a.ma_bai_viet} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div>
                      <span className="rounded bg-brand-orangeSoft px-1.5 py-0.5 font-mono font-bold text-brand-orange">{a.chuyen_muc}</span>
                      <strong className="ml-2 text-brand-navy">{a.tieu_de}</strong>
                    </div>
                    <button type="button" onClick={() => handleDeleteArticle(a.ma_bai_viet)} className="font-bold text-red-600 hover:underline">Xóa mềm</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
