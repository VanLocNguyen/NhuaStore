import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatVnd, formatDate, resolveAssetUrl } from '../utils/format';

export default function AdminPortalPage() {
  const { isAdmin, user } = useAuth();
  const { showToast } = useCart();

  const [tab, setTab] = useState('dashboard'); // dashboard | products | coupons | returns | users
  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [returns, setReturns] = useState([]);
  const [users, setUsers] = useState([]);
  const [reviews, setReviews] = useState([]);

  const [couponForm, setCouponForm] = useState({
    ma_code: '',
    loai_giam_gia: 'PHAN_TRAM',
    gia_tri_giam: 10,
    don_hang_toi_thieu: 300000,
    hang_ap_dung: 'TAT_CA',
    so_luong_con_lai: 100,
    ngay_het_han: '2027-12-31',
  });

  const loadAll = async () => {
    const [dRes, pRes, cRes, rRes, uRes, rvRes] = await Promise.all([
      api.get('/admin/dashboard').catch(() => ({ data: { data: null } })),
      api.get('/products', { params: { limit: 48 } }).catch(() => ({ data: { data: { items: [] } } })),
      api.get('/catalog/coupons').catch(() => ({ data: { data: [] } })),
      api.get('/staff/returns').catch(() => ({ data: { data: [] } })),
      api.get('/admin/users').catch(() => ({ data: { data: [] } })),
      api.get('/admin/reviews').catch(() => ({ data: { data: [] } })),
    ]);
    setDashboard(dRes.data?.data || null);
    setProducts(pRes.data?.data?.items || []);
    setCoupons(cRes.data?.data || []);
    setReturns(rRes.data?.data || []);
    setUsers(uRes.data?.data || []);
    setReviews(rvRes.data?.data || []);
  };

  useEffect(() => {
    if (isAdmin) loadAll();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center">
          <h1 className="text-lg font-black text-brand-navy">Cổng Quản trị viên (/admin)</h1>
          <p className="mt-2 text-xs text-neutral-600">
            Khu vực này chỉ dành cho tài khoản <code>QUAN_TRI_VIEN</code> (mẫu seed: <code>admin@nhuastore.vn</code>).
          </p>
          <Link to="/dang-nhap?redirect=/admin" className="mt-4 inline-block rounded bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange">
            Đăng nhập Admin
          </Link>
        </div>
      </main>
    );
  }

  const handleExport = async (format) => {
    try {
      const res = await api.get(`/admin/reports/export?format=${format}`, { responseType: 'blob' });
      const blobUrl = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = format === 'pdf' ? 'nhua-store-report.pdf' : 'nhua-store-report.xlsx';
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      showToast('Không thể xuất báo cáo');
    }
  };

  const handlePreOrderProgress = async (id, tien_do_pre_order) => {
    try {
      const res = await api.patch(`/admin/products/${id}/preorder-progress`, { tien_do_pre_order });
      const count = res.data?.data?.notifiedCount || 0;
      showToast(
        tien_do_pre_order === 'HANG_VE_KHO'
          ? `Đã chuyển HANG_VE_KHO & gửi email nhắc tất toán cho ${count} đơn Pre-order!`
          : `Đã cập nhật tiến độ Pre-order → ${tien_do_pre_order}`
      );
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Cập nhật thất bại');
    }
  };

  const handleApproveReturn = async (id, decision) => {
    try {
      await api.patch(`/admin/returns/${id}/approve`, { decision });
      showToast(`Đã phê duyệt đổi trả: ${decision}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể phê duyệt');
    }
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/coupons', couponForm);
      setCouponForm({ ...couponForm, ma_code: '' });
      showToast('Đã tạo mã giảm giá mới');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tạo mã');
    }
  };

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.trang_thai_tai_khoan === 'TAM_KHOA' ? 'HOAT_DONG' : 'TAM_KHOA';
    await api.patch(`/admin/users/${u.ma_nguoi_dung}/status`, { trang_thai_tai_khoan: nextStatus });
    showToast(`Đã chuyển ${u.ho_ten} → ${nextStatus}`);
    await loadAll();
  };

  const handleDeleteReview = async (id) => {
    await api.delete(`/admin/reviews/${id}`);
    showToast('Đã xóa đánh giá vi phạm');
    await loadAll();
  };

  const kpi = dashboard?.tong_quan || {};
  const lowStock = dashboard?.canh_bao_ton_thap || [];

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Runner Navy Sidebar */}
        <aside className="rounded-lg border border-neutral-800 bg-brand-navy p-4 text-white lg:col-span-3">
          <div className="border-b border-neutral-800 pb-3">
            <div className="font-mono text-xs font-bold text-brand-orange">CỔNG QUẢN TRỊ ADMIN</div>
            <div className="mt-1 text-sm font-black">{user?.ho_ten}</div>
            <div className="font-mono text-[11px] text-neutral-400">{user?.email}</div>
          </div>
          <nav className="mt-3 flex flex-row gap-1 overflow-x-auto no-scrollbar lg:flex-col">
            {[
              ['dashboard', 'Dashboard & Báo cáo'],
              ['products', `Sản phẩm & Pre-order (${products.length})`],
              ['coupons', `Mã giảm giá (${coupons.length})`],
              ['returns', `Duyệt Đổi trả & MoMo (${returns.length})`],
              ['users', `Tài khoản RBAC & Đánh giá`],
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
          {tab === 'dashboard' && (
            <div className="space-y-5">
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
                  <h1 className="text-base font-black text-brand-navy">Tổng quan Quản trị Nhựa Store</h1>
                  <div className="flex gap-2 text-xs">
                    <button type="button" onClick={() => handleExport('excel')} className="rounded border border-brand-navy px-3 py-1.5 font-bold text-brand-navy hover:bg-neutral-100">
                      Xuất Excel (.xlsx)
                    </button>
                    <button type="button" onClick={() => handleExport('pdf')} className="rounded bg-brand-orange px-3 py-1.5 font-bold text-white hover:bg-brand-orangeHover">
                      Xuất PDF (.pdf)
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Doanh thu hoàn thành</div>
                    <div className="mt-1 font-mono text-lg font-black text-red-600">{formatVnd(kpi.doanh_thu_hoan_thanh)}</div>
                  </div>
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Tổng đơn hàng</div>
                    <div className="mt-1 font-mono text-lg font-black text-brand-navy">{kpi.tong_don_hang || 0}</div>
                  </div>
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Đơn Pre-order</div>
                    <div className="mt-1 font-mono text-lg font-black text-brand-orange">{kpi.tong_don_preorder || 0}</div>
                  </div>
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Đổi trả chờ duyệt</div>
                    <div className="mt-1 font-mono text-lg font-black text-brand-navy">{dashboard?.doi_tra_cho_duyet || 0}</div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
                <h2 className="text-sm font-black uppercase text-brand-navy">
                  Cảnh báo tồn khả dụng thấp (&le; 5 hộp)
                </h2>
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-50">
                      <tr><th className="p-2.5">Sản phẩm</th><th className="p-2.5 text-right">Tồn vật lý</th><th className="p-2.5 text-right">Khả dụng</th><th className="p-2.5 text-right">Kho lỗi</th></tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {lowStock.map((p) => (
                        <tr key={p.ma_san_pham}>
                          <td className="p-2.5 font-bold text-brand-navy">{p.ten_san_pham}</td>
                          <td className="p-2.5 text-right font-mono">{p.so_luong_ton_kho}</td>
                          <td className="p-2.5 text-right font-mono font-black text-red-600">{p.so_luong_kha_dung}</td>
                          <td className="p-2.5 text-right font-mono">{p.so_luong_kho_loi}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'products' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Quản lý Sản phẩm &amp; Tiến độ Lô Pre-order
              </h1>
              <div className="overflow-x-auto rounded border border-neutral-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-100">
                    <tr><th className="p-2.5">Sản phẩm</th><th className="p-2.5">Giá bán</th><th className="p-2.5">Kho / Tiến độ Pre-order</th></tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {products.map((p) => (
                      <tr key={p.ma_san_pham}>
                        <td className="p-2.5">
                          <div className="flex items-center gap-2.5">
                            <img src={resolveAssetUrl(p.anh_chinh)} alt={p.ten_san_pham} className="h-10 w-10 rounded border border-neutral-200 bg-white object-contain p-0.5" />
                            <div>
                              <div className="font-bold text-brand-navy">{p.ten_san_pham}</div>
                              <div className="font-mono text-[11px] text-neutral-500">{p.ten_thuong_hieu}{p.cap_do_grade ? ` • ${p.cap_do_grade}` : ''}</div>
                            </div>
                          </div>
                        </td>
                        <td className="p-2.5 font-mono font-bold text-red-600">{formatVnd(p.gia_khuyen_mai)}</td>
                        <td className="p-2.5">
                          {p.la_pre_order ? (
                            <select
                              value={p.tien_do_pre_order || 'DAT_NSX'}
                              onChange={(e) => handlePreOrderProgress(p.ma_san_pham, e.target.value)}
                              className="rounded border border-brand-orange bg-brand-orangeSoft px-2 py-1 font-mono text-xs font-bold text-brand-navy"
                            >
                              <option value="DAT_NSX">DAT_NSX</option>
                              <option value="VAN_CHUYEN">VAN_CHUYEN</option>
                              <option value="HANG_VE_KHO">HANG_VE_KHO (Mở tất toán 7 ngày)</option>
                            </select>
                          ) : (
                            <span className="font-mono">Vật lý: {p.so_luong_ton_kho} • Khả dụng: {p.so_luong_kha_dung}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'coupons' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Quản lý Mã giảm giá (ma_giam_gia)
              </h1>
              <form onSubmit={handleCreateCoupon} className="grid grid-cols-2 gap-2.5 rounded border border-neutral-200 bg-neutral-50 p-3.5 sm:grid-cols-6">
                <input required placeholder="Mã code" value={couponForm.ma_code} onChange={(e) => setCouponForm({ ...couponForm, ma_code: e.target.value.toUpperCase() })} className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono" />
                <select value={couponForm.loai_giam_gia} onChange={(e) => setCouponForm({ ...couponForm, loai_giam_gia: e.target.value })} className="rounded border border-neutral-300 bg-white px-2 py-1.5 font-mono">
                  <option value="PHAN_TRAM">PHAN_TRAM</option>
                  <option value="SO_TIEN_CO_DINH">SO_TIEN_CO_DINH</option>
                  <option value="FREESHIP">FREESHIP</option>
                </select>
                <input type="number" required value={couponForm.gia_tri_giam} onChange={(e) => setCouponForm({ ...couponForm, gia_tri_giam: e.target.value })} className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono" />
                <input type="number" value={couponForm.don_hang_toi_thieu} onChange={(e) => setCouponForm({ ...couponForm, don_hang_toi_thieu: e.target.value })} className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono" />
                <select value={couponForm.hang_ap_dung} onChange={(e) => setCouponForm({ ...couponForm, hang_ap_dung: e.target.value })} className="rounded border border-neutral-300 bg-white px-2 py-1.5 font-mono">
                  {['TAT_CA', 'NEWBIE', 'ME_NHUA', 'NGHIEN_NHUA', 'TRUM_NHUA'].map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
                <button type="submit" className="rounded bg-brand-navy font-bold text-white hover:bg-brand-orange">+ Tạo mã</button>
              </form>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                {coupons.map((c) => (
                  <div key={c.ma_voucher} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div>
                      <span className="font-mono font-black text-brand-orange">{c.ma_code}</span>
                      <span className="ml-2 font-mono text-neutral-600">{c.loai_giam_gia}: {c.gia_tri_giam} • Hạng: {c.hang_ap_dung}</span>
                    </div>
                    <span className="font-mono text-neutral-500">Còn {c.so_luong_con_lai} • HSD {formatDate(c.ngay_het_han)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'returns' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Phê duyệt Đổi trả &amp; Hoàn tiền MoMo
              </h1>
              {returns.map((r) => (
                <article key={r.ma_yeu_cau} className="space-y-2.5 rounded border border-neutral-200 p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-mono font-black text-brand-navy">Đơn {r.ma_hien_thi} • {r.ten_khach_hang}</span>
                    <span className="rounded bg-brand-orange px-2 py-0.5 font-mono font-bold text-white">{r.trang_thai_yeu_cau}</span>
                  </div>
                  <div className="text-neutral-600">Kiểm định: <strong className="font-mono">{r.ket_qua_kiem_dinh}</strong> • Nguyện vọng: <strong>{r.nguyen_vong}</strong></div>
                  {r.trang_thai_yeu_cau === 'DANG_CHO_DUYET' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => handleApproveReturn(r.ma_yeu_cau, 'DA_DUYET_DOI_HANG')} className="rounded bg-brand-navy px-3 py-1.5 font-bold text-white hover:bg-brand-orange">Duyệt đổi kit</button>
                      <button type="button" onClick={() => handleApproveReturn(r.ma_yeu_cau, 'DA_HOAN_TIEN')} className="rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700">Hoàn tiền MoMo</button>
                      <button type="button" onClick={() => handleApproveReturn(r.ma_yeu_cau, 'TU_CHOI')} className="rounded border border-red-300 bg-red-50 px-3 py-1.5 font-bold text-red-700">Từ chối</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-5">
              <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
                <h1 className="border-b border-neutral-200 pb-2 text-base font-black text-brand-navy">Quản lý Tài khoản RBAC ({users.length})</h1>
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-b border-neutral-200 bg-neutral-100">
                      <tr><th className="p-2.5">Họ tên / Email</th><th className="p-2.5">Vai trò</th><th className="p-2.5">Hạng / Chi tiêu</th><th className="p-2.5">Trạng thái</th><th className="p-2.5 text-right">Thao tác</th></tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {users.map((u) => (
                        <tr key={u.ma_nguoi_dung}>
                          <td className="p-2.5"><div className="font-bold text-brand-navy">{u.ho_ten}</div><div className="font-mono text-neutral-500">{u.email}</div></td>
                          <td className="p-2.5 font-mono font-bold">{u.vai_tro}</td>
                          <td className="p-2.5 font-mono">{u.hang_thanh_vien} • {formatVnd(u.tong_chi_tieu)}</td>
                          <td className="p-2.5 font-mono font-bold">{u.trang_thai_tai_khoan}</td>
                          <td className="p-2.5 text-right">
                            {u.vai_tro !== 'QUAN_TRI_VIEN' && (
                              <button type="button" onClick={() => handleToggleUserStatus(u)} className="rounded border border-neutral-300 px-2.5 py-1 font-semibold hover:border-brand-navy">
                                {u.trang_thai_tai_khoan === 'TAM_KHOA' ? 'Mở khóa' : 'Tạm khóa'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
                <h2 className="border-b border-neutral-200 pb-2 text-sm font-black uppercase text-brand-navy">Kiểm duyệt Đánh giá ({reviews.length})</h2>
                <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                  {reviews.map((r) => (
                    <div key={r.ma_danh_gia} className="flex flex-wrap items-start justify-between gap-2 p-3">
                      <div>
                        <strong className="text-brand-navy">{r.ho_ten}</strong> — {r.ten_san_pham} ({r.so_sao}★)
                        <p className="mt-1 text-neutral-600">{r.noi_dung_nhan_xet}</p>
                      </div>
                      <button type="button" onClick={() => handleDeleteReview(r.ma_danh_gia)} className="font-bold text-red-600 hover:underline">Xóa</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
