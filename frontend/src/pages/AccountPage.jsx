/**
 * @fileoverview Trang Quản lý Tài khoản Khách hàng (/tai-khoan) của Nhựa Store.
 * Cung cấp 5 tab chức năng cá nhân:
 * 1. Hồ sơ & Hạng thành viên (thẻ 4 hạng, sửa thông tin + OTP đổi SĐT, tải avatar, đổi mật khẩu).
 * 2. Sổ địa chỉ giao hàng 2 cấp (thêm, sửa, xóa, đặt mặc định, mã Quận/Phường GHN).
 * 3. Đơn hàng của tôi (lọc trạng thái, xem hành trình, thanh toán lại MoMo, tất toán Pre-order, hủy đơn, yêu cầu đổi trả 7 ngày).
 * 4. Theo dõi phiếu yêu cầu đổi trả & bảo hành part lỗi.
 * 5. Gửi đánh giá kèm ảnh thành phẩm cho các sản phẩm thuộc đơn đã hoàn thành.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, MapPin, Package, RotateCcw, Star, Lock, Camera, Trash2, Upload, Pencil } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  formatVnd,
  formatDateTime,
  handleImgError,
  resolveAssetUrl,
  splitMediaUrls,
  ORDER_STATUS_LABELS,
  RETURN_REASON_LABELS,
  RETURN_WISH_LABELS,
  MEMBERSHIP_TIERS,
} from '../utils/format';

/** Giá trị mặc định cho biểu mẫu thêm/sửa địa chỉ giao hàng 2 cấp. */
const EMPTY_ADDR_FORM = {
  ten_nguoi_nhan: '',
  sdt_nguoi_nhan: '',
  dia_chi_chi_tiet: '',
  phuong_xa: '',
  tinh_thanh_pho: 'TP. Hồ Chí Minh',
  ma_quan_ghn: '',
  ma_phuong_ghn: '',
  la_dia_chi_mac_dinh: false,
};

/**
 * Component trang Tài khoản khách hàng (/tai-khoan).
 * Tự động chuyển hướng về trang đăng nhập nếu người dùng chưa xác thực.
 *
 * @returns {JSX.Element|null} Giao diện trang tài khoản cá nhân hoặc null khi chưa có thông tin user.
 */
