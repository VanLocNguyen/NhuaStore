import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Headphones, Send, Upload } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  escapeHtml,
  formatVnd,
  formatDateTime,
  resolveAssetUrl,
  splitMediaUrls,
  ORDER_STATUS_LABELS,
} from '../utils/format';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.PROD ? window.location.origin : 'http://localhost:5000');

export default function StaffPortalPage() {
  const { isStaff, user } = useAuth();
  const { showToast } = useCart();

  const [tab, setTab] = useState('orders'); // orders | inventory | returns | articles | cskh
  const [invSub, setInvSub] = useState('import'); // import | audit | low_stock | logs
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');

  const [orders, setOrders] = useState([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [orderSearch, setOrderSearch] = useState('');

  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [lowStock, setLowStock] = useState({ threshold: 5, items: [] });
  const [auditLogs, setAuditLogs] = useState([]);
  const [returns, setReturns] = useState([]);
  const [returnNotes, setReturnNotes] = useState({});
  const [articles, setArticles] = useState([]);
  const [editingArticleId, setEditingArticleId] = useState('');

  const [impForm, setImpForm] = useState({
    ma_thuong_hieu_ncc: '',
    ma_san_pham: '',
    so_luong_nhap: 5,
    don_gia_nhap: 600000,
    ghi_chu_nhap: '',
  });
  const [audForm, setAudForm] = useState({
    ma_san_pham: '',
    so_luong_thuc_dem: 0,
    ly_do_dieu_chinh: '',
  });
  const [artForm, setArtForm] = useState({
    tieu_de: '',
    duong_dan_slug: '',
    chuyen_muc: 'HUONG_DAN_RAP',
    noi_dung_bai_viet: '',
    anh_bia_url: '',
    da_xuat_ban: true,
  });

  // Live CSKH Socket.IO state
  const socketRef = useRef(null);
  const [cskhConnected, setCskhConnected] = useState(false);
  const [cskhQueue, setCskhQueue] = useState([]);
  const [activeRoomId, setActiveRoomId] = useState('');
  const [cskhInput, setCskhInput] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [oRes, pRes, bRes, lsRes, lRes, rRes, aRes] = await Promise.all([
        api.get('/staff/orders').catch(() => ({ data: { data: [] } })),
        api.get('/products', { params: { limit: 200 } }).catch(() => ({ data: { data: { items: [] } } })),
        api.get('/catalog/brands').catch(() => ({ data: { data: [] } })),
        api.get('/staff/inventory/low-stock').catch(() => ({ data: { data: { threshold: 5, items: [] } } })),
        api.get('/staff/inventory/audit-logs').catch(() => ({ data: { data: [] } })),
        api.get('/staff/returns').catch(() => ({ data: { data: [] } })),
        api.get('/staff/articles').catch(() => ({ data: { data: [] } })),
      ]);
      const prodItems = pRes.data?.data?.items || [];
      const brandItems = bRes.data?.data || [];
      setOrders(oRes.data?.data || []);
      setProducts(prodItems);
      setBrands(brandItems);
      setLowStock(lsRes.data?.data || { threshold: 5, items: [] });
      setAuditLogs(lRes.data?.data || []);
      setReturns(rRes.data?.data || []);
      setArticles(aRes.data?.data || []);

      if (prodItems.length && !impForm.ma_san_pham) {
        setImpForm((f) => ({
          ...f,
          ma_san_pham: prodItems[0].ma_san_pham,
          ma_thuong_hieu_ncc: prodItems[0].ma_thuong_hieu || brandItems[0]?.ma_thuong_hieu || '',
        }));
        setAudForm((f) => ({
          ...f,
          ma_san_pham: prodItems[0].ma_san_pham,
          so_luong_thuc_dem: prodItems[0].so_luong_ton_kho,
        }));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isStaff) loadData();
  }, [isStaff]);

  // Authenticated Socket.IO CSKH connection for Staff
  useEffect(() => {
    if (!isStaff) return undefined;
    const token = localStorage.getItem('nhua_access_token');
    if (!token) return undefined;

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      auth: { token },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setCskhConnected(true);
      socket.emit('cskh:join_queue');
    });
    socket.on('disconnect', () => setCskhConnected(false));
    socket.on('cskh:queue_updated', (queue) => {
      setCskhQueue(Array.isArray(queue) ? queue : []);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [isStaff]);

  if (!isStaff) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center">
          <h1 className="text-lg font-black text-brand-navy">Cổng Nhân viên Vận hành (/staff)</h1>
          <p className="mt-2 text-xs text-neutral-600">
            Vui lòng đăng nhập bằng tài khoản vai trò <code>NHAN_VIEN</code> hoặc <code>QUAN_TRI_VIEN</code>.
          </p>
          <Link
            to="/dang-nhap?redirect=/staff"
            className="mt-4 inline-block rounded bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
          >
            Đăng nhập ngay
          </Link>
        </div>
      </main>
    );
  }

  const handleOrderStep = async (orderId, step) => {
    setBusyKey(`step-${orderId}`);
    try {
      await api.patch(`/staff/orders/${orderId}/step`, { step });
      showToast(`Đã cập nhật bước ${step} thành công!`);
      await loadData();
    } catch (err) {
      const msg = err?.response?.data?.message || 'Không thể chuyển bước đơn hàng';
      if (step === 'SHIP' && msg.includes('Thiếu cấu hình')) {
        const manualCode = window.prompt(
          `${msg}\n\nBạn có thể nhập mã vận đơn thủ công để xuất kho ngay (hoặc bấm Hủy):`,
          `LOCAL-${Date.now().toString().slice(-6)}`
        );
        if (manualCode && manualCode.trim()) {
          try {
            await api.patch(`/staff/orders/${orderId}/step`, {
              step,
              ma_van_don_thu_cong: manualCode.trim(),
            });
            showToast(`Đã xuất kho & lưu mã vận đơn ${manualCode.trim()}!`);
            await loadData();
            return;
          } catch (e2) {
            showToast(e2?.response?.data?.message || 'Xuất kho thất bại');
            return;
          }
        }
      }
      showToast(msg);
    } finally {
      setBusyKey('');
    }
  };

  const handlePrintPickList = (order) => {
    const win = window.open('', '_blank', 'width=760,height=720');
    if (!win) {
      showToast('Trình duyệt đang chặn cửa sổ in. Vui lòng cho phép pop-up.');
      return;
    }
    const rowsHtml = (order.chi_tiet || [])
      .map(
        (it, idx) =>
          `<tr>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:center;">${idx + 1}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;"><strong>${escapeHtml(it.ten_san_pham)}</strong></td>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;">${Number(it.so_luong)}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;">${escapeHtml(formatVnd(it.thanh_tien))}</td>
          </tr>`
      )
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>Phiếu nhặt hàng &amp; Tem vận đơn — ${escapeHtml(order.ma_hien_thi)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
            .box { border: 2px solid #0f172a; padding: 16px; border-radius: 6px; margin-bottom: 18px; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
          </style>
        </head>
        <body>
          <div class="box">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cbd5e1;padding-bottom:10px;">
              <div>
                <h2 style="margin:0;">NHỰA STORE — PHIẾU NHẶT HÀNG &amp; TEM VẬN ĐƠN</h2>
                <div style="font-size:12px;color:#475569;margin-top:4px;">Hàng mô hình dễ vỡ — Bọc tối thiểu 2 lớp xốp hơi &amp; chèn 4 góc hộp</div>
              </div>
              <div style="text-align:right;font-family:monospace;">
                <div style="font-size:16px;font-weight:bold;">${escapeHtml(order.ma_hien_thi)}</div>
                <div style="font-size:12px;">${escapeHtml(order.don_vi_van_chuyen)} • ${escapeHtml(order.ma_van_don_buu_cuc || 'Chưa xuất vận đơn')}</div>
              </div>
            </div>
            <div style="margin-top:12px;font-size:13px;line-height:1.6;">
              <div><strong>Người nhận:</strong> ${escapeHtml(order.ten_nguoi_nhan_snapshot)} — <strong>SĐT:</strong> ${escapeHtml(order.sdt_nguoi_nhan_snapshot)}</div>
              <div><strong>Địa chỉ:</strong> ${escapeHtml(order.dia_chi_giao_snapshot)}, ${escapeHtml(order.phuong_xa_snapshot)}, ${escapeHtml(order.tinh_thanh_pho_snapshot)}</div>
              <div><strong>Thanh toán:</strong> ${escapeHtml(order.phuong_thuc_thanh_toan)} • <strong>Thu hộ (COD):</strong> ${
                order.phuong_thuc_thanh_toan === 'COD'
                  ? escapeHtml(formatVnd(order.tien_con_lai_phai_tra))
                  : '0 đ (Đã thanh toán / Cọc)'
              }</div>
              ${order.ghi_chu_don_hang ? `<div><strong>Ghi chú khách:</strong> ${escapeHtml(order.ghi_chu_don_hang)}</div>` : ''}
            </div>
            <table>
              <thead>
                <tr style="background:#f1f5f9;">
                  <th style="padding:8px;border:1px solid #cbd5e1;width:40px;">STT</th>
                  <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Sản phẩm (Pick-list)</th>
                  <th style="padding:8px;border:1px solid #cbd5e1;width:60px;">SL</th>
                  <th style="padding:8px;border:1px solid #cbd5e1;width:130px;text-align:right;">Thành tiền</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
            <div style="margin-top:14px;display:flex;justify-content:space-between;font-size:12px;color:#475569;">
              <span>☐ Đã kiểm tra nguyên seal hộp/runner</span>
              <span>☐ Đã bọc xốp chống sốc 4 góc</span>
              <span>NV đóng gói: ${escapeHtml(user?.ho_ten || '')}</span>
            </div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    setBusyKey('import');
    try {
      await api.post('/staff/inventory/import', {
        ma_thuong_hieu_ncc: impForm.ma_thuong_hieu_ncc,
        ghi_chu_nhap: impForm.ghi_chu_nhap,
        items: [
          {
            ma_san_pham: impForm.ma_san_pham,
            so_luong_nhap: Number(impForm.so_luong_nhap),
            don_gia_nhap: Number(impForm.don_gia_nhap),
          },
        ],
      });
      showToast('Đã lập phiếu NHAP_KHO & ghi Audit Log bất biến!');
      setInvSub('logs');
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Lập phiếu nhập kho thất bại');
    } finally {
      setBusyKey('');
    }
  };

  const handleAuditSubmit = async (e) => {
    e.preventDefault();
    setBusyKey('audit');
    try {
      await api.post('/staff/inventory/audit', {
        ly_do_dieu_chinh: audForm.ly_do_dieu_chinh,
        items: [
          {
            ma_san_pham: audForm.ma_san_pham,
            so_luong_thuc_dem: Number(audForm.so_luong_thuc_dem),
          },
        ],
      });
      showToast('Đã lập phiếu KIEM_KE_DIEU_CHINH bất biến!');
      setAudForm((f) => ({ ...f, ly_do_dieu_chinh: '' }));
      setInvSub('logs');
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Kiểm kê thất bại');
    } finally {
      setBusyKey('');
    }
  };

  const handleInspectReturn = async (id, ket_qua_kiem_dinh) => {
    setBusyKey(`inspect-${id}`);
    try {
      await api.patch(`/staff/returns/${id}/inspect`, {
        ket_qua_kiem_dinh,
        ghi_chu: returnNotes[id] || '',
      });
      showToast(`Đã ghi nhận kết quả kiểm định: ${ket_qua_kiem_dinh}`);
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu kiểm định');
    } finally {
      setBusyKey('');
    }
  };

  const handleUploadArticleCover = async (file) => {
    if (!file) return;
    setBusyKey('art-cover');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/uploads/image', fd);
      if (res.data?.data?.url) {
        setArtForm((prev) => ({ ...prev, anh_bia_url: res.data.data.url }));
        showToast('Đã tải ảnh bìa bài viết lên');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tải ảnh bìa');
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveArticle = async (e) => {
    e.preventDefault();
    setBusyKey('save-article');
    try {
      const slug =
        artForm.duong_dan_slug.trim() ||
        artForm.tieu_de
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');

      if (editingArticleId) {
        await api.put(`/staff/articles/${editingArticleId}`, {
          tieu_de: artForm.tieu_de,
          duong_dan_slug: slug,
          chuyen_muc: artForm.chuyen_muc,
          noi_dung_bai_viet: artForm.noi_dung_bai_viet,
          anh_bia_url: artForm.anh_bia_url || null,
          da_xuat_ban: artForm.da_xuat_ban,
        });
        showToast('Đã cập nhật bài viết!');
      } else {
        await api.post('/staff/articles', { ...artForm, duong_dan_slug: slug });
        showToast('Đã xuất bản bài viết mới!');
      }
      setEditingArticleId('');
      setArtForm({
        tieu_de: '',
        duong_dan_slug: '',
        chuyen_muc: 'HUONG_DAN_RAP',
        noi_dung_bai_viet: '',
        anh_bia_url: '',
        da_xuat_ban: true,
      });
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu bài viết');
    } finally {
      setBusyKey('');
    }
  };

  const handleStartEditArticle = (a) => {
    setEditingArticleId(a.ma_bai_viet);
    setArtForm({
      tieu_de: a.tieu_de || '',
      duong_dan_slug: a.duong_dan_slug || '',
      chuyen_muc: a.chuyen_muc || 'HUONG_DAN_RAP',
      noi_dung_bai_viet: a.noi_dung_bai_viet || '',
      anh_bia_url: a.anh_bia_url || '',
      da_xuat_ban: a.da_xuat_ban !== false,
    });
  };

  const handleDeleteArticle = async (id) => {
    if (!window.confirm('Bạn có chắc muốn xóa mềm bài viết này?')) return;
    setBusyKey(`del-art-${id}`);
    try {
      await api.delete(`/staff/articles/${id}`);
      showToast('Đã xóa mềm bài viết');
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa bài viết');
    } finally {
      setBusyKey('');
    }
  };

  const handleAcceptCskh = (roomId) => {
    if (!socketRef.current) return;
    socketRef.current.emit('cskh:accept', { roomId, staffName: user?.ho_ten || 'Nhân viên CSKH' });
    setActiveRoomId(roomId);
  };

  const handleSendCskhMessage = (e) => {
    e.preventDefault();
    const text = cskhInput.trim();
    if (!text || !activeRoomId || !socketRef.current) return;
    socketRef.current.emit('chat:message', {
      roomId: activeRoomId,
      sender: 'STAFF',
      text,
    });
    setCskhInput('');
  };

  const handleCloseCskh = (roomId) => {
    if (!socketRef.current) return;
    socketRef.current.emit('cskh:close', { roomId });
    if (activeRoomId === roomId) setActiveRoomId('');
  };

  const stepMap = {
    CHO_XAC_NHAN: { step: 'CONFIRM', label: 'B1: Xác nhận đủ hàng (CONFIRM)' },
    DA_XAC_NHAN: { step: 'PACK', label: 'B2: Đóng gói & In nhãn (PACK)' },
    DANG_DONG_GOI: { step: 'SHIP', label: 'B3: Xuất kho & Tạo GHN/GHTK (SHIP)' },
    DANG_GIAO: { step: 'COMPLETE', label: 'B4: Xác nhận hoàn thành (COMPLETE)' },
  };

  const filteredOrders = orders.filter((o) => {
    const matchStatus = orderStatusFilter === 'ALL' || o.trang_thai_don_hang === orderStatusFilter;
    const q = orderSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      String(o.ma_hien_thi || '').toLowerCase().includes(q) ||
      String(o.ten_khach_hang || '').toLowerCase().includes(q) ||
      String(o.ten_nguoi_nhan_snapshot || '').toLowerCase().includes(q);
    return matchStatus && matchQ;
  });

  const activeSession = cskhQueue.find((s) => s.roomId === activeRoomId);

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
              ['cskh', `CSKH Trực tuyến (${cskhQueue.length})`],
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5">
                <h1 className="text-base font-black text-brand-navy">
                  Xử lý Đơn hàng 4 bước (Quy trình 2.5.7)
                </h1>
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Tìm mã đơn, tên khách..."
                  className="rounded border border-neutral-300 px-3 py-1.5 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  'ALL',
                  'CHO_XAC_NHAN',
                  'DA_XAC_NHAN',
                  'DANG_DONG_GOI',
                  'DANG_GIAO',
                  'DA_DAT_COC',
                  'CHO_TAT_TOAN',
                  'HOAN_THANH',
                  'DA_HUY',
                ].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`rounded border px-2.5 py-1 font-semibold ${
                      orderStatusFilter === st
                        ? 'border-brand-navy bg-brand-navy text-white'
                        : 'border-neutral-300 text-neutral-700 hover:border-brand-navy'
                    }`}
                  >
                    {st === 'ALL' ? 'Tất cả' : ORDER_STATUS_LABELS[st] || st}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="h-40 animate-pulse rounded bg-neutral-100" />
              ) : filteredOrders.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-xs text-neutral-500">
                  Không có đơn hàng nào khớp bộ lọc.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((o) => {
                    const act = stepMap[o.trang_thai_don_hang];
                    return (
                      <article
                        key={o.ma_don_hang}
                        className="space-y-2 rounded-md border border-neutral-200 p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-black text-brand-navy">{o.ma_hien_thi}</span>
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono font-bold">
                              {o.loai_don_hang}
                            </span>
                            <strong className="text-neutral-700">{o.ten_khach_hang}</strong>
                            <span className="text-neutral-500">
                              ({o.don_vi_van_chuyen} • {o.phuong_thuc_thanh_toan})
                            </span>
                          </div>
                          <span className="rounded bg-brand-navy px-2 py-0.5 font-mono font-bold text-white">
                            {ORDER_STATUS_LABELS[o.trang_thai_don_hang] || o.trang_thai_don_hang}
                          </span>
                        </div>
                        <div className="text-neutral-600">
                          Giao đến: {o.dia_chi_giao_snapshot}, {o.phuong_xa_snapshot}, {o.tinh_thanh_pho_snapshot}
                          {o.ma_van_don_buu_cuc && (
                            <span className="ml-2 font-mono font-bold text-brand-orange">
                              • {o.ma_van_don_buu_cuc}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1 rounded bg-neutral-50 p-2.5">
                          {(o.chi_tiet || []).map((it) => (
                            <div key={it.ma_chi_tiet_don} className="flex justify-between gap-2">
                              <span>
                                <strong>{it.so_luong}×</strong> {it.ten_san_pham}
                              </span>
                              <span className="shrink-0 font-mono text-neutral-500">
                                Vật lý: {it.so_luong_ton_kho} | Khả dụng: {it.so_luong_kha_dung}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="font-mono text-sm font-black text-red-600">
                            {formatVnd(o.tong_thanh_toan)}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handlePrintPickList(o)}
                              className="rounded border border-brand-navy px-3 py-1.5 font-bold text-brand-navy hover:bg-neutral-100"
                            >
                              In Pick-list / Tem vận đơn
                            </button>
                            {act && (
                              <button
                                type="button"
                                disabled={busyKey === `step-${o.ma_don_hang}`}
                                onClick={() => handleOrderStep(o.ma_don_hang, act.step)}
                                className="rounded bg-brand-navy px-3.5 py-1.5 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                              >
                                {busyKey === `step-${o.ma_don_hang}` ? 'Đang xử lý...' : act.label}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-5 rounded-lg border border-neutral-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
                <h1 className="text-base font-black text-brand-navy">
                  Kho 2 lớp &amp; Nhật ký Audit Log Bất Biến (2.5.8)
                </h1>
                <div className="inline-flex flex-wrap overflow-hidden rounded border border-neutral-300 text-xs">
                  {[
                    ['import', '1. Nhập kho'],
                    ['audit', '2. Kiểm kê'],
                    ['low_stock', `3. Cảnh báo tồn thấp (${lowStock.items?.length || 0})`],
                    ['logs', `4. Audit Log (${auditLogs.length})`],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setInvSub(k)}
                      className={`px-3 py-1.5 font-bold ${
                        invSub === k ? 'bg-brand-navy text-white' : 'bg-white text-neutral-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {invSub === 'import' && (
                <form
                  onSubmit={handleImportSubmit}
                  className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4 text-xs"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold">Thương hiệu NCC</label>
                      <select
                        value={impForm.ma_thuong_hieu_ncc}
                        onChange={(e) => setImpForm({ ...impForm, ma_thuong_hieu_ncc: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2"
                      >
                        {brands.map((b) => (
                          <option key={b.ma_thuong_hieu} value={b.ma_thuong_hieu}>
                            {b.ten_thuong_hieu}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Sản phẩm nhập ({products.length} mã)</label>
                      <select
                        value={impForm.ma_san_pham}
                        onChange={(e) => {
                          const sp = products.find((p) => p.ma_san_pham === e.target.value);
                          setImpForm((f) => ({
                            ...f,
                            ma_san_pham: e.target.value,
                            ma_thuong_hieu_ncc: sp?.ma_thuong_hieu || f.ma_thuong_hieu_ncc,
                          }));
                        }}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2"
                      >
                        {products.map((p) => (
                          <option key={p.ma_san_pham} value={p.ma_san_pham}>
                            {p.ten_san_pham} (Vật lý: {p.so_luong_ton_kho})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Số lượng nhập</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={impForm.so_luong_nhap}
                        onChange={(e) => setImpForm({ ...impForm, so_luong_nhap: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Đơn giá nhập (VNĐ)</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={impForm.don_gia_nhap}
                        onChange={(e) => setImpForm({ ...impForm, don_gia_nhap: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                      />
                    </div>
                  </div>
                  <input
                    placeholder="Ghi chú nhập kho..."
                    value={impForm.ghi_chu_nhap}
                    onChange={(e) => setImpForm({ ...impForm, ghi_chu_nhap: e.target.value })}
                    className="w-full rounded border border-neutral-300 bg-white px-3 py-2"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-red-700">
                      ⚠ Trigger PostgreSQL khóa sửa/xóa vĩnh viễn sau khi lưu
                    </span>
                    <button
                      type="submit"
                      disabled={busyKey === 'import'}
                      className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                    >
                      {busyKey === 'import' ? 'Đang lưu...' : 'Lưu phiếu NHAP_KHO'}
                    </button>
                  </div>
                </form>
              )}

              {invSub === 'audit' && (
                <form
                  onSubmit={handleAuditSubmit}
                  className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4 text-xs"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold">Sản phẩm kiểm kê ({products.length} mã)</label>
                      <select
                        value={audForm.ma_san_pham}
                        onChange={(e) => {
                          const sp = products.find((p) => p.ma_san_pham === e.target.value);
                          setAudForm((f) => ({
                            ...f,
                            ma_san_pham: e.target.value,
                            so_luong_thuc_dem: sp ? sp.so_luong_ton_kho : 0,
                          }));
                        }}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2"
                      >
                        {products.map((p) => (
                          <option key={p.ma_san_pham} value={p.ma_san_pham}>
                            {p.ten_san_pham} (HT: {p.so_luong_ton_kho})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Số lượng thực đếm tại kho</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={audForm.so_luong_thuc_dem}
                        onChange={(e) => setAudForm({ ...audForm, so_luong_thuc_dem: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                      />
                    </div>
                  </div>
                  <input
                    required
                    placeholder="Bắt buộc nhập lý do điều chỉnh tồn kho *"
                    value={audForm.ly_do_dieu_chinh}
                    onChange={(e) => setAudForm({ ...audForm, ly_do_dieu_chinh: e.target.value })}
                    className="w-full rounded border border-neutral-300 bg-white px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={busyKey === 'audit'}
                    className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                  >
                    {busyKey === 'audit' ? 'Đang ghi...' : 'Ghi phiếu KIEM_KE_DIEU_CHINH'}
                  </button>
                </form>
              )}

              {invSub === 'low_stock' && (
                <div className="space-y-3 text-xs">
                  <div className="rounded border border-amber-300 bg-amber-50 p-3 font-semibold text-amber-900">
                    Danh sách sản phẩm có sẵn đang có tồn kho khả dụng ≤ {lowStock.threshold || 5} hộp cần ưu tiên nhập bổ sung:
                  </div>
                  <div className="overflow-x-auto rounded border border-neutral-200">
                    <table className="w-full border-collapse text-left">
                      <thead className="border-b border-neutral-200 bg-neutral-100">
                        <tr>
                          <th className="p-2.5">Sản phẩm</th>
                          <th className="p-2.5 text-right">Tồn vật lý</th>
                          <th className="p-2.5 text-right">Khả dụng</th>
                          <th className="p-2.5 text-right">Kho lỗi</th>
                          <th className="p-2.5 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200">
                        {(lowStock.items || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-6 text-center text-neutral-500">
                              Không có sản phẩm nào dưới ngưỡng tồn kho thấp.
                            </td>
                          </tr>
                        ) : (
                          (lowStock.items || []).map((p) => (
                            <tr key={p.ma_san_pham}>
                              <td className="p-2.5 font-bold text-brand-navy">{p.ten_san_pham}</td>
                              <td className="p-2.5 text-right font-mono">{p.so_luong_ton_kho}</td>
                              <td className="p-2.5 text-right font-mono font-black text-red-600">
                                {p.so_luong_kha_dung}
                              </td>
                              <td className="p-2.5 text-right font-mono">{p.so_luong_kho_loi}</td>
                              <td className="p-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImpForm((f) => ({
                                      ...f,
                                      ma_san_pham: p.ma_san_pham,
                                      ma_thuong_hieu_ncc: p.ma_thuong_hieu || f.ma_thuong_hieu_ncc,
                                    }));
                                    setInvSub('import');
                                  }}
                                  className="rounded bg-brand-navy px-2.5 py-1 font-bold text-white hover:bg-brand-orange"
                                >
                                  Nhập bổ sung
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {invSub === 'logs' && (
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-100">
                      <tr>
                        <th className="p-2.5">Loại phiếu</th>
                        <th className="p-2.5">NCC / NV</th>
                        <th className="p-2.5">Chi tiết biến động</th>
                        <th className="p-2.5 text-right">Tổng tiền</th>
                        <th className="p-2.5 text-right">Ngày</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-neutral-500">
                            Chưa có phiếu nhập kho / kiểm kê nào.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((l) => (
                          <tr key={l.ma_phieu_nhap} className="align-top">
                            <td className="p-2.5 font-mono font-bold text-brand-navy">{l.loai_phieu}</td>
                            <td className="p-2.5">
                              {l.ten_thuong_hieu || 'Nội bộ'} • {l.ten_nhan_vien}
                              <div className="text-[11px] text-neutral-500">
                                {l.ghi_chu_nhap || l.ly_do_dieu_chinh || '—'}
                              </div>
                            </td>
                            <td className="p-2.5 text-[11px] text-neutral-700">
                              {(l.chi_tiet || []).length > 0 ? (
                                <ul className="space-y-0.5">
                                  {l.chi_tiet.map((ct) => (
                                    <li key={ct.ma_chi_tiet_nhap}>
                                      <strong>{ct.ten_san_pham}</strong>: {ct.ton_truoc_bien_dong} →{' '}
                                      {ct.ton_sau_bien_dong} (
                                      <span
                                        className={`font-mono font-bold ${
                                          Number(ct.chenh_lech) >= 0 ? 'text-emerald-700' : 'text-red-600'
                                        }`}
                                      >
                                        {Number(ct.chenh_lech) >= 0 ? `+${ct.chenh_lech}` : ct.chenh_lech}
                                      </span>
                                      )
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold">{formatVnd(l.tong_tien_nhap)}</td>
                            <td className="p-2.5 text-right font-mono text-neutral-500">
                              {formatDateTime(l.ngay_nhap_kho)}
                            </td>
                          </tr>
                        ))
                      )}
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
              {returns.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-neutral-500">
                  Chưa có hồ sơ đổi trả nào.
                </div>
              ) : (
                returns.map((r) => {
                  const canInspect = r.trang_thai_yeu_cau === 'DANG_CHO_DUYET' && !r.ket_qua_kiem_dinh;
                  const imageLinks = splitMediaUrls(r.link_anh_part_loi);
                  return (
                    <article key={r.ma_yeu_cau} className="space-y-2.5 rounded border border-neutral-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <strong className="font-mono text-brand-navy">Đơn {r.ma_hien_thi}</strong> •{' '}
                          {r.ten_khach_hang} ({r.ly_do_doi_tra} / {r.nguyen_vong})
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-brand-navy px-2 py-0.5 font-mono font-bold text-white">
                            {r.ket_qua_kiem_dinh || 'CHUA_KIEM_DINH'}
                          </span>
                          <span className="rounded bg-brand-orange px-2 py-0.5 font-mono font-bold text-white">
                            {r.trang_thai_yeu_cau}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 rounded bg-neutral-50 p-2.5 sm:grid-cols-2">
                        <div>
                          Video Unboxing:{' '}
                          <a
                            href={resolveAssetUrl(r.link_video_unboxing)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono font-bold text-brand-orange underline"
                          >
                            Mở video kiểm tra →
                          </a>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span>Ảnh part lỗi:</span>
                          {imageLinks.map((url, idx) => (
                            <a
                              key={idx}
                              href={resolveAssetUrl(url)}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono font-bold text-brand-orange underline"
                            >
                              Ảnh #{idx + 1}
                            </a>
                          ))}
                        </div>
                      </div>
                      {canInspect ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            placeholder="Ghi chú kiểm định của nhân viên kho (tùy chọn)..."
                            value={returnNotes[r.ma_yeu_cau] || ''}
                            onChange={(e) =>
                              setReturnNotes((prev) => ({ ...prev, [r.ma_yeu_cau]: e.target.value }))
                            }
                            className="w-full rounded border border-neutral-300 px-3 py-1.5"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyKey === `inspect-${r.ma_yeu_cau}`}
                              onClick={() => handleInspectReturn(r.ma_yeu_cau, 'NGUYEN_VEN')}
                              className="rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Đạt (NGUYEN_VEN) → Nhập kho lỗi &amp; Chuyển Admin
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `inspect-${r.ma_yeu_cau}`}
                              onClick={() => handleInspectReturn(r.ma_yeu_cau, 'KHONG_NGUYEN_VEN')}
                              className="rounded border border-red-300 bg-red-50 px-3 py-1.5 font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                            >
                              Từ chối (KHONG_NGUYEN_VEN)
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded bg-neutral-50 px-3 py-2 text-neutral-600">
                          Đã hoàn tất kiểm định ({r.ket_qua_kiem_dinh || '—'}).{' '}
                          {r.ghi_chu_admin && <span>Ghi chú: {r.ghi_chu_admin}</span>}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === 'articles' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Biên tập Tin tức, Sự kiện &amp; Hướng dẫn lắp ráp
              </h1>
              <form onSubmit={handleSaveArticle} className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    required
                    placeholder="Tiêu đề bài viết *"
                    value={artForm.tieu_de}
                    onChange={(e) => setArtForm({ ...artForm, tieu_de: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-3 py-2"
                  />
                  <select
                    value={artForm.chuyen_muc}
                    onChange={(e) => setArtForm({ ...artForm, chuyen_muc: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                  >
                    <option value="HUONG_DAN_RAP">HUONG_DAN_RAP</option>
                    <option value="SU_KIEN_WORKSHOP">SU_KIEN_WORKSHOP</option>
                    <option value="TIN_MO_BAN">TIN_MO_BAN</option>
                  </select>
                  <input
                    placeholder="Slug URL (để trống tự tạo từ tiêu đề)"
                    value={artForm.duong_dan_slug}
                    onChange={(e) => setArtForm({ ...artForm, duong_dan_slug: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                  />
                  <div className="flex gap-1.5">
                    <input
                      placeholder="URL ảnh bìa (tùy chọn)"
                      value={artForm.anh_bia_url}
                      onChange={(e) => setArtForm({ ...artForm, anh_bia_url: e.target.value })}
                      className="flex-1 rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-2 font-semibold text-brand-navy hover:border-brand-navy">
                      <Upload className="h-3.5 w-3.5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => handleUploadArticleCover(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  required
                  rows={4}
                  placeholder="Nội dung bài viết *"
                  value={artForm.noi_dung_bai_viet}
                  onChange={(e) => setArtForm({ ...artForm, noi_dung_bai_viet: e.target.value })}
                  className="w-full rounded border border-neutral-300 bg-white p-2.5"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-neutral-700">
                    <input
                      type="checkbox"
                      checked={artForm.da_xuat_ban}
                      onChange={(e) => setArtForm({ ...artForm, da_xuat_ban: e.target.checked })}
                      className="accent-brand-orange"
                    />
                    Xuất bản công khai ngay
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={busyKey === 'save-article'}
                      className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                    >
                      {editingArticleId ? 'Lưu cập nhật bài viết' : '+ Xuất bản bài viết'}
                    </button>
                    {editingArticleId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingArticleId('');
                          setArtForm({
                            tieu_de: '',
                            duong_dan_slug: '',
                            chuyen_muc: 'HUONG_DAN_RAP',
                            noi_dung_bai_viet: '',
                            anh_bia_url: '',
                            da_xuat_ban: true,
                          });
                        }}
                        className="rounded border border-neutral-300 bg-white px-3 py-2 font-semibold text-neutral-700"
                      >
                        Hủy sửa
                      </button>
                    )}
                  </div>
                </div>
              </form>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                {articles.map((a) => (
                  <div key={a.ma_bai_viet} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div>
                      <span className="rounded bg-brand-orangeSoft px-1.5 py-0.5 font-mono font-bold text-brand-orange">
                        {a.chuyen_muc}
                      </span>
                      {!a.da_xuat_ban && (
                        <span className="ml-1.5 rounded bg-neutral-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-neutral-600">
                          NHÁP
                        </span>
                      )}
                      <strong className="ml-2 text-brand-navy">{a.tieu_de}</strong>
                    </div>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => handleStartEditArticle(a)}
                        className="font-bold text-brand-navy hover:underline"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del-art-${a.ma_bai_viet}`}
                        onClick={() => handleDeleteArticle(a.ma_bai_viet)}
                        className="font-bold text-red-600 hover:underline disabled:opacity-40"
                      >
                        Xóa mềm
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'cskh' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5">
                <h1 className="flex items-center gap-2 text-base font-black text-brand-navy">
                  <Headphones className="h-4 w-4 text-brand-orange" />
                  Hàng đợi CSKH Trực tuyến (Socket.IO)
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-bold ${
                    cskhConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${cskhConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  {cskhConnected ? 'Đã kết nối CSKH' : 'Đang kết nối lại...'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-5">
                  <div className="font-bold text-neutral-600">
                    Khách hàng đang chờ / đang hỗ trợ ({cskhQueue.length})
                  </div>
                  {cskhQueue.length === 0 ? (
                    <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-neutral-500">
                      Hiện chưa có khách hàng nào bấm &ldquo;Gặp nhân viên tư vấn&rdquo;.
                    </div>
                  ) : (
                    cskhQueue.map((s) => (
                      <div
                        key={s.roomId}
                        className={`space-y-1.5 rounded border p-3 ${
                          activeRoomId === s.roomId
                            ? 'border-brand-orange bg-brand-orangeSoft/50'
                            : 'border-neutral-200 bg-neutral-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-brand-navy">{s.customerName || 'Khách vãng lai'}</strong>
                          <span className="font-mono text-[10px] text-neutral-500">{s.roomId}</span>
                        </div>
                        <div className="text-[11px] text-neutral-600">
                          {s.assignedStaff ? `Đang phụ trách: ${s.assignedStaff}` : 'Chưa có nhân viên tiếp nhận'}
                        </div>
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleAcceptCskh(s.roomId)}
                            className="rounded bg-brand-navy px-2.5 py-1 font-bold text-white hover:bg-brand-orange"
                          >
                            {s.assignedStaff ? 'Mở khung chat' : 'Tiếp nhận (cskh:accept)'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCloseCskh(s.roomId)}
                            className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-neutral-600 hover:border-red-500 hover:text-red-600"
                          >
                            Kết thúc
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex h-[420px] flex-col overflow-hidden rounded-md border border-neutral-200 bg-neutral-50 lg:col-span-7">
                  {activeSession ? (
                    <>
                      <div className="flex items-center justify-between border-b border-neutral-200 bg-white px-3.5 py-2.5">
                        <div>
                          <strong className="text-brand-navy">{activeSession.customerName}</strong>
                          <span className="ml-2 font-mono text-[11px] text-neutral-500">
                            {activeSession.roomId}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCloseCskh(activeSession.roomId)}
                          className="rounded border border-red-300 bg-red-50 px-2.5 py-1 font-bold text-red-700"
                        >
                          Kết thúc phiên
                        </button>
                      </div>
                      <div className="flex-1 space-y-2 overflow-y-auto p-3">
                        {(activeSession.messages || []).map((m, idx) => (
                          <div
                            key={idx}
                            className={`flex ${m.sender === 'STAFF' ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`max-w-[80%] rounded-lg px-3 py-2 ${
                                m.sender === 'STAFF'
                                  ? 'bg-brand-navy text-white'
                                  : m.sender === 'BOT_FAQ'
                                    ? 'border border-amber-200 bg-amber-50 text-neutral-700'
                                    : 'border border-neutral-200 bg-white text-neutral-900'
                              }`}
                            >
                              <div className="mb-0.5 font-mono text-[10px] opacity-70">{m.sender}</div>
                              <div>{m.text}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <form
                        onSubmit={handleSendCskhMessage}
                        className="flex items-center gap-2 border-t border-neutral-200 bg-white p-2.5"
                      >
                        <input
                          type="text"
                          value={cskhInput}
                          onChange={(e) => setCskhInput(e.target.value)}
                          placeholder="Nhập phản hồi tới khách hàng..."
                          className="flex-1 rounded border border-neutral-300 px-3 py-1.5 focus:border-brand-navy focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 rounded bg-brand-orange px-3.5 py-1.5 font-bold text-white hover:bg-brand-orangeHover"
                        >
                          <Send className="h-3.5 w-3.5" /> Gửi
                        </button>
                      </form>
                    </>
                  ) : (
                    <div className="flex flex-1 items-center justify-center p-6 text-center text-neutral-500">
                      Chọn một khách hàng trong hàng đợi bên trái và bấm &ldquo;Tiếp nhận&rdquo; để bắt đầu tư vấn trực tiếp.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
