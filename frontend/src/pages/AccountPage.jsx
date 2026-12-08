import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, MapPin, Package, RotateCcw, Star, Lock, Camera, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  formatVnd,
  formatDateTime,
  resolveAssetUrl,
  ORDER_STATUS_LABELS,
  RETURN_REASON_LABELS,
  RETURN_WISH_LABELS,
  MEMBERSHIP_TIERS,
} from '../utils/format';

export default function AccountPage() {
  const { user, isAuthenticated, refreshUser } = useAuth();
  const { showToast } = useCart();
  const navigate = useNavigate();

  const [tab, setTab] = useState('profile'); // profile | addresses | orders | returns | reviews
  const [profileForm, setProfileForm] = useState({
    ho: '',
    ten: '',
    gioi_tinh: 'NAM',
    ngay_sinh: '',
    so_dien_thoai: '',
    anh_dai_dien: '',
  });
  const [pwForm, setPwForm] = useState({ otp_code: '', mat_khau_cu: '', mat_khau_moi: '' });
  const [pwOtpSent, setPwOtpSent] = useState(false);

  const [addresses, setAddresses] = useState([]);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    ten_nguoi_nhan: '',
    sdt_nguoi_nhan: '',
    dia_chi_chi_tiet: '',
    phuong_xa: '',
    tinh_thanh_pho: 'TP. Hồ Chí Minh',
    la_dia_chi_mac_dinh: false,
  });

  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [expandedOrder, setExpandedOrder] = useState('');

  const [returns, setReturns] = useState([]);
  const [returnTargetOrder, setReturnTargetOrder] = useState(null);
  const [returnForm, setReturnForm] = useState({
    ly_do_doi_tra: 'GAY_RUNNER',
    nguyen_vong: 'DOI_KIT_MOI',
    link_video_unboxing: '',
    link_anh_part_loi: '',
  });

  const [eligibleReviews, setEligibleReviews] = useState([]);
  const [reviewDrafts, setReviewDrafts] = useState({});

  const loadAll = async () => {
    const [addrRes, ordRes, retRes, revRes] = await Promise.all([
      api.get('/addresses').catch(() => ({ data: { data: [] } })),
      api.get('/orders/me').catch(() => ({ data: { data: [] } })),
      api.get('/orders/returns/me').catch(() => ({ data: { data: [] } })),
      api.get('/reviews/eligible').catch(() => ({ data: { data: [] } })),
    ]);
    setAddresses(addrRes.data?.data || []);
    setOrders(ordRes.data?.data || []);
    setReturns(retRes.data?.data || []);
    setEligibleReviews(revRes.data?.data || []);
  };

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/tai-khoan');
      return;
    }
    const fullParts = String(user?.ho_ten || '').trim().split(/\s+/).filter(Boolean);
    const parsedTen = fullParts.length > 1 ? fullParts[fullParts.length - 1] : fullParts[0] || '';
    const parsedHo = fullParts.length > 1 ? fullParts.slice(0, -1).join(' ') : '';
    const parsedDob = user?.ngay_sinh ? String(user.ngay_sinh).slice(0, 10) : '';
    setProfileForm({
      ho: parsedHo,
      ten: parsedTen,
      gioi_tinh: user?.gioi_tinh || 'NAM',
      ngay_sinh: parsedDob,
      so_dien_thoai: user?.so_dien_thoai || '',
      anh_dai_dien: user?.anh_dai_dien || '',
    });
    loadAll();
  }, [isAuthenticated, user?.ma_nguoi_dung]);

  if (!user) return null;

  const totalSpend = Number(user.tong_chi_tieu || 0);
  const currentTierIdx = MEMBERSHIP_TIERS.findIndex((t) => t.code === user.hang_thanh_vien);
  const nextTier = MEMBERSHIP_TIERS[Math.min(MEMBERSHIP_TIERS.length - 1, Math.max(0, currentTierIdx) + 1)];
  const progressPct =
    nextTier.minSpend > 0 ? Math.min(100, Math.round((totalSpend / nextTier.minSpend) * 100)) : 100;

  const handleAvatarUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        setProfileForm((prev) => ({ ...prev, anh_dai_dien: canvas.toDataURL('image/jpeg', 0.85) }));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const ho_ten = [profileForm.ho.trim(), profileForm.ten.trim()].filter(Boolean).join(' ');
    if (!ho_ten) {
      showToast('Vui lòng nhập Họ và Tên');
      return;
    }
    try {
      await api.put('/auth/profile', {
        ho: profileForm.ho.trim(),
        ten: profileForm.ten.trim(),
        ho_ten,
        gioi_tinh: profileForm.gioi_tinh || null,
        ngay_sinh: profileForm.ngay_sinh || null,
        so_dien_thoai: profileForm.so_dien_thoai.trim(),
        anh_dai_dien: profileForm.anh_dai_dien,
      });
      await refreshUser();
      showToast('Đã cập nhật thông tin cá nhân thành công');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Cập nhật thất bại');
    }
  };

  const handleSendPwOtp = async () => {
    try {
      await api.post('/auth/request-otp', { otp_loai: 'DOI_MAT_KHAU' });
      setPwOtpSent(true);
      showToast('Đã gửi mã OTP đổi mật khẩu về Email');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi OTP');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      await api.put('/auth/change-password', pwForm);
      setPwForm({ otp_code: '', mat_khau_cu: '', mat_khau_moi: '' });
      setPwOtpSent(false);
      showToast('Đổi mật khẩu thành công!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Đổi mật khẩu thất bại');
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    try {
      await api.post('/addresses', addrForm);
      setShowAddrForm(false);
      setAddrForm({
        ten_nguoi_nhan: '',
        sdt_nguoi_nhan: '',
        dia_chi_chi_tiet: '',
        phuong_xa: '',
        tinh_thanh_pho: 'TP. Hồ Chí Minh',
        la_dia_chi_mac_dinh: false,
      });
      await loadAll();
      showToast('Đã thêm địa chỉ 2 cấp');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu địa chỉ');
    }
  };

  const handleSetDefaultAddr = async (id) => {
    await api.put(`/addresses/${id}`, { la_dia_chi_mac_dinh: true });
    await loadAll();
    showToast('Đã cập nhật địa chỉ mặc định');
  };

  const handleDeleteAddr = async (id) => {
    await api.delete(`/addresses/${id}`);
    await loadAll();
    showToast('Đã xóa địa chỉ khỏi sổ địa chỉ');
  };

  const handleCancelOrder = async (orderId) => {
    try {
      await api.post(`/orders/${orderId}/cancel`, { ly_do: 'Khách hàng chủ động hủy đơn' });
      await loadAll();
      showToast('Đã hủy đơn hàng, hoàn tồn kho khả dụng & hoàn lượt voucher');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể hủy đơn');
    }
  };

  const handleSettleOrder = async (orderId) => {
    try {
      const res = await api.post(`/orders/${orderId}/settle`);
      const url = res.data?.data?.payUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      showToast('Đã khởi tạo cổng tất toán Pre-order qua MoMo!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tất toán');
    }
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!returnTargetOrder) return;
    try {
      await api.post(`/orders/${returnTargetOrder.ma_don_hang}/returns`, returnForm);
      setReturnTargetOrder(null);
      setReturnForm({
        ly_do_doi_tra: 'GAY_RUNNER',
        nguyen_vong: 'DOI_KIT_MOI',
        link_video_unboxing: '',
        link_anh_part_loi: '',
      });
      await loadAll();
      setTab('returns');
      showToast('Đã gửi phiếu yêu cầu đổi trả thành công');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi yêu cầu đổi trả');
    }
  };

  const handleSubmitReview = async (ctdhId) => {
    const draft = reviewDrafts[ctdhId] || { so_sao: 5, noi_dung_nhan_xet: '', link_anh_thanh_pham: '' };
    try {
      await api.post('/reviews', {
        ma_chi_tiet_don: ctdhId,
        so_sao: draft.so_sao || 5,
        noi_dung_nhan_xet: draft.noi_dung_nhan_xet || '',
        link_anh_thanh_pham: draft.link_anh_thanh_pham || undefined,
      });
      await loadAll();
      showToast('Cảm ơn bạn đã đánh giá sản phẩm!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi đánh giá');
    }
  };

  const filteredOrders = orders.filter(
    (o) => orderFilter === 'ALL' || o.trang_thai_don_hang === orderFilter
  );

  const tabs = [
    { key: 'profile', label: 'Hồ sơ & Hạng thành viên', icon: User },
    { key: 'addresses', label: `Sổ địa chỉ (${addresses.length})`, icon: MapPin },
    { key: 'orders', label: `Đơn hàng của tôi (${orders.length})`, icon: Package },
    { key: 'returns', label: `Yêu cầu đổi trả (${returns.length})`, icon: RotateCcw },
    { key: 'reviews', label: `Chờ đánh giá (${eligibleReviews.length})`, icon: Star },
  ];

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Sidebar */}
        <aside className="rounded-lg border border-neutral-200 bg-white p-4 lg:col-span-3">
          <div className="flex items-center gap-3 border-b border-neutral-200 pb-3.5">
            {user.anh_dai_dien ? (
              <img
                src={user.anh_dai_dien.startsWith('data:') ? user.anh_dai_dien : resolveAssetUrl(user.anh_dai_dien)}
                alt={user.ho_ten}
                className="h-11 w-11 shrink-0 rounded-full border border-neutral-200 object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-navy font-mono text-sm font-black text-brand-orange">
                {(user.ho_ten || 'U').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-black text-brand-navy">{user.ho_ten}</div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="rounded bg-brand-orange px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  {user.hang_thanh_vien}
                </span>
                <span className="font-mono text-xs text-neutral-500">{user.diem_tich_luy} pts</span>
              </div>
            </div>
          </div>

          <nav className="mt-3 flex flex-row gap-1 overflow-x-auto no-scrollbar lg:flex-col lg:overflow-visible">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-left text-xs font-semibold transition ${
                    tab === t.key
                      ? 'bg-brand-navy text-white'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Panel */}
        <section className="min-w-0 lg:col-span-9">
          {tab === 'profile' && (
            <div className="space-y-5">
              {/* 4-Tier Member Card */}
              <div className="rounded-lg border border-neutral-800 bg-brand-navy p-5 text-white">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-neutral-400">THẺ THÀNH VIÊN NHỰA STORE</div>
                    <div className="mt-1 flex items-center gap-2.5">
                      <span className="text-xl font-black">{user.hang_thanh_vien}</span>
                      <span className="rounded bg-brand-orange px-2 py-0.5 font-mono text-xs font-bold text-white">
                        {user.vai_tro}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-neutral-400">Điểm tích lũy (10k = 1đ)</div>
                    <div className="font-mono text-xl font-black text-brand-orange">
                      {Number(user.diem_tich_luy || 0).toLocaleString('vi-VN')} pts
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-xs text-neutral-300">
                    <span>Tổng chi tiêu: <strong className="font-mono text-white">{formatVnd(totalSpend)}</strong></span>
                    {nextTier.code !== user.hang_thanh_vien && (
                      <span>Còn <strong className="font-mono text-brand-orange">{formatVnd(Math.max(0, nextTier.minSpend - totalSpend))}</strong> lên {nextTier.label}</span>
                    )}
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-800">
                    <div className="h-full bg-brand-orange" style={{ width: `${progressPct}%` }} />
                  </div>
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                    {MEMBERSHIP_TIERS.map((tier) => (
                      <div
                        key={tier.code}
                        className={`rounded py-1 ${
                          tier.code === user.hang_thanh_vien
                            ? 'bg-brand-orange font-bold text-white'
                            : 'bg-white/5 text-neutral-400'
                        }`}
                      >
                        {tier.label}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Edit Profile: Họ, Tên, Ngày sinh, Ảnh đại diện */}
              <form onSubmit={handleSaveProfile} className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
                <h2 className="border-b border-neutral-200 pb-2 text-sm font-black uppercase text-brand-navy">
                  Thay đổi thông tin cá nhân
                </h2>

                {/* Ảnh đại diện */}
                <div className="flex flex-wrap items-center gap-4 rounded-md border border-neutral-200 bg-neutral-50 p-3.5">
                  {profileForm.anh_dai_dien ? (
                    <img
                      src={
                        profileForm.anh_dai_dien.startsWith('data:')
                          ? profileForm.anh_dai_dien
                          : resolveAssetUrl(profileForm.anh_dai_dien)
                      }
                      alt="Ảnh đại diện"
                      className="h-16 w-16 rounded-full border-2 border-brand-orange object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-brand-navy bg-brand-navy font-mono text-lg font-black text-brand-orange">
                      {(profileForm.ten || user.ho_ten || 'U').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="font-bold text-brand-navy">Ảnh đại diện</div>
                    <div className="text-[11px] text-neutral-500">Hỗ trợ JPG, PNG, WebP (tự căn vuông 256×256px)</div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-brand-navy px-3 py-1.5 font-bold text-white transition hover:bg-brand-orange">
                        <Camera className="h-3.5 w-3.5" />
                        <span>Chọn ảnh đại diện</span>
                        <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                      </label>
                      {profileForm.anh_dai_dien && (
                        <button
                          type="button"
                          onClick={() => setProfileForm((prev) => ({ ...prev, anh_dai_dien: '' }))}
                          className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Xóa ảnh
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Họ, Tên, Giới tính, Ngày sinh, Số điện thoại */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Họ (và tên đệm)</label>
                    <input
                      required
                      placeholder="VD: Nguyễn Văn"
                      value={profileForm.ho}
                      onChange={(e) => setProfileForm({ ...profileForm, ho: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Tên</label>
                    <input
                      required
                      placeholder="VD: Lộc"
                      value={profileForm.ten}
                      onChange={(e) => setProfileForm({ ...profileForm, ten: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Giới tính</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        ['NAM', 'Nam'],
                        ['NU', 'Nữ'],
                        ['KHAC', 'Khác'],
                      ].map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setProfileForm({ ...profileForm, gioi_tinh: val })}
                          className={`rounded border py-2 text-center font-bold transition ${
                            profileForm.gioi_tinh === val
                              ? 'border-brand-orange bg-brand-orangeSoft text-brand-orangeHover'
                              : 'border-neutral-300 bg-white text-neutral-700 hover:border-brand-navy'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Ngày sinh</label>
                    <input
                      type="date"
                      value={profileForm.ngay_sinh}
                      onChange={(e) => setProfileForm({ ...profileForm, ngay_sinh: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-bold text-neutral-700">Số điện thoại</label>
                    <input
                      value={profileForm.so_dien_thoai}
                      onChange={(e) => setProfileForm({ ...profileForm, so_dien_thoai: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-neutral-500">Email đăng nhập: <strong className="font-mono text-brand-navy">{user.email}</strong></span>
                  <button type="submit" className="rounded bg-brand-navy px-5 py-2 font-bold text-white transition hover:bg-brand-orange">
                    Lưu thông tin cá nhân
                  </button>
                </div>
              </form>

              {/* Change Password with OTP */}
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-black uppercase text-brand-navy">
                    <Lock className="h-4 w-4 text-brand-orange" /> Đổi mật khẩu bảo mật (Có OTP)
                  </h2>
                  <button
                    type="button"
                    onClick={handleSendPwOtp}
                    className="rounded border border-brand-navy px-3 py-1 font-bold text-brand-navy hover:bg-brand-navy hover:text-white"
                  >
                    {pwOtpSent ? 'Gửi lại OTP' : '1. Gửi mã OTP về Email'}
                  </button>
                </div>
                {pwOtpSent && (
                  <form onSubmit={handleChangePassword} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        required
                        placeholder="Mã OTP 6 số"
                        value={pwForm.otp_code}
                        onChange={(e) => setPwForm({ ...pwForm, otp_code: e.target.value })}
                        className="rounded border border-neutral-300 px-3 py-2 font-mono"
                      />
                      <input
                        type="password"
                        required
                        placeholder="Mật khẩu hiện tại"
                        value={pwForm.mat_khau_cu}
                        onChange={(e) => setPwForm({ ...pwForm, mat_khau_cu: e.target.value })}
                        className="rounded border border-neutral-300 px-3 py-2"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Mật khẩu mới (>= 6 ký tự)"
                        value={pwForm.mat_khau_moi}
                        onChange={(e) => setPwForm({ ...pwForm, mat_khau_moi: e.target.value })}
                        className="rounded border border-neutral-300 px-3 py-2"
                      />
                    </div>
                    <button type="submit" className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover">
                      Xác nhận đổi mật khẩu
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === 'addresses' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
                <div>
                  <h2 className="text-sm font-black uppercase text-brand-navy">
                    Sổ địa chỉ giao hàng (2 cấp: Phường/Xã – Tỉnh/Thành phố)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddrForm((v) => !v)}
                  className="rounded bg-brand-navy px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-orange"
                >
                  {showAddrForm ? 'Đóng' : '+ Thêm địa chỉ mới'}
                </button>
              </div>

              {showAddrForm && (
                <form onSubmit={handleAddAddress} className="space-y-3 rounded border border-neutral-300 bg-neutral-50 p-4 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      required
                      placeholder="Tên người nhận *"
                      value={addrForm.ten_nguoi_nhan}
                      onChange={(e) => setAddrForm({ ...addrForm, ten_nguoi_nhan: e.target.value })}
                      className="rounded border border-neutral-300 bg-white px-3 py-2"
                    />
                    <input
                      required
                      placeholder="Số điện thoại *"
                      value={addrForm.sdt_nguoi_nhan}
                      onChange={(e) => setAddrForm({ ...addrForm, sdt_nguoi_nhan: e.target.value })}
                      className="rounded border border-neutral-300 bg-white px-3 py-2"
                    />
                    <input
                      required
                      placeholder="Phường / Xã *"
                      value={addrForm.phuong_xa}
                      onChange={(e) => setAddrForm({ ...addrForm, phuong_xa: e.target.value })}
                      className="rounded border border-neutral-300 bg-white px-3 py-2"
                    />
                    <input
                      required
                      placeholder="Tỉnh / Thành phố *"
                      value={addrForm.tinh_thanh_pho}
                      onChange={(e) => setAddrForm({ ...addrForm, tinh_thanh_pho: e.target.value })}
                      className="rounded border border-neutral-300 bg-white px-3 py-2"
                    />
                  </div>
                  <input
                    required
                    placeholder="Số nhà, tên đường chi tiết *"
                    value={addrForm.dia_chi_chi_tiet}
                    onChange={(e) => setAddrForm({ ...addrForm, dia_chi_chi_tiet: e.target.value })}
                    className="w-full rounded border border-neutral-300 bg-white px-3 py-2"
                  />
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={addrForm.la_dia_chi_mac_dinh}
                        onChange={(e) => setAddrForm({ ...addrForm, la_dia_chi_mac_dinh: e.target.checked })}
                        className="accent-brand-orange"
                      />
                      Đặt làm mặc định
                    </label>
                    <button type="submit" className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover">
                      Lưu địa chỉ
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-3">
                {addresses.map((a) => (
                  <div
                    key={a.ma_dia_chi}
                    className={`flex flex-wrap items-start justify-between gap-3 rounded border p-4 text-xs ${
                      a.la_dia_chi_mac_dinh ? 'border-brand-navy bg-neutral-50' : 'border-neutral-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-brand-navy">{a.ten_nguoi_nhan}</strong>
                        <span className="font-mono text-neutral-500">| {a.sdt_nguoi_nhan}</span>
                        {a.la_dia_chi_mac_dinh && (
                          <span className="rounded bg-brand-navy px-2 py-0.5 text-[11px] font-bold text-white">
                            Mặc định
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-neutral-700">
                        {a.dia_chi_chi_tiet}, {a.phuong_xa}, {a.tinh_thanh_pho}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {!a.la_dia_chi_mac_dinh && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultAddr(a.ma_dia_chi)}
                          className="rounded border border-neutral-300 px-2.5 py-1 font-semibold hover:border-brand-navy"
                        >
                          Đặt mặc định
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteAddr(a.ma_dia_chi)}
                        className="rounded border border-neutral-200 px-2.5 py-1 text-neutral-500 hover:border-red-500 hover:text-red-600"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'orders' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
              <div className="border-b border-neutral-200 pb-3">
                <h2 className="text-sm font-black uppercase text-brand-navy">Đơn hàng của tôi</h2>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {['ALL', 'CHO_THANH_TOAN', 'CHO_XAC_NHAN', 'CHO_TAT_TOAN', 'DANG_GIAO', 'HOAN_THANH', 'DA_HUY'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setOrderFilter(k)}
                      className={`rounded border px-2.5 py-1 font-semibold ${
                        orderFilter === k
                          ? 'border-brand-navy bg-brand-navy text-white'
                          : 'border-neutral-300 text-neutral-700 hover:border-brand-navy'
                      }`}
                    >
                      {k === 'ALL' ? 'Tất cả' : ORDER_STATUS_LABELS[k] || k}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {filteredOrders.length === 0 ? (
                  <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-xs text-neutral-500">
                    Chưa có đơn hàng nào ở trạng thái này.
                  </div>
                ) : (
                  filteredOrders.map((o) => {
                    const expanded = expandedOrder === o.ma_don_hang;
                    const timeline = Array.isArray(o.lich_su_trang_thai) ? o.lich_su_trang_thai : [];
                    return (
                      <article key={o.ma_don_hang} className="overflow-hidden rounded-md border border-neutral-200 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-black text-brand-navy">{o.ma_hien_thi}</span>
                            <span className="rounded bg-neutral-200 px-1.5 py-0.5 font-mono font-bold text-brand-navy">
                              {o.loai_don_hang}
                            </span>
                            <span className="text-neutral-500">{formatDateTime(o.ngay_tao)}</span>
                          </div>
                          <span className="rounded bg-brand-navy px-2 py-0.5 font-bold text-white">
                            {ORDER_STATUS_LABELS[o.trang_thai_don_hang] || o.trang_thai_don_hang}
                          </span>
                        </div>

                        <div className="space-y-3 p-4">
                          {(o.chi_tiet || []).map((it) => (
                            <div key={it.ma_chi_tiet_don} className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <img
                                  src={resolveAssetUrl(it.anh_chinh)}
                                  alt={it.ten_san_pham}
                                  className="h-12 w-12 shrink-0 rounded border border-neutral-200 bg-white object-contain p-0.5"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-bold text-brand-navy">
                                    {it.so_luong}× {it.ten_san_pham}
                                  </div>
                                  <div className="font-mono text-neutral-500">{formatVnd(it.don_gia_snapshot)}</div>
                                </div>
                              </div>
                              <div className="font-mono font-bold text-red-600">{formatVnd(it.thanh_tien)}</div>
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3">
                            <div className="text-neutral-600">
                              Tổng: <strong className="font-mono text-sm text-red-600">{formatVnd(o.tong_thanh_toan)}</strong>
                              {o.ma_van_don_buu_cuc && (
                                <span className="ml-2 font-mono text-brand-navy">
                                  • {o.don_vi_van_chuyen}: {o.ma_van_don_buu_cuc}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedOrder(expanded ? '' : o.ma_don_hang)}
                                className="rounded border border-neutral-300 px-2.5 py-1.5 font-semibold hover:border-brand-navy"
                              >
                                {expanded ? 'Ẩn hành trình' : 'Xem hành trình'}
                              </button>

                              {o.trang_thai_don_hang === 'CHO_TAT_TOAN' && (
                                <button
                                  type="button"
                                  onClick={() => handleSettleOrder(o.ma_don_hang)}
                                  className="rounded bg-brand-orange px-3 py-1.5 font-bold text-white hover:bg-brand-orangeHover"
                                >
                                  Tất toán qua MoMo ({formatVnd(o.tien_con_lai_phai_tra)})
                                </button>
                              )}

                              {['CHO_THANH_TOAN', 'CHO_XAC_NHAN'].includes(o.trang_thai_don_hang) && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelOrder(o.ma_don_hang)}
                                  className="rounded border border-red-300 bg-red-50 px-2.5 py-1.5 font-bold text-red-700 hover:bg-red-100"
                                >
                                  Hủy đơn
                                </button>
                              )}

                              {o.trang_thai_don_hang === 'HOAN_THANH' && (
                                <button
                                  type="button"
                                  onClick={() => setReturnTargetOrder(o)}
                                  className="rounded border border-brand-navy px-2.5 py-1.5 font-bold text-brand-navy hover:bg-brand-navy hover:text-white"
                                >
                                  Đổi trả / Part lỗi (7 ngày)
                                </button>
                              )}
                            </div>
                          </div>

                          {expanded && timeline.length > 0 && (
                            <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
                              <ol className="space-y-2 border-l-2 border-neutral-300 pl-3.5">
                                {timeline.map((st, i) => (
                                  <li key={i}>
                                    <div className="font-mono text-[11px] text-neutral-500">{formatDateTime(st.at)}</div>
                                    <div className="font-semibold text-brand-navy">{st.note || st.status}</div>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {tab === 'returns' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h2 className="border-b border-neutral-200 pb-2 text-sm font-black uppercase text-brand-navy">
                Yêu cầu đổi trả &amp; Bảo hành Part lỗi ({returns.length})
              </h2>
              {returns.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-neutral-500">
                  Chưa có phiếu yêu cầu đổi trả nào.
                </div>
              ) : (
                returns.map((r) => (
                  <article key={r.ma_yeu_cau} className="space-y-2 rounded border border-neutral-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-black text-brand-navy">Đơn {r.ma_hien_thi}</span>
                      <span className="rounded bg-brand-orange px-2 py-0.5 font-mono font-bold text-white">
                        {r.trang_thai_yeu_cau}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-neutral-700">
                      <div>Lý do: <strong>{RETURN_REASON_LABELS[r.ly_do_doi_tra] || r.ly_do_doi_tra}</strong></div>
                      <div>Nguyện vọng: <strong>{RETURN_WISH_LABELS[r.nguyen_vong] || r.nguyen_vong}</strong></div>
                      <div>Kiểm định: <strong className="font-mono">{r.ket_qua_kiem_dinh}</strong></div>
                      <div>Số tiền hoàn: <strong className="font-mono text-red-600">{formatVnd(r.so_tien_hoan)}</strong></div>
                    </div>
                    {r.ghi_chu_admin && (
                      <div className="rounded bg-neutral-50 p-2 text-neutral-600">Ghi chú: {r.ghi_chu_admin}</div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}

          {tab === 'reviews' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h2 className="border-b border-neutral-200 pb-2 text-sm font-black uppercase text-brand-navy">
                Sản phẩm đủ điều kiện đánh giá ({eligibleReviews.length})
              </h2>
              {eligibleReviews.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-neutral-500">
                  Không còn sản phẩm nào chờ đánh giá.
                </div>
              ) : (
                eligibleReviews.map((item) => {
                  const draft = reviewDrafts[item.ma_chi_tiet_don] || { so_sao: 5, noi_dung_nhan_xet: '', link_anh_thanh_pham: '' };
                  return (
                    <div key={item.ma_chi_tiet_don} className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-brand-navy">{item.ten_san_pham}</div>
                          <div className="font-mono text-neutral-500">Đơn {item.ma_hien_thi}</div>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() =>
                                setReviewDrafts((prev) => ({
                                  ...prev,
                                  [item.ma_chi_tiet_don]: { ...draft, so_sao: s },
                                }))
                              }
                            >
                              <Star className={`h-4 w-4 ${s <= draft.so_sao ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        placeholder="Chia sẻ trải nghiệm lắp ráp, khớp nhựa và đóng gói..."
                        value={draft.noi_dung_nhan_xet}
                        onChange={(e) =>
                          setReviewDrafts((prev) => ({
                            ...prev,
                            [item.ma_chi_tiet_don]: { ...draft, noi_dung_nhan_xet: e.target.value },
                          }))
                        }
                        className="w-full rounded border border-neutral-300 bg-white p-2.5"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          placeholder="Link ảnh thành phẩm đã lắp (tuỳ chọn)..."
                          value={draft.link_anh_thanh_pham}
                          onChange={(e) =>
                            setReviewDrafts((prev) => ({
                              ...prev,
                              [item.ma_chi_tiet_don]: { ...draft, link_anh_thanh_pham: e.target.value },
                            }))
                          }
                          className="flex-1 rounded border border-neutral-300 bg-white px-3 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => handleSubmitReview(item.ma_chi_tiet_don)}
                          className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange"
                        >
                          Gửi đánh giá
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>

      {/* Return Request Modal */}
      {returnTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => e.target === e.currentTarget && setReturnTargetOrder(null)}
        >
          <div className="w-full max-w-lg rounded-lg border border-neutral-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
              <div>
                <div className="font-mono text-xs font-bold text-brand-orange">BẢO HÀNH ĐỔI TRẢ (7 NGÀY)</div>
                <h3 className="text-sm font-black text-brand-navy">Đơn {returnTargetOrder.ma_hien_thi}</h3>
              </div>
              <button
                type="button"
                onClick={() => setReturnTargetOrder(null)}
                className="rounded border border-neutral-300 px-2.5 py-1 text-xs"
              >
                Đóng
              </button>
            </div>
            <form onSubmit={handleSubmitReturn} className="space-y-3 p-5 text-xs">
              <div>
                <label className="mb-1 block font-bold">Lý do đổi trả *</label>
                <select
                  value={returnForm.ly_do_doi_tra}
                  onChange={(e) => setReturnForm({ ...returnForm, ly_do_doi_tra: e.target.value })}
                  className="w-full rounded border border-neutral-300 bg-white px-3 py-2"
                >
                  {Object.entries(RETURN_REASON_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{k} — {lbl}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold">Link Video Unboxing liền mạch 6 mặt hộp *</label>
                <input
                  required
                  value={returnForm.link_video_unboxing}
                  onChange={(e) => setReturnForm({ ...returnForm, link_video_unboxing: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded border border-neutral-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Link Ảnh cận cảnh part lỗi *</label>
                <input
                  required
                  value={returnForm.link_anh_part_loi}
                  onChange={(e) => setReturnForm({ ...returnForm, link_anh_part_loi: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded border border-neutral-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Nguyện vọng *</label>
                <select
                  value={returnForm.nguyen_vong}
                  onChange={(e) => setReturnForm({ ...returnForm, nguyen_vong: e.target.value })}
                  className="w-full rounded border border-neutral-300 bg-white px-3 py-2"
                >
                  {Object.entries(RETURN_WISH_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{k} — {lbl}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReturnTargetOrder(null)} className="rounded border border-neutral-300 px-4 py-2">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange">
                  Gửi yêu cầu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