export default function AccountPage() {
  const { user, isAuthenticated, refreshUser, clearLocalAuth } = useAuth();
  const { showToast } = useCart();
  const navigate = useNavigate();

  // Trạng thái tab đang mở và trạng thái tải / khóa nút thao tác
  const [tab, setTab] = useState('profile'); // profile | addresses | orders | returns | reviews
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');

  // Form hồ sơ cá nhân & xác thực OTP khi thay đổi số điện thoại
  const [profileForm, setProfileForm] = useState({
    ho: '',
    ten: '',
    gioi_tinh: 'NAM',
    ngay_sinh: '',
    so_dien_thoai: '',
    anh_dai_dien: '',
  });
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);

  // Form đổi mật khẩu trực tiếp
  const [pwForm, setPwForm] = useState({ mat_khau_cu: '', mat_khau_moi: '', xac_nhan_mat_khau: '' });

  // Dữ liệu & form quản lý sổ địa chỉ
  const [addresses, setAddresses] = useState([]);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState(null);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDR_FORM);

  // Dữ liệu đơn hàng, bộ lọc, hành trình mở rộng và modal hủy đơn
  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [expandedOrder, setExpandedOrder] = useState('');
  const [cancelTargetOrder, setCancelTargetOrder] = useState(null);
  const [cancelReason, setCancelReason] = useState('Thay đổi nhu cầu mua hàng');

  // Dữ liệu yêu cầu đổi trả và modal gửi hồ sơ kèm video/ảnh
  const [returns, setReturns] = useState([]);
  const [returnTargetOrder, setReturnTargetOrder] = useState(null);
  const [returnForm, setReturnForm] = useState({
    ly_do_doi_tra: 'GAY_RUNNER',
    nguyen_vong: 'DOI_KIT_MOI',
    link_video_unboxing: '',
    link_anh_part_loi: '',
  });
  const [returnVideoFile, setReturnVideoFile] = useState(null);
  const [returnImageFiles, setReturnImageFiles] = useState([]);

  // Danh sách sản phẩm đủ điều kiện đánh giá & bản nháp nội dung đánh giá theo từng chi tiết đơn
  const [eligibleReviews, setEligibleReviews] = useState([]);
  const [reviewDrafts, setReviewDrafts] = useState({});

  /**
   * Tải đồng thời toàn bộ dữ liệu cá nhân: sổ địa chỉ, danh sách đơn hàng,
   * phiếu đổi trả và danh sách sản phẩm chờ đánh giá.
   */
  const loadAll = async () => {
    setLoading(true);
    try {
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
    } finally {
      setLoading(false);
    }
  };

  /**
   * Kiểm tra phiên đăng nhập: nếu chưa đăng nhập thì chuyển hướng sang trang đăng nhập,
   * ngược lại tải dữ liệu tài khoản của người dùng hiện tại.
   */
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/dang-nhap?redirect=/tai-khoan');
      return;
    }
    loadAll();
  }, [isAuthenticated, user?.ma_nguoi_dung]);

  /**
   * Đồng bộ dữ liệu `user` từ AuthContext sang form hồ sơ cá nhân.
   * Tự tách `ho_ten` đầy đủ thành `ho` (họ + tên đệm) và `ten` (tên chính).
   */
  useEffect(() => {
    if (!user) return;
    const fullParts = String(user.ho_ten || '').trim().split(/\s+/).filter(Boolean);
    const parsedTen = fullParts.length > 1 ? fullParts[fullParts.length - 1] : fullParts[0] || '';
    const parsedHo = fullParts.length > 1 ? fullParts.slice(0, -1).join(' ') : '';
    const parsedDob = user.ngay_sinh ? String(user.ngay_sinh).slice(0, 10) : '';
    setProfileForm({
      ho: parsedHo,
      ten: parsedTen,
      gioi_tinh: user.gioi_tinh || 'NAM',
      ngay_sinh: parsedDob,
      so_dien_thoai: user.so_dien_thoai || '',
      anh_dai_dien: user.anh_dai_dien || '',
    });
  }, [user?.ma_nguoi_dung, user?.ho_ten, user?.gioi_tinh, user?.ngay_sinh, user?.so_dien_thoai, user?.anh_dai_dien]);

  if (!user) return null;

  // Tính toán tiến độ lên hạng thành viên tiếp theo dựa trên tổng chi tiêu
  const totalSpend = Number(user.tong_chi_tieu || 0);
  const currentTierIdx = MEMBERSHIP_TIERS.findIndex((t) => t.code === user.hang_thanh_vien);
  const nextTier = MEMBERSHIP_TIERS[Math.min(MEMBERSHIP_TIERS.length - 1, Math.max(0, currentTierIdx) + 1)];
  const progressPct =
    nextTier.minSpend > 0 ? Math.min(100, Math.round((totalSpend / nextTier.minSpend) * 100)) : 100;

  // Kiểm tra xem người dùng có sửa số điện thoại so với SĐT đang lưu hay không (để bật ô nhập OTP)
  const currentSavedPhone = String(user.so_dien_thoai || '').trim();
  const normalizedDraftPhone = String(profileForm.so_dien_thoai || '').trim();
  const isPhoneChanged = normalizedDraftPhone !== currentSavedPhone;

  /**
   * Tải ảnh đại diện người dùng chọn lên server và gán URL vào bản nháp hồ sơ (chưa lưu vào DB cho tới khi bấm Lưu).
   *
   * @param {React.ChangeEvent<HTMLInputElement>} e - Sự kiện chọn tệp từ input file.
   */
  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP)');
      return;
    }
    setBusyKey('avatar');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/uploads/image', fd);
      const url = res.data?.data?.url;
      if (url) {
        setProfileForm((prev) => ({ ...prev, anh_dai_dien: url }));
        showToast('Đã tải ảnh đại diện lên. Bấm "Lưu thông tin cá nhân" để áp dụng.');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tải ảnh đại diện');
    } finally {
      setBusyKey('');
      e.target.value = '';
    }
  };

  /**
   * Gửi yêu cầu phát hành mã OTP 6 số (loại DOI_THONG_TIN) về Email người dùng để xác thực đổi số điện thoại.
   */
  const handleRequestPhoneOtp = async () => {
    setBusyKey('phone-otp');
    try {
      await api.post('/auth/request-otp', { loai: 'DOI_THONG_TIN' });
      setPhoneOtpSent(true);
      showToast('Đã gửi mã OTP 6 số xác nhận đổi SĐT về Email của bạn!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi mã OTP');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Lưu cập nhật thông tin hồ sơ cá nhân lên backend.
   * Nếu có thay đổi số điện thoại thì bắt buộc phải đính kèm mã OTP 6 số hợp lệ.
   *
   * @param {React.FormEvent} e - Sự kiện submit form hồ sơ.
   */
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const ho_ten = [profileForm.ho.trim(), profileForm.ten.trim()].filter(Boolean).join(' ');
    if (!ho_ten) {
      showToast('Vui lòng nhập Tên của bạn');
      return;
    }
    if (isPhoneChanged && phoneOtpCode.trim().length < 6) {
      showToast('Thay đổi số điện thoại bắt buộc nhập mã OTP 6 số gửi qua Email');
      return;
    }
    setBusyKey('save-profile');
    try {
      const payload = {
        ho: profileForm.ho.trim(),
        ten: profileForm.ten.trim(),
        ho_ten,
        gioi_tinh: profileForm.gioi_tinh || null,
        ngay_sinh: profileForm.ngay_sinh || null,
        anh_dai_dien: profileForm.anh_dai_dien,
      };
      // Chỉ gửi trường so_dien_thoai và otp_code khi số điện thoại thực sự thay đổi
      if (isPhoneChanged) {
        payload.so_dien_thoai = normalizedDraftPhone || null;
        payload.otp_code = phoneOtpCode.trim();
      }
      await api.put('/auth/profile', payload);
      setPhoneOtpCode('');
      setPhoneOtpSent(false);
      await refreshUser();
      showToast('Đã cập nhật thông tin cá nhân thành công');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Cập nhật thất bại');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xử lý đổi mật khẩu tài khoản.
   * Sau khi đổi thành công sẽ xóa phiên đăng nhập hiện tại để buộc người dùng đăng nhập lại bằng mật khẩu mới.
   *
   * @param {React.FormEvent} e - Sự kiện submit form đổi mật khẩu.
   */
  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.mat_khau_moi.length < 6) {
      showToast('Mật khẩu mới phải có ít nhất 6 ký tự');
      return;
    }
    if (pwForm.mat_khau_moi !== pwForm.xac_nhan_mat_khau) {
      showToast('Mật khẩu xác nhận không khớp');
      return;
    }
    setBusyKey('change-pw');
    try {
      await api.put('/auth/change-password', {
        mat_khau_cu: pwForm.mat_khau_cu,
        mat_khau_moi: pwForm.mat_khau_moi,
      });
      setPwForm({ mat_khau_cu: '', mat_khau_moi: '', xac_nhan_mat_khau: '' });
      // Backend thu hồi refresh_token_hash cũ -> đăng xuất sạch để khách đăng nhập lại bằng mật khẩu mới
      clearLocalAuth();
      showToast('Đổi mật khẩu thành công! Vui lòng đăng nhập lại bằng mật khẩu mới.');
      navigate('/dang-nhap', { replace: true });
    } catch (err) {
      showToast(err?.response?.data?.message || 'Đổi mật khẩu thất bại');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Mở form thêm địa chỉ giao hàng mới với các trường rỗng mặc định.
   */
  const openAddAddress = () => {
    setEditingAddrId(null);
    setAddrForm(EMPTY_ADDR_FORM);
    setShowAddrForm(true);
  };

  /**
   * Nạp thông tin một địa chỉ có sẵn vào form để chỉnh sửa.
   *
   * @param {object} a - Đối tượng địa chỉ cần sửa.
   */
  const openEditAddress = (a) => {
    setEditingAddrId(a.ma_dia_chi);
    setAddrForm({
      ten_nguoi_nhan: a.ten_nguoi_nhan || '',
      sdt_nguoi_nhan: a.sdt_nguoi_nhan || '',
      dia_chi_chi_tiet: a.dia_chi_chi_tiet || '',
      phuong_xa: a.phuong_xa || '',
      tinh_thanh_pho: a.tinh_thanh_pho || 'TP. Hồ Chí Minh',
      ma_quan_ghn: a.ma_quan_ghn || '',
      ma_phuong_ghn: a.ma_phuong_ghn || '',
      la_dia_chi_mac_dinh: Boolean(a.la_dia_chi_mac_dinh),
    });
    setShowAddrForm(true);
  };

  /**
   * Lưu địa chỉ giao hàng mới hoặc cập nhật địa chỉ đang chỉnh sửa.
   * Chuẩn hóa mã Quận/Phường GHN (tùy chọn) trước khi gửi lên backend.
   *
   * @param {React.FormEvent} e - Sự kiện submit form địa chỉ.
   */
  const handleSaveAddress = async (e) => {
    e.preventDefault();
    setBusyKey('save-addr');
    try {
      const payload = {
        ...addrForm,
        ma_quan_ghn: addrForm.ma_quan_ghn ? Number(addrForm.ma_quan_ghn) : null,
        ma_phuong_ghn: addrForm.ma_phuong_ghn ? String(addrForm.ma_phuong_ghn).trim() : null,
      };
      if (editingAddrId) {
        await api.put(`/addresses/${editingAddrId}`, payload);
        showToast('Đã cập nhật địa chỉ giao hàng');
      } else {
        await api.post('/addresses', payload);
        showToast('Đã thêm địa chỉ 2 cấp');
      }
      setShowAddrForm(false);
      setEditingAddrId(null);
      setAddrForm(EMPTY_ADDR_FORM);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu địa chỉ');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Đặt một địa chỉ trong sổ địa chỉ làm địa chỉ giao hàng mặc định.
   *
   * @param {string} id - Mã địa chỉ cần đặt mặc định.
   */
  const handleSetDefaultAddr = async (id) => {
    setBusyKey(`def-${id}`);
    try {
      await api.put(`/addresses/${id}`, { la_dia_chi_mac_dinh: true });
      await loadAll();
      showToast('Đã cập nhật địa chỉ mặc định');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể đặt địa chỉ mặc định');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa địa chỉ khỏi sổ địa chỉ sau khi xác nhận với người dùng.
   *
   * @param {string} id - Mã địa chỉ cần xóa.
   */
  const handleDeleteAddr = async (id) => {
    if (!window.confirm('Bạn có chắc muốn xóa địa chỉ này khỏi sổ địa chỉ?')) return;
    setBusyKey(`del-${id}`);
    try {
      await api.delete(`/addresses/${id}`);
      await loadAll();
      showToast('Đã xóa địa chỉ khỏi sổ địa chỉ');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa địa chỉ');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xác nhận hủy đơn hàng đang chọn trong modal, kèm lý do hủy.
   * Backend sẽ tự hoàn tồn kho khả dụng / slot Pre-order và hoàn lượt mã giảm giá.
   *
   * @param {React.FormEvent} e - Sự kiện submit form modal hủy đơn.
   */
  const handleConfirmCancelOrder = async (e) => {
    e.preventDefault();
    if (!cancelTargetOrder) return;
    setBusyKey(`cancel-${cancelTargetOrder.ma_don_hang}`);
    try {
      const res = await api.post(`/orders/${cancelTargetOrder.ma_don_hang}/cancel`, {
        ly_do: cancelReason.trim() || 'Khách hàng chủ động hủy đơn',
      });
      setCancelTargetOrder(null);
      await loadAll();
      showToast(res.data?.message || 'Đã hủy đơn hàng, hoàn tồn kho khả dụng & hoàn lượt voucher');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể hủy đơn');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Mở đường dẫn cổng thanh toán MoMo ở tab mới (hoặc chuyển hướng trực tiếp nếu trình duyệt chặn pop-up).
   *
   * @param {string|undefined} url - Đường dẫn thanh toán MoMo trả về từ backend.
   * @param {string} successMsg - Thông báo toast hiển thị khi mở thành công.
   */
  const openPaymentUrl = (url, successMsg) => {
    if (!url) {
      showToast('Không nhận được đường dẫn thanh toán MoMo. Vui lòng thử lại hoặc liên hệ CSKH.');
      return;
    }
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      window.location.href = url;
      return;
    }
    showToast(successMsg);
  };

  /**
   * Tạo lại link thanh toán MoMo cho đơn hàng đang ở trạng thái CHO_THANH_TOAN.
   *
   * @param {string} orderId - Mã đơn hàng cần thanh toán lại.
   */
  const handleRetryPayment = async (orderId) => {
    setBusyKey(`retry-${orderId}`);
    try {
      const res = await api.post(`/orders/${orderId}/retry-payment`);
      openPaymentUrl(res.data?.data?.payUrl, 'Đã mở lại cổng thanh toán MoMo!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tạo lại link MoMo');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Khởi tạo giao dịch MoMo để tất toán phần tiền còn lại cho đơn Pre-order đang ở trạng thái CHO_TAT_TOAN.
   *
   * @param {string} orderId - Mã đơn hàng Pre-order cần tất toán.
   */
  const handleSettleOrder = async (orderId) => {
    setBusyKey(`settle-${orderId}`);
    try {
      const res = await api.post(`/orders/${orderId}/settle`);
      openPaymentUrl(res.data?.data?.payUrl, 'Đã khởi tạo cổng tất toán Pre-order qua MoMo!');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tất toán');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Gửi hồ sơ yêu cầu đổi trả / bảo hành part lỗi (hỗ trợ tải tệp trực tiếp hoặc dán link dự phòng).
   * Bắt buộc có cả Video Unboxing và tối thiểu 1 ảnh part lỗi (tối đa 3 ảnh).
   *
   * @param {React.FormEvent} e - Sự kiện submit form modal đổi trả.
   */
  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!returnTargetOrder) return;
    // Kiểm tra bằng chứng bắt buộc trước khi đóng gói FormData
    if (!returnVideoFile && !returnForm.link_video_unboxing.trim()) {
      showToast('Bắt buộc tải lên tệp Video Unboxing hoặc nhập link Video Unboxing');
      return;
    }
    if (returnImageFiles.length === 0 && !returnForm.link_anh_part_loi.trim()) {
      showToast('Bắt buộc tải lên ảnh chụp part lỗi hoặc nhập link ảnh');
      return;
    }
    setBusyKey('submit-return');
    try {
      // Đóng gói multipart/form-data ưu tiên tệp tải lên, fallback sang URL nếu khách dán link
      const fd = new FormData();
      fd.append('ly_do_doi_tra', returnForm.ly_do_doi_tra);
      fd.append('nguyen_vong', returnForm.nguyen_vong);
      if (returnVideoFile) fd.append('video_unboxing', returnVideoFile);
      else fd.append('link_video_unboxing', returnForm.link_video_unboxing.trim());

      if (returnImageFiles.length > 0) {
        returnImageFiles.slice(0, 3).forEach((file) => fd.append('anh_part_loi', file));
      } else {
        fd.append('link_anh_part_loi', returnForm.link_anh_part_loi.trim());
      }

      await api.post(`/orders/${returnTargetOrder.ma_don_hang}/returns`, fd, {
        timeout: 60000,
      });
      // Đóng modal, làm sạch dữ liệu form và chuyển sang tab Yêu cầu đổi trả để khách theo dõi
      setReturnTargetOrder(null);
      setReturnVideoFile(null);
      setReturnImageFiles([]);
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
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Tải ảnh thành phẩm mô hình đã lắp lên server và gắn vào bản nháp đánh giá của chi tiết đơn hàng tương ứng.
   *
   * @param {string} ctdhId - Mã chi tiết đơn hàng đang viết đánh giá.
   * @param {File|undefined} file - Tệp hình ảnh người dùng chọn.
   */
  const handleUploadReviewImage = async (ctdhId, file) => {
    if (!file) return;
    setBusyKey(`rev-img-${ctdhId}`);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/uploads/image', fd);
      const url = res.data?.data?.url;
      if (url) {
        setReviewDrafts((prev) => {
          const cur = prev[ctdhId] || { so_sao: 5, noi_dung_nhan_xet: '', link_anh_thanh_pham: '' };
          return { ...prev, [ctdhId]: { ...cur, link_anh_thanh_pham: url } };
        });
        showToast('Đã tải ảnh thành phẩm lên');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tải ảnh thành phẩm');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Gửi đánh giá sản phẩm (số sao, nhận xét và ảnh thành phẩm tùy chọn) cho một chi tiết đơn đã hoàn thành.
   *
   * @param {string} ctdhId - Mã chi tiết đơn hàng được đánh giá.
   */
  const handleSubmitReview = async (ctdhId) => {
    const draft = reviewDrafts[ctdhId] || { so_sao: 5, noi_dung_nhan_xet: '', link_anh_thanh_pham: '' };
    setBusyKey(`rev-${ctdhId}`);
    try {
      const res = await api.post('/reviews', {
        ma_chi_tiet_don: ctdhId,
        so_sao: draft.so_sao || 5,
        noi_dung_nhan_xet: draft.noi_dung_nhan_xet || '',
        link_anh_thanh_pham: draft.link_anh_thanh_pham || undefined,
      });
      await loadAll();
      showToast(res.data?.message || 'Cảm ơn bạn đã đánh giá! Đánh giá đang chờ Admin duyệt hiển thị.');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể gửi đánh giá');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Kiểm tra một đơn hàng có đủ điều kiện tạo phiếu yêu cầu đổi trả hay không:
   * phải ở trạng thái HOAN_THANH, trong vòng 7 ngày kể từ ngày hoàn thành và chưa có phiếu đổi trả nào đang mở.
   *
   * @param {object} order - Đối tượng đơn hàng cần kiểm tra.
   * @returns {boolean} True nếu được phép gửi yêu cầu đổi trả.
   */
  const canRequestReturn = (order) => {
    if (order.trang_thai_don_hang !== 'HOAN_THANH') return false;
    const completedAt = new Date(order.ngay_hoan_thanh || order.ngay_cap_nhat);
    const elapsedDays = (Date.now() - completedAt.getTime()) / (1000 * 60 * 60 * 24);
    if (elapsedDays > 7) return false;
    const hasActiveReturn = returns.some(
      (r) => r.ma_don_hang === order.ma_don_hang && r.trang_thai_yeu_cau !== 'TU_CHOI'
    );
    return !hasActiveReturn;
  };

  // Danh sách đơn hàng sau khi áp dụng bộ lọc trạng thái
  const filteredOrders = orders.filter(
    (o) => orderFilter === 'ALL' || o.trang_thai_don_hang === orderFilter
  );

  // Cấu hình 5 tab điều hướng bên trái trang tài khoản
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
        {/* Thanh điều hướng bên trái (thông tin tóm tắt + menu 5 tab) */}
        <aside className="rounded-lg border border-neutral-200 bg-white p-4 lg:col-span-3">
          <div className="flex items-center gap-3 border-b border-neutral-200 pb-3.5">
            {user.anh_dai_dien ? (
              <img
                src={user.anh_dai_dien.startsWith('data:') ? user.anh_dai_dien : resolveAssetUrl(user.anh_dai_dien)}
                alt={user.ho_ten}
                onError={handleImgError}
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

        {/* Khu vực hiển thị nội dung chính theo tab */}
        <section className="min-w-0 lg:col-span-9">
          {/* Tab 1: Hồ sơ cá nhân, thẻ thành viên & đổi mật khẩu */}
          {tab === 'profile' && (
            <div className="space-y-5">
              {/* Thẻ thành viên 4 hạng & thanh tiến độ chi tiêu */}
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
                  <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs text-neutral-300">
                    <span>
                      Tổng chi tiêu: <strong className="font-mono text-white">{formatVnd(totalSpend)}</strong>
                    </span>
                    {nextTier.code !== user.hang_thanh_vien && (
                      <span>
                        Còn{' '}
                        <strong className="font-mono text-brand-orange">
                          {formatVnd(Math.max(0, nextTier.minSpend - totalSpend))}
                        </strong>{' '}
                        lên {nextTier.label}
                      </span>
                    )}
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-800">
                    <div className="h-full bg-brand-orange" style={{ width: `${progressPct}%` }} />
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-center font-mono text-[11px] sm:grid-cols-4">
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

              {/* Edit Profile: Họ, Tên, Ngày sinh, SĐT (OTP khi đổi), Ảnh đại diện */}
              <form
                onSubmit={handleSaveProfile}
                className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs"
              >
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
                      onError={handleImgError}
                      className="h-16 w-16 rounded-full border-2 border-brand-orange object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-brand-navy bg-brand-navy font-mono text-lg font-black text-brand-orange">
                      {(profileForm.ten || user.ho_ten || 'U').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="font-bold text-brand-navy">Ảnh đại diện</div>
                    <div className="text-[11px] text-neutral-500">Hỗ trợ JPG, PNG, WebP (tối đa 10MB)</div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-brand-navy px-3 py-1.5 font-bold text-white transition hover:bg-brand-orange">
                        <Camera className="h-3.5 w-3.5" />
                        <span>{busyKey === 'avatar' ? 'Đang tải...' : 'Chọn ảnh đại diện'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleAvatarUpload}
                          disabled={busyKey === 'avatar'}
                          className="hidden"
                        />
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
                      placeholder="VD: Nguyễn Văn (tùy chọn)"
                      value={profileForm.ho}
                      onChange={(e) => setProfileForm({ ...profileForm, ho: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Tên *</label>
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
                    <label className="mb-1 block font-bold text-neutral-700">
                      Số điện thoại{' '}
                      <span className="font-normal text-neutral-500">
                        (thay đổi SĐT bắt buộc xác thực OTP 6 số qua Email)
                      </span>
                    </label>
                    <input
                      value={profileForm.so_dien_thoai}
                      onChange={(e) => setProfileForm({ ...profileForm, so_dien_thoai: e.target.value })}
                      placeholder="09xxxxxxxx"
                      className="w-full rounded border border-neutral-300 px-3 py-2 focus:border-brand-navy focus:outline-none"
                    />
                  </div>

                  {isPhoneChanged && (
                    <div className="sm:col-span-2 space-y-2 rounded border border-brand-orange/50 bg-brand-orangeSoft p-3">
                      <div className="font-bold text-brand-navy">
                        Xác thực OTP đổi số điện thoại (DOI_THONG_TIN)
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          required
                          placeholder="Nhập mã OTP 6 số..."
                          value={phoneOtpCode}
                          onChange={(e) => setPhoneOtpCode(e.target.value.replace(/\D/g, ''))}
                          className="w-44 rounded border border-neutral-300 bg-white px-3 py-1.5 font-mono"
                        />
                        <button
                          type="button"
                          disabled={busyKey === 'phone-otp'}
                          onClick={handleRequestPhoneOtp}
                          className="rounded bg-brand-navy px-3 py-1.5 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                        >
                          {busyKey === 'phone-otp'
                            ? 'Đang gửi...'
                            : phoneOtpSent
                              ? 'Gửi lại OTP'
                              : 'Gửi OTP về Email'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-neutral-500">
                    Email đăng nhập: <strong className="font-mono text-brand-navy">{user.email}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={busyKey === 'save-profile'}
                    className="rounded bg-brand-navy px-5 py-2 font-bold text-white transition hover:bg-brand-orange disabled:opacity-50"
                  >
                    {busyKey === 'save-profile' ? 'Đang lưu...' : 'Lưu thông tin cá nhân'}
                  </button>
                </div>
              </form>

              {/* Change Password (Direct form per Spec 2.2.2) */}
              <form
                onSubmit={handleChangePassword}
                className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs"
              >
                <div className="border-b border-neutral-200 pb-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-black uppercase text-brand-navy">
                    <Lock className="h-4 w-4 text-brand-orange" /> Đổi mật khẩu tài khoản
                  </h2>
                  <p className="mt-0.5 text-[11px] text-neutral-500">
                    Sau khi đổi mật khẩu, hệ thống sẽ tự động thu hồi tất cả phiên đăng nhập cũ để bảo vệ tài khoản.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Mật khẩu hiện tại *</label>
                    <input
                      type="password"
                      required
                      value={pwForm.mat_khau_cu}
                      onChange={(e) => setPwForm({ ...pwForm, mat_khau_cu: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Mật khẩu mới (≥ 6 ký tự) *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={pwForm.mat_khau_moi}
                      onChange={(e) => setPwForm({ ...pwForm, mat_khau_moi: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-neutral-700">Nhập lại mật khẩu mới *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={pwForm.xac_nhan_mat_khau}
                      onChange={(e) => setPwForm({ ...pwForm, xac_nhan_mat_khau: e.target.value })}
                      className="w-full rounded border border-neutral-300 px-3 py-2"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busyKey === 'change-pw'}
                  className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                >
                  {busyKey === 'change-pw' ? 'Đang cập nhật...' : 'Xác nhận đổi mật khẩu'}
                </button>
              </form>
            </div>
          )}

          {/* Tab 2: Sổ địa chỉ giao hàng 2 cấp */}
          {tab === 'addresses' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
                <h2 className="text-sm font-black uppercase text-brand-navy">
                  Sổ địa chỉ giao hàng (2 cấp: Phường/Xã – Tỉnh/Thành phố)
                </h2>
                <button
                  type="button"
                  onClick={() => (showAddrForm ? setShowAddrForm(false) : openAddAddress())}
                  className="rounded bg-brand-navy px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-orange"
                >
                  {showAddrForm ? 'Đóng form' : '+ Thêm địa chỉ mới'}
                </button>
              </div>

              {showAddrForm && (
                <form
                  onSubmit={handleSaveAddress}
                  className="space-y-3 rounded border border-neutral-300 bg-neutral-50 p-4 text-xs"
                >
                  <div className="font-bold text-brand-navy">
                    {editingAddrId ? 'Chỉnh sửa địa chỉ giao hàng' : 'Thêm địa chỉ giao hàng mới'}
                  </div>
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
                    <input
                      type="number"
                      placeholder="Mã Quận GHN (tùy chọn, VD: 1442)"
                      value={addrForm.ma_quan_ghn}
                      onChange={(e) => setAddrForm({ ...addrForm, ma_quan_ghn: e.target.value })}
                      className="rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
                    />
                    <input
                      placeholder="Mã Phường GHN (tùy chọn, VD: 21211)"
                      value={addrForm.ma_phuong_ghn}
                      onChange={(e) => setAddrForm({ ...addrForm, ma_phuong_ghn: e.target.value })}
                      className="rounded border border-neutral-300 bg-white px-3 py-2 font-mono"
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
                    <button
                      type="submit"
                      disabled={busyKey === 'save-addr'}
                      className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                    >
                      {busyKey === 'save-addr' ? 'Đang lưu...' : editingAddrId ? 'Cập nhật địa chỉ' : 'Lưu địa chỉ'}
                    </button>
                  </div>
                </form>
              )}

              {loading ? (
                <div className="h-32 animate-pulse rounded bg-neutral-100" />
              ) : addresses.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-xs text-neutral-500">
                  Chưa có địa chỉ nào trong sổ địa chỉ.
                </div>
              ) : (
                <div className="space-y-3">
                  {addresses.map((a) => (
                    <div
                      key={a.ma_dia_chi}
                      className={`flex flex-wrap items-start justify-between gap-3 rounded border p-4 text-xs ${
                        a.la_dia_chi_mac_dinh ? 'border-brand-navy bg-neutral-50' : 'border-neutral-200'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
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
                      <div className="flex flex-wrap gap-2">
                        {!a.la_dia_chi_mac_dinh && (
                          <button
                            type="button"
                            disabled={busyKey === `def-${a.ma_dia_chi}`}
                            onClick={() => handleSetDefaultAddr(a.ma_dia_chi)}
                            className="rounded border border-neutral-300 px-2.5 py-1 font-semibold hover:border-brand-navy disabled:opacity-40"
                          >
                            Đặt mặc định
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditAddress(a)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 px-2.5 py-1 font-semibold text-brand-navy hover:border-brand-orange hover:text-brand-orange"
                        >
                          <Pencil className="h-3 w-3" /> Sửa
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `del-${a.ma_dia_chi}`}
                          onClick={() => handleDeleteAddr(a.ma_dia_chi)}
                          className="rounded border border-neutral-200 px-2.5 py-1 text-neutral-500 hover:border-red-500 hover:text-red-600 disabled:opacity-40"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Danh sách đơn hàng & các thao tác theo trạng thái */}
          {tab === 'orders' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
              <div className="border-b border-neutral-200 pb-3">
                <h2 className="text-sm font-black uppercase text-brand-navy">Đơn hàng của tôi</h2>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {[
                    'ALL',
                    'CHO_THANH_TOAN',
                    'CHO_XAC_NHAN',
                    'DA_XAC_NHAN',
                    'DA_DAT_COC',
                    'CHO_TAT_TOAN',
                    'DANG_DONG_GOI',
                    'DANG_GIAO',
                    'HOAN_THANH',
                    'DA_HUY',
                  ].map((k) => (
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

              {loading ? (
                <div className="h-40 animate-pulse rounded bg-neutral-100" />
              ) : (
                <div className="space-y-3">
                  {filteredOrders.length === 0 ? (
                    <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-xs text-neutral-500">
                      Chưa có đơn hàng nào ở trạng thái này.
                    </div>
                  ) : (
                    filteredOrders.map((o) => {
                      const expanded = expandedOrder === o.ma_don_hang;
                      const timeline = Array.isArray(o.lich_su_trang_thai) ? o.lich_su_trang_thai : [];
                      const allowReturn = canRequestReturn(o);
                      return (
                        <article
                          key={o.ma_don_hang}
                          className="overflow-hidden rounded-md border border-neutral-200 text-xs"
                        >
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
                            {o.trang_thai_don_hang === 'CHO_TAT_TOAN' && o.han_tat_toan_pre_order && (
                              <div className="rounded border border-brand-orange/50 bg-brand-orangeSoft px-3 py-2 font-semibold text-brand-navy">
                                Hàng Pre-order đã về kho! Hạn chót tất toán 7 ngày:{' '}
                                <strong className="font-mono text-red-600">
                                  {formatDateTime(o.han_tat_toan_pre_order)}
                                </strong>
                              </div>
                            )}

                            {(o.chi_tiet || []).map((it) => (
                              <div key={it.ma_chi_tiet_don} className="flex items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                  <img
                                    src={resolveAssetUrl(it.anh_chinh)}
                                    alt={it.ten_san_pham}
                                    onError={handleImgError}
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
                                Tổng:{' '}
                                <strong className="font-mono text-sm text-red-600">
                                  {formatVnd(o.tong_thanh_toan)}
                                </strong>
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

                                {o.trang_thai_don_hang === 'CHO_THANH_TOAN' &&
                                  o.phuong_thuc_thanh_toan === 'MOMO' && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `retry-${o.ma_don_hang}`}
                                      onClick={() => handleRetryPayment(o.ma_don_hang)}
                                      className="rounded bg-brand-orange px-3 py-1.5 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                                    >
                                      {busyKey === `retry-${o.ma_don_hang}` ? 'Đang mở...' : 'Thanh toán lại MoMo'}
                                    </button>
                                  )}

                                {o.trang_thai_don_hang === 'CHO_TAT_TOAN' && (
                                  <button
                                    type="button"
                                    disabled={busyKey === `settle-${o.ma_don_hang}`}
                                    onClick={() => handleSettleOrder(o.ma_don_hang)}
                                    className="rounded bg-brand-orange px-3 py-1.5 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                                  >
                                    {busyKey === `settle-${o.ma_don_hang}`
                                      ? 'Đang tạo link...'
                                      : `Tất toán qua MoMo (${formatVnd(o.tien_con_lai_phai_tra)})`}
                                  </button>
                                )}

                                {['CHO_THANH_TOAN', 'CHO_XAC_NHAN'].includes(o.trang_thai_don_hang) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCancelTargetOrder(o);
                                      setCancelReason('Thay đổi nhu cầu mua hàng');
                                    }}
                                    className="rounded border border-red-300 bg-red-50 px-2.5 py-1.5 font-bold text-red-700 hover:bg-red-100"
                                  >
                                    Hủy đơn
                                  </button>
                                )}

                                {allowReturn && (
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
                                      <div className="font-mono text-[11px] text-neutral-500">
                                        {formatDateTime(st.at)}
                                      </div>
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
              )}
            </div>
          )}

          {/* Tab 4: Danh sách phiếu yêu cầu đổi trả & bảo hành */}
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
                    <div className="grid grid-cols-1 gap-2 text-neutral-700 sm:grid-cols-2">
                      <div>
                        Lý do: <strong>{RETURN_REASON_LABELS[r.ly_do_doi_tra] || r.ly_do_doi_tra}</strong>
                      </div>
                      <div>
                        Nguyện vọng: <strong>{RETURN_WISH_LABELS[r.nguyen_vong] || r.nguyen_vong}</strong>
                      </div>
                      <div>
                        Kiểm định:{' '}
                        <strong className="font-mono">
                          {!r.ket_qua_kiem_dinh || r.ket_qua_kiem_dinh === 'CHO_KIEM_TRA'
                            ? 'Đang chờ Staff kiểm định'
                            : r.ket_qua_kiem_dinh}
                        </strong>
                      </div>
                      <div>
                        Số tiền hoàn: <strong className="font-mono text-red-600">{formatVnd(r.so_tien_hoan)}</strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px]">
                      {r.link_video_unboxing && (
                        <a
                          href={resolveAssetUrl(r.link_video_unboxing)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-brand-orange underline"
                        >
                          Xem Video Unboxing →
                        </a>
                      )}
                      {splitMediaUrls(r.link_anh_part_loi).map((imgUrl, idx) => (
                        <a
                          key={idx}
                          href={resolveAssetUrl(imgUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-brand-navy underline"
                        >
                          Ảnh part lỗi #{idx + 1} →
                        </a>
                      ))}
                    </div>
                    {r.ghi_chu_admin && (
                      <div className="rounded bg-neutral-50 p-2 text-neutral-600">Ghi chú: {r.ghi_chu_admin}</div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}

          {/* Tab 5: Danh sách sản phẩm đủ điều kiện đánh giá */}
          {tab === 'reviews' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <div className="border-b border-neutral-200 pb-2">
                <h2 className="text-sm font-black uppercase text-brand-navy">
                  Sản phẩm đủ điều kiện đánh giá ({eligibleReviews.length})
                </h2>
                <p className="mt-0.5 text-[11px] text-neutral-500">
                  Mỗi sản phẩm thuộc đơn hàng Hoàn thành chỉ đánh giá duy nhất 1 lần và hiển thị sau khi Admin kiểm duyệt.
                </p>
              </div>
              {eligibleReviews.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-neutral-500">
                  Không còn sản phẩm nào chờ đánh giá.
                </div>
              ) : (
                eligibleReviews.map((item) => {
                  const draft = reviewDrafts[item.ma_chi_tiet_don] || {
                    so_sao: 5,
                    noi_dung_nhan_xet: '',
                    link_anh_thanh_pham: '',
                  };
                  return (
                    <div
                      key={item.ma_chi_tiet_don}
                      className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4"
                    >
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
                              <Star
                                className={`h-4 w-4 ${
                                  s <= draft.so_sao ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'
                                }`}
                              />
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
                          placeholder="Link ảnh thành phẩm đã lắp hoặc tải ảnh lên..."
                          value={draft.link_anh_thanh_pham}
                          onChange={(e) =>
                            setReviewDrafts((prev) => ({
                              ...prev,
                              [item.ma_chi_tiet_don]: { ...draft, link_anh_thanh_pham: e.target.value },
                            }))
                          }
                          className="min-w-[200px] flex-1 rounded border border-neutral-300 bg-white px-3 py-1.5"
                        />
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-neutral-300 bg-white px-3 py-1.5 font-semibold text-brand-navy hover:border-brand-navy">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{busyKey === `rev-img-${item.ma_chi_tiet_don}` ? 'Đang tải...' : 'Tải ảnh'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => handleUploadReviewImage(item.ma_chi_tiet_don, e.target.files?.[0])}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyKey === `rev-${item.ma_chi_tiet_don}`}
                          onClick={() => handleSubmitReview(item.ma_chi_tiet_don)}
                          className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                        >
                          {busyKey === `rev-${item.ma_chi_tiet_don}` ? 'Đang gửi...' : 'Gửi đánh giá'}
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

      {/* Modal xác nhận hủy đơn hàng */}
      {cancelTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => e.target === e.currentTarget && setCancelTargetOrder(null)}
        >
          <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white shadow-2xl">
            <div className="border-b border-neutral-200 px-5 py-3.5">
              <div className="font-mono text-xs font-bold text-red-600">XÁC NHẬN HỦY ĐƠN HÀNG</div>
              <h3 className="text-sm font-black text-brand-navy">Đơn {cancelTargetOrder.ma_hien_thi}</h3>
            </div>
            <form onSubmit={handleConfirmCancelOrder} className="space-y-3 p-5 text-xs">
              <p className="text-neutral-600">
                Hệ thống sẽ tự động hoàn tồn kho khả dụng / slot Pre-order, hoàn lại lượt dùng mã giảm giá và hoàn tiền MoMo (nếu đã thanh toán).
              </p>
              <div>
                <label className="mb-1 block font-bold">Lý do hủy đơn</label>
                <input
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full rounded border border-neutral-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTargetOrder(null)}
                  className="rounded border border-neutral-300 px-4 py-2"
                >
                  Giữ lại đơn
                </button>
                <button
                  type="submit"
                  disabled={busyKey === `cancel-${cancelTargetOrder.ma_don_hang}`}
                  className="rounded bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busyKey === `cancel-${cancelTargetOrder.ma_don_hang}` ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal tạo yêu cầu đổi trả (hỗ trợ tải tệp trực tiếp hoặc dán URL) */}
      {returnTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => e.target === e.currentTarget && setReturnTargetOrder(null)}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-neutral-200 bg-white shadow-2xl">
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
            <form onSubmit={handleSubmitReturn} className="space-y-3.5 p-5 text-xs">
              <div>
                <label className="mb-1 block font-bold">Lý do đổi trả *</label>
                <select
                  value={returnForm.ly_do_doi_tra}
                  onChange={(e) => setReturnForm({ ...returnForm, ly_do_doi_tra: e.target.value })}
                  className="w-full rounded border border-neutral-300 bg-white px-3 py-2"
                >
                  {Object.entries(RETURN_REASON_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {k} — {lbl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 rounded border border-neutral-200 bg-neutral-50 p-3">
                <label className="block font-bold text-brand-navy">
                  Video Unboxing liền mạch 6 mặt hộp * (MP4/MOV/WEBM ≤ 100MB)
                </label>
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska"
                  onChange={(e) => setReturnVideoFile(e.target.files?.[0] || null)}
                  className="w-full text-[11px]"
                />
                {returnVideoFile && (
                  <div className="font-mono text-[11px] text-emerald-700">Đã chọn tệp: {returnVideoFile.name}</div>
                )}
                <input
                  value={returnForm.link_video_unboxing}
                  onChange={(e) => setReturnForm({ ...returnForm, link_video_unboxing: e.target.value })}
                  placeholder="Hoặc dán link Video (Google Drive / YouTube) nếu không tải tệp..."
                  className="w-full rounded border border-neutral-300 bg-white px-3 py-1.5 font-mono"
                />
              </div>

              <div className="space-y-1.5 rounded border border-neutral-200 bg-neutral-50 p-3">
                <label className="block font-bold text-brand-navy">
                  Ảnh chụp cận cảnh part lỗi * (tối đa 3 ảnh JPG/PNG/WEBP)
                </label>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => setReturnImageFiles(Array.from(e.target.files || []).slice(0, 3))}
                  className="w-full text-[11px]"
                />
                {returnImageFiles.length > 0 && (
                  <div className="font-mono text-[11px] text-emerald-700">
                    Đã chọn {returnImageFiles.length} ảnh: {returnImageFiles.map((f) => f.name).join(', ')}
                  </div>
                )}
                <input
                  value={returnForm.link_anh_part_loi}
                  onChange={(e) => setReturnForm({ ...returnForm, link_anh_part_loi: e.target.value })}
                  placeholder="Hoặc dán link ảnh part lỗi (cách nhau dấu phẩy)..."
                  className="w-full rounded border border-neutral-300 bg-white px-3 py-1.5 font-mono"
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
                    <option key={k} value={k}>
                      {k} — {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReturnTargetOrder(null)}
                  className="rounded border border-neutral-300 px-4 py-2"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'submit-return'}
                  className="rounded bg-brand-navy px-4 py-2 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                >
                  {busyKey === 'submit-return' ? 'Đang gửi hồ sơ...' : 'Gửi yêu cầu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
