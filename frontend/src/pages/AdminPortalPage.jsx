/**
 * @fileoverview Trang Cổng Quản trị viên (/admin) của Nhựa Store.
 * Chỉ dành cho tài khoản vai trò QUAN_TRI_VIEN, gồm 5 tab quản trị chính:
 * 1. Dashboard & Báo cáo: KPI tổng quan, biểu đồ doanh thu 30 ngày, phân bố doanh số 4 hạng, tỷ lệ hủy/đổi trả, tồn kho thấp, xuất Excel/PDF.
 * 2. Sản phẩm & Flash Sale: CRUD sản phẩm, quản lý thư viện 4 nhóm ảnh (modal), bật/tắt Flash Sale và cập nhật tiến độ Pre-order.
 * 3. Danh mục, Hãng & Coupon: CRUD mã giảm giá/voucher, danh mục cha-con và thương hiệu.
 * 4. Duyệt Đổi trả & Hoàn tiền MoMo: Phê duyệt đổi kit mới, hoàn tiền MoMo hoặc từ chối sau khi Staff kiểm định.
 * 5. Tài khoản RBAC & Đánh giá: Tạo tài khoản nội bộ, đổi vai trò, khóa/mở khóa, chỉnh điểm/hạng thành viên và kiểm duyệt đánh giá sản phẩm.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Image as ImageIcon, Pencil, Trash2, Upload } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  formatVnd,
  formatDate,
  getEffectivePrice,
  handleImgError,
  resolveAssetUrl,
  splitMediaUrls,
  toLocalDateTimeInput,
  IMAGE_GROUP_LABELS,
} from '../utils/format';

/** Bảng màu Tailwind đại diện cho từng hạng thành viên trên biểu đồ doanh số. */
const TIER_COLORS = {
  NEWBIE: 'bg-neutral-500',
  ME_NHUA: 'bg-blue-600',
  NGHIEN_NHUA: 'bg-brand-orange',
  TRUM_NHUA: 'bg-emerald-600',
};

/** Giá trị khởi tạo mặc định cho biểu mẫu tạo/sửa sản phẩm. */
const EMPTY_PROD_FORM = {
  ten_san_pham: '',
  duong_dan_slug: '',
  dong_san_pham: '',
  ma_thuong_hieu: '',
  ma_danh_muc: '',
  gia_niem_yet: 500000,
  gia_khuyen_mai: 450000,
  so_luong_ton_kho: 10,
  ti_le_scale: '1/144',
  cap_do_grade: '',
  do_kho: 'TRUNG_BINH',
  chieu_cao_cm: '',
  chat_lieu_nhua: 'PS, ABS, PE',
  phu_kien_kem_theo: '',
  mo_ta_chi_tiet: '',
  la_pre_order: false,
  tien_coc_pre_order: 0,
  ty_le_coc_pre_order: 30,
  so_slot_pre_order: 0,
  ngay_phat_hanh_du_kien: '',
};

/**
 * Component trang Cổng Quản trị viên (/admin).
 * Cung cấp toàn bộ giao diện giám sát kinh doanh và quản trị dữ liệu hệ thống.
 *
 * @returns {JSX.Element} Giao diện Cổng Admin hoặc màn hình yêu cầu đăng nhập tài khoản QUAN_TRI_VIEN.
 */
export default function AdminPortalPage() {
  const { isAdmin, user } = useAuth();
  const { showToast } = useCart();

  // Trạng thái điều hướng tab, tải dữ liệu và khóa nút khi gọi API
  const [tab, setTab] = useState('dashboard'); // dashboard | products | catalog | returns | users
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');

  // Dữ liệu quản trị chính tải từ backend
  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [productSearch, setProductSearch] = useState('');
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [returns, setReturns] = useState([]);
  const [returnAdminNotes, setReturnAdminNotes] = useState({});
  const [users, setUsers] = useState([]);
  const [reviews, setReviews] = useState([]);

  // Trạng thái form thêm / chỉnh sửa sản phẩm
  const [showProdForm, setShowProdForm] = useState(false);
  const [editingProdId, setEditingProdId] = useState('');
  const [prodForm, setProdForm] = useState(EMPTY_PROD_FORM);

  // Trạng thái modal quản lý thư viện 4 nhóm ảnh sản phẩm
  const [imgModalProd, setImgModalProd] = useState(null);
  const [prodImages, setProdImages] = useState([]);
  const [newImgForm, setNewImgForm] = useState({
    duong_dan_anh: '',
    loai_hinh_anh: 'ANH_MO_HINH',
    la_anh_chinh: false,
  });

  // Trạng thái form cấu hình Flash Sale cho sản phẩm được chọn
  const [flashTarget, setFlashTarget] = useState(null);
  const [flashForm, setFlashForm] = useState({
    gia_flash_sale: '',
    flash_sale_bat_dau: '',
    flash_sale_ket_thuc: '',
    flash_sale_so_luong: 10,
  });

  // Trạng thái form CRUD Danh mục, Thương hiệu và Mã giảm giá (Coupon)
  const [catForm, setCatForm] = useState({ ten_danh_muc: '', duong_dan_slug: '', ma_danh_muc_cha: '' });
  const [editingCatId, setEditingCatId] = useState('');
  const [brandForm, setBrandForm] = useState({ ten_thuong_hieu: '', quoc_gia: 'Nhật Bản', logo_url: '' });
  const [editingBrandId, setEditingBrandId] = useState('');
  const [couponForm, setCouponForm] = useState({
    ma_code: '',
    loai_giam_gia: 'PHAN_TRAM',
    gia_tri_giam: 10,
    don_hang_toi_thieu: 300000,
    hang_ap_dung: 'TAT_CA',
    so_luong_con_lai: 100,
    ngay_het_han: '2027-12-31',
  });
  const [editingCouponId, setEditingCouponId] = useState('');

  // Trạng thái form tạo nhân viên nội bộ và chỉnh sửa điểm/hạng thành viên
  const [staffForm, setStaffForm] = useState({
    ho_ten: '',
    email: '',
    so_dien_thoai: '',
    mat_khau: '',
    vai_tro: 'NHAN_VIEN',
  });
  const [loyaltyEditId, setLoyaltyEditId] = useState('');
  const [loyaltyForm, setLoyaltyForm] = useState({ diem_tich_luy: 0, hang_thanh_vien: 'NEWBIE' });

  /**
   * Tải đồng thời toàn bộ dữ liệu quản trị cho 5 tab:
   * dashboard KPI, sản phẩm, danh mục, thương hiệu, mã giảm giá, đổi trả, tài khoản người dùng và đánh giá.
   */
  const loadAll = async () => {
    setLoading(true);
    try {
      // Gọi song song các endpoint quản trị; từng nhánh bắt lỗi riêng để không chặn hiển thị các tab khác
      const [dRes, pRes, catRes, brRes, cRes, rRes, uRes, rvRes] = await Promise.all([
        api.get('/admin/dashboard').catch(() => ({ data: { data: null } })),
        api.get('/products', { params: { limit: 200 } }).catch(() => ({ data: { data: { items: [] } } })),
        api.get('/catalog/categories').catch(() => ({ data: { data: [] } })),
        api.get('/catalog/brands').catch(() => ({ data: { data: [] } })),
        api.get('/admin/coupons').catch(() => ({ data: { data: [] } })),
        api.get('/staff/returns').catch(() => ({ data: { data: [] } })),
        api.get('/admin/users').catch(() => ({ data: { data: [] } })),
        api.get('/admin/reviews').catch(() => ({ data: { data: [] } })),
      ]);
      const catList = catRes.data?.data || [];
      const brList = brRes.data?.data || [];
      setDashboard(dRes.data?.data || null);
      setProducts(pRes.data?.data?.items || []);
      setCategories(catList);
      setBrands(brList);
      setCoupons(cRes.data?.data || []);
      setReturns(rRes.data?.data || []);
      setUsers(uRes.data?.data || []);
      setReviews(rvRes.data?.data || []);

      // Gán sẵn thương hiệu và danh mục mặc định cho form sản phẩm nếu chưa được chọn
      if (brList.length && !prodForm.ma_thuong_hieu) {
        setProdForm((f) => ({
          ...f,
          ma_thuong_hieu: brList[0]?.ma_thuong_hieu || '',
          ma_danh_muc: catList[1]?.ma_danh_muc || catList[0]?.ma_danh_muc || '',
        }));
      }
    } finally {
      setLoading(false);
    }
  };

  /**
   * Tự động tải toàn bộ dữ liệu quản trị khi xác nhận người dùng có quyền QUAN_TRI_VIEN.
   */
  useEffect(() => {
    if (isAdmin) loadAll();
  }, [isAdmin]);

  // Chặn truy cập nếu không phải tài khoản QUAN_TRI_VIEN
  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center">
          <h1 className="text-lg font-black text-brand-navy">Cổng Quản trị viên (/admin)</h1>
          <p className="mt-2 text-xs text-neutral-600">
            Khu vực này chỉ dành cho tài khoản <code>QUAN_TRI_VIEN</code> (mẫu seed:{' '}
            <code>admin@nhuastore.vn</code>).
          </p>
          <Link
            to="/dang-nhap?redirect=/admin"
            className="mt-4 inline-block rounded bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-orange"
          >
            Đăng nhập Admin
          </Link>
        </div>
      </main>
    );
  }

  /**
   * Chuyển đổi chuỗi tiếng Việt thành slug URL không dấu, viết thường, ngăn cách bằng dấu gạch ngang.
   *
   * @param {string} str - Chuỗi đầu vào (tên sản phẩm hoặc tên danh mục).
   * @returns {string} Chuỗi slug chuẩn hóa dùng cho URL.
   */
  const slugify = (str) =>
    String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

  /**
   * Tải về báo cáo kinh doanh tổng hợp từ backend dưới dạng tệp Excel (.xlsx) hoặc PDF (.pdf).
   *
   * @param {'excel'|'pdf'} format - Định dạng báo cáo cần xuất.
   */
  const handleExport = async (format) => {
    setBusyKey(`export-${format}`);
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
    } finally {
      setBusyKey('');
    }
  };

  // --- QUẢN LÝ SẢN PHẨM ---

  /**
   * Mở form thêm sản phẩm mới với các giá trị mặc định và thương hiệu/danh mục đầu tiên.
   */
  const openCreateProduct = () => {
    setEditingProdId('');
    setProdForm({
      ...EMPTY_PROD_FORM,
      ma_thuong_hieu: brands[0]?.ma_thuong_hieu || '',
      ma_danh_muc: categories[1]?.ma_danh_muc || categories[0]?.ma_danh_muc || '',
    });
    setShowProdForm(true);
  };

  /**
   * Nạp thông tin một sản phẩm hiện có lên form để chỉnh sửa và cuộn lên đầu trang.
   *
   * @param {object} p - Đối tượng sản phẩm cần chỉnh sửa.
   */
  const openEditProduct = (p) => {
    setEditingProdId(p.ma_san_pham);
    setProdForm({
      ten_san_pham: p.ten_san_pham || '',
      duong_dan_slug: p.duong_dan_slug || '',
      dong_san_pham: p.dong_san_pham || '',
      ma_thuong_hieu: p.ma_thuong_hieu || '',
      ma_danh_muc: p.ma_danh_muc || '',
      gia_niem_yet: Number(p.gia_niem_yet || 0),
      gia_khuyen_mai: Number(p.gia_khuyen_mai || 0),
      so_luong_ton_kho: Number(p.so_luong_ton_kho || 0),
      ti_le_scale: p.ti_le_scale || '',
      cap_do_grade: p.cap_do_grade || '',
      do_kho: p.do_kho || 'TRUNG_BINH',
      chieu_cao_cm: p.chieu_cao_cm || '',
      chat_lieu_nhua: p.chat_lieu_nhua || 'PS, ABS, PE',
      phu_kien_kem_theo: p.phu_kien_kem_theo || '',
      mo_ta_chi_tiet: p.mo_ta_chi_tiet || '',
      la_pre_order: Boolean(p.la_pre_order),
      tien_coc_pre_order: Number(p.tien_coc_pre_order || 0),
      ty_le_coc_pre_order: Number(p.ty_le_coc_pre_order || 30),
      so_slot_pre_order: Number(p.so_slot_pre_order || 0),
      ngay_phat_hanh_du_kien: p.ngay_phat_hanh_du_kien ? String(p.ngay_phat_hanh_du_kien).slice(0, 10) : '',
    });
    setShowProdForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /**
   * Lưu sản phẩm mới hoặc cập nhật sản phẩm đang chỉnh sửa lên backend.
   * Tự động sinh slug từ tên sản phẩm nếu để trống và chuẩn hóa các trường tùy chọn sang null.
   *
   * @param {React.FormEvent} e - Sự kiện submit form sản phẩm.
   */
  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setBusyKey('save-prod');
    try {
      const slug = prodForm.duong_dan_slug.trim() || slugify(prodForm.ten_san_pham);
      const payload = {
        ...prodForm,
        duong_dan_slug: slug,
        cap_do_grade: prodForm.cap_do_grade.trim() || null,
        chieu_cao_cm: prodForm.chieu_cao_cm ? Number(prodForm.chieu_cao_cm) : null,
        ngay_phat_hanh_du_kien: prodForm.ngay_phat_hanh_du_kien || null,
      };
      if (editingProdId) {
        await api.put(`/admin/products/${editingProdId}`, payload);
        showToast('Đã cập nhật thông tin sản phẩm thành công!');
      } else {
        await api.post('/admin/products', payload);
        showToast('Đã thêm sản phẩm mới thành công!');
      }
      setShowProdForm(false);
      setEditingProdId('');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu sản phẩm');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa mềm một sản phẩm khỏi cửa hàng sau khi xác nhận với quản trị viên.
   *
   * @param {string} id - Mã sản phẩm cần xóa mềm.
   * @param {string} name - Tên sản phẩm hiển thị trong hộp thoại xác nhận.
   */
  const handleSoftDeleteProduct = async (id, name) => {
    if (!window.confirm(`Xác nhận xóa mềm sản phẩm "${name}"?`)) return;
    setBusyKey(`del-prod-${id}`);
    try {
      await api.delete(`/admin/products/${id}`);
      showToast(`Đã xóa mềm sản phẩm: ${name}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa sản phẩm');
    } finally {
      setBusyKey('');
    }
  };

  // --- QUẢN LÝ THƯ VIỆN 4 NHÓM ẢNH SẢN PHẨM ---

  /**
   * Mở modal quản lý thư viện 4 nhóm ảnh cho sản phẩm và tải danh sách ảnh hiện tại của sản phẩm đó.
   *
   * @param {object} p - Đối tượng sản phẩm cần quản lý ảnh.
   */
  const openImageManager = async (p) => {
    setImgModalProd(p);
    setNewImgForm({ duong_dan_anh: '', loai_hinh_anh: 'ANH_MO_HINH', la_anh_chinh: false });
    try {
      const res = await api.get(`/admin/products/${p.ma_san_pham}/images`);
      setProdImages(res.data?.data || []);
    } catch {
      setProdImages([]);
    }
  };

  /**
   * Tải tệp ảnh sản phẩm lên server và gán URL vào form thêm ảnh trong modal.
   *
   * @param {File|undefined} file - Tệp hình ảnh người dùng chọn.
   */
  const handleUploadProductImageFile = async (file) => {
    if (!file) return;
    setBusyKey('upload-prod-img');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/uploads/image', fd);
      if (res.data?.data?.url) {
        setNewImgForm((f) => ({ ...f, duong_dan_anh: res.data.data.url }));
        showToast('Đã tải ảnh lên, bấm "+ Thêm ảnh" để lưu vào thư viện sản phẩm');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tải ảnh lên');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Thêm ảnh mới (theo loại nhóm ảnh và cờ ảnh chính) vào thư viện của sản phẩm đang mở trong modal.
   *
   * @param {React.FormEvent} e - Sự kiện submit form thêm ảnh sản phẩm.
   */
  const handleAddProductImage = async (e) => {
    e.preventDefault();
    if (!imgModalProd || !newImgForm.duong_dan_anh.trim()) return;
    setBusyKey('add-prod-img');
    try {
      await api.post(`/admin/products/${imgModalProd.ma_san_pham}/images`, newImgForm);
      const res = await api.get(`/admin/products/${imgModalProd.ma_san_pham}/images`);
      setProdImages(res.data?.data || []);
      setNewImgForm({ duong_dan_anh: '', loai_hinh_anh: 'ANH_MO_HINH', la_anh_chinh: false });
      showToast('Đã thêm ảnh vào thư viện 4 nhóm!');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể thêm ảnh');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa vĩnh viễn một ảnh khỏi thư viện ảnh của sản phẩm.
   *
   * @param {string} imageId - Mã hình ảnh cần xóa.
   */
  const handleDeleteProductImage = async (imageId) => {
    if (!imgModalProd) return;
    setBusyKey(`del-img-${imageId}`);
    try {
      await api.delete(`/admin/products/images/${imageId}`);
      setProdImages((prev) => prev.filter((im) => im.ma_hinh_anh !== imageId));
      showToast('Đã xóa vĩnh viễn ảnh sản phẩm');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa ảnh');
    } finally {
      setBusyKey('');
    }
  };

  // --- FLASH SALE & TIẾN ĐỘ PRE-ORDER ---

  /**
   * Mở bảng cấu hình Flash Sale cho một sản phẩm, gợi ý sẵn giá giảm 15% và khung thời gian 24 giờ nếu chưa cài đặt.
   *
   * @param {object} p - Đối tượng sản phẩm cần cấu hình Flash Sale.
   */
  const handleOpenFlashSale = (p) => {
    const nowLocal = toLocalDateTimeInput(new Date());
    const endLocal = toLocalDateTimeInput(new Date(Date.now() + 24 * 60 * 60 * 1000));
    setFlashTarget(p);
    setFlashForm({
      gia_flash_sale: p.gia_flash_sale || Math.round(Number(p.gia_khuyen_mai) * 0.85),
      flash_sale_bat_dau: p.flash_sale_bat_dau ? toLocalDateTimeInput(p.flash_sale_bat_dau) : nowLocal,
      flash_sale_ket_thuc: p.flash_sale_ket_thuc ? toLocalDateTimeInput(p.flash_sale_ket_thuc) : endLocal,
      flash_sale_so_luong: p.flash_sale_so_luong || 10,
    });
  };

  /**
   * Lưu cấu hình kích hoạt Flash Sale cho sản phẩm đang chọn (chuyển thời gian địa phương sang ISO UTC).
   *
   * @param {React.FormEvent} e - Sự kiện submit form Flash Sale.
   */
  const handleSaveFlashSale = async (e) => {
    e.preventDefault();
    if (!flashTarget) return;
    setBusyKey('save-fs');
    try {
      await api.patch(`/admin/products/${flashTarget.ma_san_pham}/flash-sale`, {
        gia_flash_sale: Number(flashForm.gia_flash_sale),
        flash_sale_bat_dau: new Date(flashForm.flash_sale_bat_dau).toISOString(),
        flash_sale_ket_thuc: new Date(flashForm.flash_sale_ket_thuc).toISOString(),
        flash_sale_so_luong: Number(flashForm.flash_sale_so_luong),
      });
      showToast(`Đã cập nhật Flash Sale cho ${flashTarget.ten_san_pham}`);
      setFlashTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu Flash Sale');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Tắt chương trình Flash Sale đang áp dụng cho sản phẩm đang chọn bằng cách xóa sạch giá và khung giờ sale.
   */
  const handleDisableFlashSale = async () => {
    if (!flashTarget) return;
    setBusyKey('clear-fs');
    try {
      await api.patch(`/admin/products/${flashTarget.ma_san_pham}/flash-sale`, {
        gia_flash_sale: null,
        flash_sale_bat_dau: null,
        flash_sale_ket_thuc: null,
        flash_sale_so_luong: 0,
      });
      showToast(`Đã tắt Flash Sale cho ${flashTarget.ten_san_pham}`);
      setFlashTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tắt Flash Sale');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Cập nhật tiến độ đợt hàng Pre-order (DAT_NSX -> VAN_CHUYEN -> HANG_VE_KHO).
   * Khi chuyển sang HANG_VE_KHO, yêu cầu xác nhận vì backend sẽ tự chuyển các đơn đã cọc sang CHO_TAT_TOAN và gửi email nhắc tất toán hàng loạt.
   *
   * @param {object} p - Sản phẩm Pre-order cần cập nhật tiến độ.
   * @param {'DAT_NSX'|'VAN_CHUYEN'|'HANG_VE_KHO'} tien_do_pre_order - Trạng thái tiến độ mới.
   */
  const handlePreOrderProgress = async (p, tien_do_pre_order) => {
    if (
      tien_do_pre_order === 'HANG_VE_KHO' &&
      !window.confirm(
        `Chuyển "${p.ten_san_pham}" sang HANG_VE_KHO sẽ tự động chuyển các đơn DA_DAT_COC sang CHO_TAT_TOAN (hạn 7 ngày) và gửi Email nhắc tất toán hàng loạt. Tiếp tục?`
      )
    ) {
      return;
    }
    setBusyKey(`po-${p.ma_san_pham}`);
    try {
      const res = await api.patch(`/admin/products/${p.ma_san_pham}/preorder-progress`, { tien_do_pre_order });
      const count = res.data?.data?.notifiedCount || 0;
      showToast(
        tien_do_pre_order === 'HANG_VE_KHO'
          ? `Đã chuyển HANG_VE_KHO & gửi email nhắc tất toán cho ${count} đơn Pre-order!`
          : `Đã cập nhật tiến độ Pre-order → ${tien_do_pre_order}`
      );
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Cập nhật thất bại');
    } finally {
      setBusyKey('');
    }
  };

  // --- DANH MỤC, THƯƠNG HIỆU & MÃ GIẢM GIÁ (COUPON) ---

  /**
   * Tạo mới hoặc cập nhật danh mục sản phẩm (hỗ trợ danh mục cha - con).
   *
   * @param {React.FormEvent} e - Sự kiện submit form danh mục.
   */
  const handleSaveCategory = async (e) => {
    e.preventDefault();
    setBusyKey('save-cat');
    try {
      const payload = {
        ten_danh_muc: catForm.ten_danh_muc.trim(),
        duong_dan_slug: catForm.duong_dan_slug.trim() || slugify(catForm.ten_danh_muc),
        ma_danh_muc_cha: catForm.ma_danh_muc_cha || null,
      };
      if (editingCatId) {
        await api.put(`/admin/categories/${editingCatId}`, payload);
        showToast('Đã cập nhật danh mục');
      } else {
        await api.post('/admin/categories', payload);
        showToast('Đã tạo danh mục mới');
      }
      setEditingCatId('');
      setCatForm({ ten_danh_muc: '', duong_dan_slug: '', ma_danh_muc_cha: '' });
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu danh mục');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa mềm danh mục sản phẩm sau khi xác nhận.
   *
   * @param {string} id - Mã danh mục cần xóa mềm.
   * @param {string} name - Tên danh mục hiển thị khi xác nhận.
   */
  const handleDeleteCategory = async (id, name) => {
    if (!window.confirm(`Xóa mềm danh mục "${name}"?`)) return;
    try {
      await api.delete(`/admin/categories/${id}`);
      showToast(`Đã xóa mềm danh mục ${name}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa danh mục');
    }
  };

  /**
   * Tạo mới hoặc cập nhật thông tin thương hiệu / nhà sản xuất.
   *
   * @param {React.FormEvent} e - Sự kiện submit form thương hiệu.
   */
  const handleSaveBrand = async (e) => {
    e.preventDefault();
    setBusyKey('save-brand');
    try {
      if (editingBrandId) {
        await api.put(`/admin/brands/${editingBrandId}`, brandForm);
        showToast('Đã cập nhật thương hiệu');
      } else {
        await api.post('/admin/brands', brandForm);
        showToast('Đã tạo thương hiệu mới');
      }
      setEditingBrandId('');
      setBrandForm({ ten_thuong_hieu: '', quoc_gia: 'Nhật Bản', logo_url: '' });
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu thương hiệu');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa mềm một thương hiệu sau khi xác nhận.
   *
   * @param {string} id - Mã thương hiệu cần xóa mềm.
   * @param {string} name - Tên thương hiệu hiển thị khi xác nhận.
   */
  const handleDeleteBrand = async (id, name) => {
    if (!window.confirm(`Xóa mềm thương hiệu "${name}"?`)) return;
    try {
      await api.delete(`/admin/brands/${id}`);
      showToast(`Đã xóa mềm thương hiệu ${name}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa thương hiệu');
    }
  };

  /**
   * Tạo mới hoặc cập nhật mã giảm giá / voucher (theo %, số tiền cố định hoặc freeship).
   *
   * @param {React.FormEvent} e - Sự kiện submit form voucher.
   */
  const handleSaveCoupon = async (e) => {
    e.preventDefault();
    setBusyKey('save-coupon');
    try {
      if (editingCouponId) {
        await api.put(`/admin/coupons/${editingCouponId}`, couponForm);
        showToast('Đã cập nhật mã giảm giá');
      } else {
        await api.post('/admin/coupons', couponForm);
        showToast('Đã tạo mã giảm giá mới');
      }
      setEditingCouponId('');
      setCouponForm({
        ma_code: '',
        loai_giam_gia: 'PHAN_TRAM',
        gia_tri_giam: 10,
        don_hang_toi_thieu: 300000,
        hang_ap_dung: 'TAT_CA',
        so_luong_con_lai: 100,
        ngay_het_han: '2027-12-31',
      });
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu mã giảm giá');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa mềm một mã giảm giá sau khi xác nhận.
   *
   * @param {string} id - Mã định danh voucher cần xóa mềm.
   * @param {string} code - Mã code voucher hiển thị khi xác nhận.
   */
  const handleDeleteCoupon = async (id, code) => {
    if (!window.confirm(`Xóa mềm mã giảm giá "${code}"?`)) return;
    try {
      await api.delete(`/admin/coupons/${id}`);
      showToast(`Đã xóa mềm voucher ${code}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa mã giảm giá');
    }
  };

  // --- ĐỔI TRẢ, TÀI KHOẢN RBAC & KIỂM DUYỆT ĐÁNH GIÁ ---

  /**
   * Phê duyệt quyết định cuối cùng của Admin đối với hồ sơ đổi trả (đổi kit mới, hoàn tiền MoMo hoặc từ chối).
   *
   * @param {string} id - Mã yêu cầu đổi trả.
   * @param {'DA_DUYET_DOI_HANG'|'DA_HOAN_TIEN'|'TU_CHOI'} decision - Quyết định phê duyệt.
   */
  const handleApproveReturn = async (id, decision) => {
    if (!window.confirm(`Xác nhận phê duyệt đổi trả với quyết định: ${decision}?`)) return;
    setBusyKey(`ret-${id}`);
    try {
      await api.patch(`/admin/returns/${id}/approve`, {
        decision,
        ghi_chu_admin: returnAdminNotes[id] || '',
      });
      showToast(`Đã phê duyệt đổi trả: ${decision}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể phê duyệt');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Tạo tài khoản nhân sự nội bộ mới với vai trò NHAN_VIEN hoặc QUAN_TRI_VIEN.
   *
   * @param {React.FormEvent} e - Sự kiện submit form tạo tài khoản nội bộ.
   */
  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setBusyKey('create-staff');
    try {
      await api.post('/admin/users', staffForm);
      setStaffForm({ ho_ten: '', email: '', so_dien_thoai: '', mat_khau: '', vai_tro: 'NHAN_VIEN' });
      showToast('Đã tạo tài khoản nội bộ thành công!');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể tạo tài khoản');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Chuyển đổi trạng thái khóa/mở khóa (TAM_KHOA <-> HOAT_DONG) của một tài khoản người dùng.
   *
   * @param {object} u - Đối tượng người dùng cần thay đổi trạng thái.
   */
  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.trang_thai_tai_khoan === 'TAM_KHOA' ? 'HOAT_DONG' : 'TAM_KHOA';
    setBusyKey(`u-status-${u.ma_nguoi_dung}`);
    try {
      await api.patch(`/admin/users/${u.ma_nguoi_dung}/status`, { trang_thai_tai_khoan: nextStatus });
      showToast(`Đã chuyển ${u.ho_ten} → ${nextStatus}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể đổi trạng thái tài khoản');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Thay đổi vai trò phân quyền RBAC (KHACH_HANG / NHAN_VIEN / QUAN_TRI_VIEN) của người dùng sau khi xác nhận.
   *
   * @param {object} u - Đối tượng người dùng cần đổi vai trò.
   * @param {'KHACH_HANG'|'NHAN_VIEN'|'QUAN_TRI_VIEN'} nextRole - Vai trò mới.
   */
  const handleChangeUserRole = async (u, nextRole) => {
    if (nextRole === u.vai_tro) return;
    if (!window.confirm(`Đổi vai trò của ${u.ho_ten} sang ${nextRole}?`)) return;
    setBusyKey(`u-role-${u.ma_nguoi_dung}`);
    try {
      await api.patch(`/admin/users/${u.ma_nguoi_dung}/status`, { vai_tro: nextRole });
      showToast(`Đã cập nhật vai trò ${u.ho_ten} → ${nextRole}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật vai trò');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Lưu điều chỉnh thủ công điểm tích lũy và hạng thành viên cho một tài khoản khách hàng.
   *
   * @param {string} userId - Mã người dùng cần cập nhật điểm/hạng.
   */
  const handleSaveLoyalty = async (userId) => {
    setBusyKey(`loyalty-${userId}`);
    try {
      await api.patch(`/admin/users/${userId}/loyalty`, {
        diem_tich_luy: Number(loyaltyForm.diem_tich_luy),
        hang_thanh_vien: loyaltyForm.hang_thanh_vien,
      });
      showToast('Đã điều chỉnh điểm thưởng và hạng thành viên!');
      setLoyaltyEditId('');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật điểm/hạng');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Cập nhật trạng thái kiểm duyệt của đánh giá sản phẩm (duyệt hiển thị hoặc ẩn/từ chối).
   *
   * @param {string} id - Mã đánh giá.
   * @param {'DA_DUYET'|'BI_TU_CHOI'} trang_thai_duyet - Trạng thái duyệt mới.
   */
  const handleReviewStatus = async (id, trang_thai_duyet) => {
    setBusyKey(`rev-st-${id}`);
    try {
      await api.patch(`/admin/reviews/${id}/status`, { trang_thai_duyet });
      showToast(`Đã chuyển trạng thái đánh giá → ${trang_thai_duyet}`);
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật đánh giá');
    } finally {
      setBusyKey('');
    }
  };

  /**
   * Xóa vĩnh viễn một đánh giá vi phạm sau khi xác nhận.
   *
   * @param {string} id - Mã đánh giá cần xóa.
   */
  const handleDeleteReview = async (id) => {
    if (!window.confirm('Xác nhận xóa vĩnh viễn đánh giá này?')) return;
    setBusyKey(`rev-del-${id}`);
    try {
      await api.delete(`/admin/reviews/${id}`);
      showToast('Đã xóa đánh giá vi phạm');
      await loadAll();
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa đánh giá');
    } finally {
      setBusyKey('');
    }
  };

  // Trích xuất các chỉ số KPI và giá trị cực đại để tính chiều cao/chiều rộng cột biểu đồ Dashboard
  const kpi = dashboard?.tong_quan || {};
  const lowStock = dashboard?.canh_bao_ton_thap || [];
  const dailyRevenue = dashboard?.doanh_thu_theo_ngay || [];
  const tierSales = dashboard?.doanh_so_theo_hang || [];
  const orderRates = dashboard?.ty_le_don_hang || {};
  const maxDailyRev = Math.max(...dailyRevenue.map((d) => Number(d.doanh_thu || 0)), 1);
  const maxTierRev = Math.max(...tierSales.map((t) => Number(t.doanh_so || 0)), 1);

  // Lọc danh sách sản phẩm theo tên sản phẩm, tên thương hiệu hoặc cấp độ Grade
  const filteredProducts = products.filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(p.ten_san_pham || '').toLowerCase().includes(q) ||
      String(p.ten_thuong_hieu || '').toLowerCase().includes(q) ||
      String(p.cap_do_grade || '').toLowerCase().includes(q)
    );
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Thanh điều hướng bên trái (Cổng Quản trị Admin) */}
        <aside className="rounded-lg border border-neutral-800 bg-brand-navy p-4 text-white lg:col-span-3">
          <div className="border-b border-neutral-800 pb-3">
            <div className="font-mono text-xs font-bold text-brand-orange">CỔNG QUẢN TRỊ ADMIN</div>
            <div className="mt-1 text-sm font-black">{user?.ho_ten}</div>
            <div className="font-mono text-[11px] text-neutral-400">{user?.email}</div>
          </div>
          <nav className="mt-3 flex flex-row gap-1 overflow-x-auto no-scrollbar lg:flex-col">
            {[
              ['dashboard', 'Dashboard & Báo cáo'],
              ['products', `Sản phẩm & Flash Sale (${products.length})`],
              ['catalog', `Danh mục, Hãng & Coupon`],
              ['returns', `Duyệt Đổi trả & MoMo (${returns.length})`],
              ['users', 'Tài khoản RBAC & Đánh giá'],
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

        {/* Nội dung chính theo tab đang chọn */}
        <section className="min-w-0 lg:col-span-9">
          {/* Tab 1: Dashboard KPI, biểu đồ doanh thu & cảnh báo tồn thấp */}
          {tab === 'dashboard' && (
            <div className="space-y-5">
              {/* Khối KPI tổng quan & nút xuất báo cáo Excel/PDF */}
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
                  <h1 className="text-base font-black text-brand-navy">Tổng quan Quản trị Nhựa Store</h1>
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      disabled={busyKey === 'export-excel'}
                      onClick={() => handleExport('excel')}
                      className="rounded border border-brand-navy px-3 py-1.5 font-bold text-brand-navy hover:bg-neutral-100 disabled:opacity-50"
                    >
                      Xuất Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === 'export-pdf'}
                      onClick={() => handleExport('pdf')}
                      className="rounded bg-brand-orange px-3 py-1.5 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                    >
                      Xuất PDF (.pdf)
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Doanh thu hoàn thành</div>
                    <div className="mt-1 font-mono text-lg font-black text-red-600">
                      {formatVnd(kpi.doanh_thu_hoan_thanh)}
                    </div>
                  </div>
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Tổng đơn hàng</div>
                    <div className="mt-1 font-mono text-lg font-black text-brand-navy">{kpi.tong_don_hang || 0}</div>
                  </div>
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Đơn Pre-order</div>
                    <div className="mt-1 font-mono text-lg font-black text-brand-orange">
                      {kpi.tong_don_preorder || 0}
                    </div>
                  </div>
                  <div className="rounded border border-neutral-200 bg-neutral-50 p-3.5">
                    <div className="text-xs text-neutral-500">Đổi trả chờ duyệt</div>
                    <div className="mt-1 font-mono text-lg font-black text-brand-navy">
                      {dashboard?.doi_tra_cho_duyet || 0}
                    </div>
                  </div>
                </div>
              </div>

              {/* Hàng biểu đồ doanh thu 30 ngày và phân bố doanh số 4 hạng thành viên */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5 lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                    <h2 className="text-xs font-black uppercase tracking-wider text-brand-navy">
                      Biểu đồ Doanh thu (30 ngày gần nhất)
                    </h2>
                    <span className="font-mono text-[11px] text-neutral-400">{dailyRevenue.length} mốc ngày</span>
                  </div>
                  {dailyRevenue.length === 0 ? (
                    <div className="py-10 text-center text-xs text-neutral-400">Chưa có dữ liệu doanh thu</div>
                  ) : (
                    <div className="flex h-48 items-end gap-2 overflow-x-auto border-b border-neutral-200 px-1 pb-1 pt-4">
                      {dailyRevenue.map((d) => {
                        const pct = Math.max(12, Math.round((Number(d.doanh_thu) / maxDailyRev) * 100));
                        return (
                          <div
                            key={d.ngay}
                            className="flex h-full min-w-[54px] flex-1 flex-col items-center justify-end gap-1"
                          >
                            <span className="font-mono text-[10px] font-bold text-brand-navy">
                              {Math.round(Number(d.doanh_thu) / 1000)}k
                            </span>
                            <div
                              title={`${d.ngay}: ${formatVnd(d.doanh_thu)} (${d.so_don} đơn)`}
                              className="w-8 rounded-t bg-brand-navy transition hover:bg-brand-orange"
                              style={{ height: `${pct}%` }}
                            />
                            <span className="font-mono text-[10px] text-neutral-500">{d.ngay.slice(5)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs lg:col-span-5">
                  <div className="space-y-2.5">
                    <h2 className="border-b border-neutral-200 pb-2 text-xs font-black uppercase tracking-wider text-brand-navy">
                      Phân bố Doanh số theo 4 Hạng thành viên
                    </h2>
                    {tierSales.map((t) => {
                      const pct = t.doanh_so > 0 ? Math.max(8, Math.round((t.doanh_so / maxTierRev) * 100)) : 0;
                      return (
                        <div key={t.hang_thanh_vien} className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="font-bold text-brand-navy">
                              {t.hang_thanh_vien} ({t.so_don} đơn)
                            </span>
                            <span className="font-bold text-neutral-700">{formatVnd(t.doanh_so)}</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded bg-neutral-100">
                            <div
                              className={`h-full rounded ${TIER_COLORS[t.hang_thanh_vien] || 'bg-brand-navy'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-neutral-200 pt-3">
                    <div className="rounded bg-red-50 p-2.5 text-center">
                      <div className="text-[11px] text-neutral-600">Tỷ lệ hủy đơn</div>
                      <div className="font-mono text-base font-black text-red-600">
                        {orderRates.ty_le_huy_pct || 0}%
                      </div>
                      <div className="font-mono text-[10px] text-neutral-500">
                        {orderRates.da_huy || 0}/{orderRates.tong_don || 0} đơn
                      </div>
                    </div>
                    <div className="rounded bg-amber-50 p-2.5 text-center">
                      <div className="text-[11px] text-neutral-600">Tỷ lệ đổi trả</div>
                      <div className="font-mono text-base font-black text-amber-700">
                        {orderRates.ty_le_doi_tra_pct || 0}%
                      </div>
                      <div className="font-mono text-[10px] text-neutral-500">
                        {orderRates.doi_tra || 0}/{orderRates.tong_don || 0} đơn
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bảng cảnh báo tồn kho khả dụng thấp */}
              <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
                <h2 className="text-sm font-black uppercase text-brand-navy">
                  Cảnh báo tồn khả dụng thấp (&le; 5 hộp)
                </h2>
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-50">
                      <tr>
                        <th className="p-2.5">Sản phẩm</th>
                        <th className="p-2.5 text-right">Tồn vật lý</th>
                        <th className="p-2.5 text-right">Khả dụng</th>
                        <th className="p-2.5 text-right">Kho lỗi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {lowStock.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-neutral-500">
                            Không có sản phẩm nào dưới ngưỡng cảnh báo.
                          </td>
                        </tr>
                      ) : (
                        lowStock.map((p) => (
                          <tr key={p.ma_san_pham}>
                            <td className="p-2.5 font-bold text-brand-navy">{p.ten_san_pham}</td>
                            <td className="p-2.5 text-right font-mono">{p.so_luong_ton_kho}</td>
                            <td className="p-2.5 text-right font-mono font-black text-red-600">
                              {p.so_luong_kha_dung}
                            </td>
                            <td className="p-2.5 text-right font-mono">{p.so_luong_kho_loi}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Quản lý sản phẩm, Flash Sale & tiến độ Pre-order */}
          {tab === 'products' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5">
                <h1 className="text-base font-black text-brand-navy">
                  Quản lý Sản phẩm, Thư viện Ảnh, Flash Sale &amp; Pre-order ({products.length})
                </h1>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Tìm tên SP, hãng, grade..."
                    className="rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-brand-navy focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => (showProdForm ? setShowProdForm(false) : openCreateProduct())}
                    className="rounded bg-brand-navy px-3 py-1.5 font-bold text-white hover:bg-brand-orange"
                  >
                    {showProdForm ? 'Đóng form' : '+ Thêm sản phẩm mới'}
                  </button>
                </div>
              </div>

              {showProdForm && (
                <form
                  onSubmit={handleSaveProduct}
                  className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-4"
                >
                  <div className="font-bold text-brand-navy">
                    {editingProdId ? 'Chỉnh sửa thông tin sản phẩm' : 'Tạo sản phẩm mới'}
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Tên sản phẩm *</label>
                      <input
                        required
                        value={prodForm.ten_san_pham}
                        onChange={(e) => setProdForm({ ...prodForm, ten_san_pham: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Slug URL</label>
                      <input
                        placeholder="Tự tạo từ tên nếu để trống"
                        value={prodForm.duong_dan_slug}
                        onChange={(e) => setProdForm({ ...prodForm, duong_dan_slug: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Dòng Series</label>
                      <input
                        placeholder="VD: Mobile Suit Gundam SEED"
                        value={prodForm.dong_san_pham}
                        onChange={(e) => setProdForm({ ...prodForm, dong_san_pham: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Thương hiệu *</label>
                      <select
                        value={prodForm.ma_thuong_hieu}
                        onChange={(e) => setProdForm({ ...prodForm, ma_thuong_hieu: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      >
                        {brands.map((b) => (
                          <option key={b.ma_thuong_hieu} value={b.ma_thuong_hieu}>
                            {b.ten_thuong_hieu}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Danh mục *</label>
                      <select
                        value={prodForm.ma_danh_muc}
                        onChange={(e) => setProdForm({ ...prodForm, ma_danh_muc: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      >
                        {categories.map((c) => (
                          <option key={c.ma_danh_muc} value={c.ma_danh_muc}>
                            {c.ten_danh_muc}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Cấp độ Grade (Chỉ Gundam Bandai)</label>
                      <input
                        placeholder="HG, RG, MG, PG..."
                        value={prodForm.cap_do_grade}
                        onChange={(e) => setProdForm({ ...prodForm, cap_do_grade: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Giá niêm yết (VNĐ) *</label>
                      <input
                        type="number"
                        required
                        min="0"
                        value={prodForm.gia_niem_yet}
                        onChange={(e) => setProdForm({ ...prodForm, gia_niem_yet: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Giá khuyến mãi (VNĐ) *</label>
                      <input
                        type="number"
                        required
                        min="0"
                        value={prodForm.gia_khuyen_mai}
                        onChange={(e) => setProdForm({ ...prodForm, gia_khuyen_mai: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    {!editingProdId && (
                      <div>
                        <label className="mb-1 block font-bold text-neutral-700">Tồn kho ban đầu</label>
                        <input
                          type="number"
                          min="0"
                          value={prodForm.so_luong_ton_kho}
                          onChange={(e) => setProdForm({ ...prodForm, so_luong_ton_kho: e.target.value })}
                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Tỉ lệ (Scale)</label>
                      <input
                        placeholder="1/144, 1/100..."
                        value={prodForm.ti_le_scale}
                        onChange={(e) => setProdForm({ ...prodForm, ti_le_scale: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Chiều cao (cm)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={prodForm.chieu_cao_cm}
                        onChange={(e) => setProdForm({ ...prodForm, chieu_cao_cm: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Độ khó</label>
                      <select
                        value={prodForm.do_kho}
                        onChange={(e) => setProdForm({ ...prodForm, do_kho: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      >
                        <option value="DE">DE (Dễ)</option>
                        <option value="TRUNG_BINH">TRUNG_BINH (Trung bình)</option>
                        <option value="KHO">KHO (Khó)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Chất liệu nhựa</label>
                      <input
                        value={prodForm.chat_lieu_nhua}
                        onChange={(e) => setProdForm({ ...prodForm, chat_lieu_nhua: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-end">
                      <label className="flex w-full items-center gap-2 rounded border border-neutral-300 bg-white px-3 py-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={prodForm.la_pre_order}
                          onChange={(e) => setProdForm({ ...prodForm, la_pre_order: e.target.checked })}
                        />
                        Mở đặt trước (Pre-order)
                      </label>
                    </div>
                  </div>

                  {prodForm.la_pre_order && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block font-bold text-neutral-700">Tiền cọc cố định (VNĐ)</label>
                        <input
                          type="number"
                          min="0"
                          value={prodForm.tien_coc_pre_order}
                          onChange={(e) => setProdForm({ ...prodForm, tien_coc_pre_order: e.target.value })}
                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-neutral-700">% cọc (0-100)</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={prodForm.ty_le_coc_pre_order}
                          onChange={(e) => setProdForm({ ...prodForm, ty_le_coc_pre_order: e.target.value })}
                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-neutral-700">Số slot Pre-order</label>
                        <input
                          type="number"
                          min="0"
                          value={prodForm.so_slot_pre_order}
                          onChange={(e) => setProdForm({ ...prodForm, so_slot_pre_order: e.target.value })}
                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-neutral-700">Ngày phát hành dự kiến</label>
                        <input
                          type="date"
                          value={prodForm.ngay_phat_hanh_du_kien}
                          onChange={(e) => setProdForm({ ...prodForm, ngay_phat_hanh_du_kien: e.target.value })}
                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Phụ kiện kèm theo</label>
                      <textarea
                        rows={2}
                        value={prodForm.phu_kien_kem_theo}
                        onChange={(e) => setProdForm({ ...prodForm, phu_kien_kem_theo: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white p-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-neutral-700">Mô tả chi tiết</label>
                      <textarea
                        rows={2}
                        value={prodForm.mo_ta_chi_tiet}
                        onChange={(e) => setProdForm({ ...prodForm, mo_ta_chi_tiet: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white p-2"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busyKey === 'save-prod'}
                      className="rounded bg-brand-orange px-4 py-2 font-bold text-white hover:bg-brand-orangeHover disabled:opacity-50"
                    >
                      {busyKey === 'save-prod'
                        ? 'Đang lưu...'
                        : editingProdId
                          ? 'Lưu cập nhật sản phẩm'
                          : 'Lưu sản phẩm mới'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProdForm(false);
                        setEditingProdId('');
                      }}
                      className="rounded border border-neutral-300 bg-white px-3 py-2 font-semibold"
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              )}

              {flashTarget && (
                <form
                  onSubmit={handleSaveFlashSale}
                  className="space-y-3 rounded border-2 border-brand-orange bg-brand-orangeSoft p-4"
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-brand-navy">
                      Cấu hình Flash Sale: {flashTarget.ten_san_pham} (Giá gốc:{' '}
                      {formatVnd(flashTarget.gia_khuyen_mai)})
                    </strong>
                    <button
                      type="button"
                      onClick={() => setFlashTarget(null)}
                      className="font-bold text-neutral-500"
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block font-bold">Giá Flash Sale (VNĐ)</label>
                      <input
                        type="number"
                        required
                        min="1000"
                        value={flashForm.gia_flash_sale}
                        onChange={(e) => setFlashForm({ ...flashForm, gia_flash_sale: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Bắt đầu (Giờ địa phương)</label>
                      <input
                        type="datetime-local"
                        required
                        value={flashForm.flash_sale_bat_dau}
                        onChange={(e) => setFlashForm({ ...flashForm, flash_sale_bat_dau: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Kết thúc (Giờ địa phương)</label>
                      <input
                        type="datetime-local"
                        required
                        value={flashForm.flash_sale_ket_thuc}
                        onChange={(e) => setFlashForm({ ...flashForm, flash_sale_ket_thuc: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold">Số suất Sale</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={flashForm.flash_sale_so_luong}
                        onChange={(e) => setFlashForm({ ...flashForm, flash_sale_so_luong: e.target.value })}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={busyKey === 'save-fs'}
                      className="rounded bg-brand-navy px-4 py-1.5 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                    >
                      Kích hoạt Flash Sale
                    </button>
                    {flashTarget.gia_flash_sale && (
                      <button
                        type="button"
                        disabled={busyKey === 'clear-fs'}
                        onClick={handleDisableFlashSale}
                        className="rounded border border-red-300 bg-white px-3 py-1.5 font-bold text-red-600 hover:bg-red-50"
                      >
                        Tắt Flash Sale
                      </button>
                    )}
                  </div>
                </form>
              )}

              {loading ? (
                <div className="h-48 animate-pulse rounded bg-neutral-100" />
              ) : (
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-100">
                      <tr>
                        <th className="p-2.5">Sản phẩm</th>
                        <th className="p-2.5">Giá bán</th>
                        <th className="p-2.5">Kho / Tiến độ Pre-order</th>
                        <th className="p-2.5 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {filteredProducts.map((p) => (
                        <tr key={p.ma_san_pham}>
                          <td className="p-2.5">
                            <div className="flex items-center gap-2.5">
                              <img
                                src={resolveAssetUrl(p.anh_chinh)}
                                alt={p.ten_san_pham}
                                onError={handleImgError}
                                className="h-10 w-10 rounded border border-neutral-200 bg-white object-contain p-0.5"
                              />
                              <div>
                                <div className="font-bold text-brand-navy">{p.ten_san_pham}</div>
                                <div className="font-mono text-[11px] text-neutral-500">
                                  {p.ten_thuong_hieu}
                                  {p.cap_do_grade ? ` • ${p.cap_do_grade}` : ''}
                                  {p.dang_flash_sale && (
                                    <span className="ml-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                      FLASH SALE
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="p-2.5 font-mono font-bold text-red-600">
                            {formatVnd(getEffectivePrice(p))}
                          </td>
                          <td className="p-2.5">
                            {p.la_pre_order ? (
                              <select
                                disabled={busyKey === `po-${p.ma_san_pham}`}
                                value={p.tien_do_pre_order || 'DAT_NSX'}
                                onChange={(e) => handlePreOrderProgress(p, e.target.value)}
                                className="rounded border border-brand-orange bg-brand-orangeSoft px-2 py-1 font-mono text-xs font-bold text-brand-navy"
                              >
                                <option value="DAT_NSX">DAT_NSX</option>
                                <option value="VAN_CHUYEN">VAN_CHUYEN</option>
                                <option value="HANG_VE_KHO">HANG_VE_KHO (Mở tất toán 7 ngày)</option>
                              </select>
                            ) : (
                              <span className="font-mono">
                                Vật lý: {p.so_luong_ton_kho} • Khả dụng: {p.so_luong_kha_dung}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap p-2.5 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="inline-flex items-center gap-1 rounded border border-neutral-300 px-2 py-1 font-bold text-brand-navy hover:border-brand-navy"
                            >
                              <Pencil className="h-3 w-3" /> Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => openImageManager(p)}
                              className="inline-flex items-center gap-1 rounded border border-neutral-300 px-2 py-1 font-bold text-neutral-700 hover:border-brand-navy"
                            >
                              <ImageIcon className="h-3 w-3" /> Ảnh
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenFlashSale(p)}
                              className="rounded border border-brand-orange px-2 py-1 font-bold text-brand-orange hover:bg-brand-orangeSoft"
                            >
                              Flash Sale
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `del-prod-${p.ma_san_pham}`}
                              onClick={() => handleSoftDeleteProduct(p.ma_san_pham, p.ten_san_pham)}
                              className="font-bold text-red-600 hover:underline disabled:opacity-40"
                            >
                              Xóa
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Quản lý Voucher, Danh mục và Thương hiệu */}
          {tab === 'catalog' && (
            <div className="space-y-5 text-xs">
              {/* Mục 1: CRUD Mã giảm giá / Voucher */}
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
                <h1 className="border-b border-neutral-200 pb-2 text-base font-black text-brand-navy">
                  1. Quản lý Mã giảm giá / Voucher ({coupons.length})
                </h1>
                <form
                  onSubmit={handleSaveCoupon}
                  className="grid grid-cols-1 gap-2.5 rounded border border-neutral-200 bg-neutral-50 p-3.5 sm:grid-cols-4"
                >
                  <div>
                    <label className="mb-1 block font-bold">Mã Voucher *</label>
                    <input
                      required
                      placeholder="VD: SALE10"
                      value={couponForm.ma_code}
                      onChange={(e) => setCouponForm({ ...couponForm, ma_code: e.target.value.toUpperCase() })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold">Loại giảm giá</label>
                    <select
                      value={couponForm.loai_giam_gia}
                      onChange={(e) => setCouponForm({ ...couponForm, loai_giam_gia: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    >
                      <option value="PHAN_TRAM">PHAN_TRAM (%)</option>
                      <option value="SO_TIEN_CO_DINH">SO_TIEN_CO_DINH (VNĐ)</option>
                      <option value="FREESHIP">FREESHIP (VNĐ)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold">Giá trị giảm *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={couponForm.gia_tri_giam}
                      onChange={(e) => setCouponForm({ ...couponForm, gia_tri_giam: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold">Đơn tối thiểu (VNĐ)</label>
                    <input
                      type="number"
                      min="0"
                      value={couponForm.don_hang_toi_thieu}
                      onChange={(e) => setCouponForm({ ...couponForm, don_hang_toi_thieu: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold">Hạng áp dụng</label>
                    <select
                      value={couponForm.hang_ap_dung}
                      onChange={(e) => setCouponForm({ ...couponForm, hang_ap_dung: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    >
                      {['TAT_CA', 'NEWBIE', 'ME_NHUA', 'NGHIEN_NHUA', 'TRUM_NHUA'].map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold">Số lượt còn lại</label>
                    <input
                      type="number"
                      min="0"
                      value={couponForm.so_luong_con_lai}
                      onChange={(e) => setCouponForm({ ...couponForm, so_luong_con_lai: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold">Ngày hết hạn *</label>
                    <input
                      type="date"
                      required
                      value={couponForm.ngay_het_han}
                      onChange={(e) => setCouponForm({ ...couponForm, ngay_het_han: e.target.value })}
                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div className="flex items-end gap-1.5">
                    <button
                      type="submit"
                      disabled={busyKey === 'save-coupon'}
                      className="flex-1 rounded bg-brand-navy py-2 font-bold text-white hover:bg-brand-orange"
                    >
                      {editingCouponId ? 'Cập nhật mã' : '+ Tạo mã'}
                    </button>
                    {editingCouponId && (
                      <button
                        type="button"
                        onClick={() => setEditingCouponId('')}
                        className="rounded border border-neutral-300 bg-white px-2.5 py-2"
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </form>

                <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                  {coupons.length === 0 ? (
                    <div className="p-6 text-center text-neutral-500">Chưa có mã giảm giá nào.</div>
                  ) : (
                    coupons.map((c) => (
                      <div key={c.ma_voucher} className="flex flex-wrap items-center justify-between gap-2 p-3">
                        <div>
                          <span className="font-mono font-black text-brand-orange">{c.ma_code}</span>
                          <span className="ml-2 font-mono text-neutral-600">
                            {c.loai_giam_gia}: {c.gia_tri_giam} • Đơn ≥ {formatVnd(c.don_hang_toi_thieu)} • Hạng:{' '}
                            {c.hang_ap_dung}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-neutral-500">
                            Còn {c.so_luong_con_lai} • HSD {formatDate(c.ngay_het_han)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCouponId(c.ma_voucher);
                              setCouponForm({
                                ma_code: c.ma_code,
                                loai_giam_gia: c.loai_giam_gia,
                                gia_tri_giam: c.gia_tri_giam,
                                don_hang_toi_thieu: c.don_hang_toi_thieu,
                                hang_ap_dung: c.hang_ap_dung,
                                so_luong_con_lai: c.so_luong_con_lai,
                                ngay_het_han: c.ngay_het_han ? String(c.ngay_het_han).slice(0, 10) : '2027-12-31',
                              });
                            }}
                            className="font-bold text-brand-navy hover:underline"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCoupon(c.ma_voucher, c.ma_code)}
                            className="font-bold text-red-600 hover:underline"
                          >
                            Xóa mềm
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Mục 2: CRUD Danh mục sản phẩm */}
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
                <h2 className="border-b border-neutral-200 pb-2 text-base font-black text-brand-navy">
                  2. Quản lý Danh mục ({categories.length})
                </h2>
                <form
                  onSubmit={handleSaveCategory}
                  className="grid grid-cols-1 gap-2.5 rounded border border-neutral-200 bg-neutral-50 p-3.5 sm:grid-cols-4"
                >
                  <input
                    required
                    placeholder="Tên danh mục *"
                    value={catForm.ten_danh_muc}
                    onChange={(e) => setCatForm({ ...catForm, ten_danh_muc: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    placeholder="Slug (tự tạo nếu trống)"
                    value={catForm.duong_dan_slug}
                    onChange={(e) => setCatForm({ ...catForm, duong_dan_slug: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <select
                    value={catForm.ma_danh_muc_cha}
                    onChange={(e) => setCatForm({ ...catForm, ma_danh_muc_cha: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  >
                    <option value="">— Danh mục gốc —</option>
                    {categories.map((c) => (
                      <option key={c.ma_danh_muc} value={c.ma_danh_muc}>
                        Cha: {c.ten_danh_muc}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-1.5">
                    <button
                      type="submit"
                      disabled={busyKey === 'save-cat'}
                      className="flex-1 rounded bg-brand-navy py-1.5 font-bold text-white hover:bg-brand-orange"
                    >
                      {editingCatId ? 'Cập nhật' : '+ Thêm danh mục'}
                    </button>
                    {editingCatId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId('');
                          setCatForm({ ten_danh_muc: '', duong_dan_slug: '', ma_danh_muc_cha: '' });
                        }}
                        className="rounded border border-neutral-300 bg-white px-2.5"
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </form>
                <div className="max-h-60 divide-y divide-neutral-200 overflow-y-auto rounded border border-neutral-200">
                  {categories.map((c) => (
                    <div key={c.ma_danh_muc} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                      <div>
                        <strong className="text-brand-navy">{c.ten_danh_muc}</strong>
                        <span className="ml-2 font-mono text-neutral-500">/{c.duong_dan_slug}</span>
                      </div>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.ma_danh_muc);
                            setCatForm({
                              ten_danh_muc: c.ten_danh_muc,
                              duong_dan_slug: c.duong_dan_slug,
                              ma_danh_muc_cha: c.ma_danh_muc_cha || '',
                            });
                          }}
                          className="font-bold text-brand-navy hover:underline"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(c.ma_danh_muc, c.ten_danh_muc)}
                          className="font-bold text-red-600 hover:underline"
                        >
                          Xóa mềm
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mục 3: CRUD Thương hiệu */}
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
                <h2 className="border-b border-neutral-200 pb-2 text-base font-black text-brand-navy">
                  3. Quản lý Thương hiệu ({brands.length})
                </h2>
                <form
                  onSubmit={handleSaveBrand}
                  className="grid grid-cols-1 gap-2.5 rounded border border-neutral-200 bg-neutral-50 p-3.5 sm:grid-cols-4"
                >
                  <input
                    required
                    placeholder="Tên thương hiệu *"
                    value={brandForm.ten_thuong_hieu}
                    onChange={(e) => setBrandForm({ ...brandForm, ten_thuong_hieu: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    placeholder="Quốc gia"
                    value={brandForm.quoc_gia}
                    onChange={(e) => setBrandForm({ ...brandForm, quoc_gia: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    placeholder="Logo URL (tùy chọn)"
                    value={brandForm.logo_url}
                    onChange={(e) => setBrandForm({ ...brandForm, logo_url: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="submit"
                      disabled={busyKey === 'save-brand'}
                      className="flex-1 rounded bg-brand-navy py-1.5 font-bold text-white hover:bg-brand-orange"
                    >
                      {editingBrandId ? 'Cập nhật' : '+ Thêm hãng'}
                    </button>
                    {editingBrandId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBrandId('');
                          setBrandForm({ ten_thuong_hieu: '', quoc_gia: 'Nhật Bản', logo_url: '' });
                        }}
                        className="rounded border border-neutral-300 bg-white px-2.5"
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </form>
                <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                  {brands.map((b) => (
                    <div key={b.ma_thuong_hieu} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                      <div>
                        <strong className="text-brand-navy">{b.ten_thuong_hieu}</strong>
                        <span className="ml-2 text-neutral-500">({b.quoc_gia || '—'})</span>
                      </div>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBrandId(b.ma_thuong_hieu);
                            setBrandForm({
                              ten_thuong_hieu: b.ten_thuong_hieu,
                              quoc_gia: b.quoc_gia || 'Nhật Bản',
                              logo_url: b.logo_url || '',
                            });
                          }}
                          className="font-bold text-brand-navy hover:underline"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBrand(b.ma_thuong_hieu, b.ten_thuong_hieu)}
                          className="font-bold text-red-600 hover:underline"
                        >
                          Xóa mềm
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 4: Phê duyệt yêu cầu đổi trả & hoàn tiền MoMo */}
          {tab === 'returns' && (
            <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
              <h1 className="border-b border-neutral-200 pb-2.5 text-base font-black text-brand-navy">
                Phê duyệt Đổi trả &amp; Hoàn tiền MoMo ({returns.length})
              </h1>
              {returns.length === 0 ? (
                <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-neutral-500">
                  Chưa có yêu cầu đổi trả nào.
                </div>
              ) : (
                returns.map((r) => {
                  const imgs = splitMediaUrls(r.link_anh_part_loi);
                  const staffPassed = r.ket_qua_kiem_dinh === 'NGUYEN_VEN';
                  return (
                    <article key={r.ma_yeu_cau} className="space-y-2.5 rounded border border-neutral-200 p-4">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-mono font-black text-brand-navy">
                          Đơn {r.ma_hien_thi} • {r.ten_khach_hang}
                        </span>
                        <span className="rounded bg-brand-orange px-2 py-0.5 font-mono font-bold text-white">
                          {r.trang_thai_yeu_cau}
                        </span>
                      </div>
                      <div className="text-neutral-600">
                        Kiểm định Staff: <strong className="font-mono">{r.ket_qua_kiem_dinh || 'CHƯA KIỂM ĐỊNH'}</strong>{' '}
                        • Nguyện vọng: <strong>{r.nguyen_vong}</strong> • Số tiền hoàn:{' '}
                        <strong className="font-mono text-red-600">{formatVnd(r.so_tien_hoan)}</strong>
                      </div>
                      <div className="flex flex-wrap gap-3 rounded bg-neutral-50 p-2.5">
                        {r.link_video_unboxing && (
                          <a
                            href={resolveAssetUrl(r.link_video_unboxing)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono font-bold text-brand-orange underline"
                          >
                            Xem Video Unboxing →
                          </a>
                        )}
                        {imgs.map((url, idx) => (
                          <a
                            key={idx}
                            href={resolveAssetUrl(url)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono font-bold text-brand-navy underline"
                          >
                            Ảnh part lỗi #{idx + 1} →
                          </a>
                        ))}
                      </div>
                      {r.trang_thai_yeu_cau === 'DANG_CHO_DUYET' && (
                        <div className="space-y-2">
                          <input
                            type="text"
                            placeholder="Ghi chú phê duyệt của Admin (tùy chọn)..."
                            value={returnAdminNotes[r.ma_yeu_cau] || ''}
                            onChange={(e) =>
                              setReturnAdminNotes((prev) => ({ ...prev, [r.ma_yeu_cau]: e.target.value }))
                            }
                            className="w-full rounded border border-neutral-300 px-3 py-1.5"
                          />
                          {!staffPassed && (
                            <div className="text-[11px] font-semibold text-amber-700">
                              ⚠ Cần Nhân viên kho kiểm định đạt NGUYEN_VEN trước khi duyệt đổi kit hoặc hoàn tiền.
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={!staffPassed || busyKey === `ret-${r.ma_yeu_cau}`}
                              onClick={() => handleApproveReturn(r.ma_yeu_cau, 'DA_DUYET_DOI_HANG')}
                              className="rounded bg-brand-navy px-3 py-1.5 font-bold text-white hover:bg-brand-orange disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Duyệt đổi kit mới
                            </button>
                            <button
                              type="button"
                              disabled={!staffPassed || busyKey === `ret-${r.ma_yeu_cau}`}
                              onClick={() => handleApproveReturn(r.ma_yeu_cau, 'DA_HOAN_TIEN')}
                              className="rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Hoàn tiền MoMo
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `ret-${r.ma_yeu_cau}`}
                              onClick={() => handleApproveReturn(r.ma_yeu_cau, 'TU_CHOI')}
                              className="rounded border border-red-300 bg-red-50 px-3 py-1.5 font-bold text-red-700 disabled:opacity-40"
                            >
                              Từ chối
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 5: Quản lý tài khoản RBAC, điểm/hạng và kiểm duyệt đánh giá */}
          {tab === 'users' && (
            <div className="space-y-5">
              <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
                <h1 className="border-b border-neutral-200 pb-2 text-base font-black text-brand-navy">
                  Quản lý Tài khoản RBAC, Điểm thưởng &amp; Hạng thành viên ({users.length})
                </h1>

                {/* Biểu mẫu tạo tài khoản nhân sự nội bộ */}
                <form
                  onSubmit={handleCreateStaff}
                  className="grid grid-cols-1 gap-2 rounded border border-neutral-200 bg-neutral-50 p-3 sm:grid-cols-6"
                >
                  <input
                    required
                    placeholder="Họ tên NV *"
                    value={staffForm.ho_ten}
                    onChange={(e) => setStaffForm({ ...staffForm, ho_ten: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Email nội bộ *"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    placeholder="SĐT"
                    value={staffForm.so_dien_thoai}
                    onChange={(e) => setStaffForm({ ...staffForm, so_dien_thoai: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Mật khẩu *"
                    value={staffForm.mat_khau}
                    onChange={(e) => setStaffForm({ ...staffForm, mat_khau: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <select
                    value={staffForm.vai_tro}
                    onChange={(e) => setStaffForm({ ...staffForm, vai_tro: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2 py-1.5 font-mono"
                  >
                    <option value="NHAN_VIEN">NHAN_VIEN</option>
                    <option value="QUAN_TRI_VIEN">QUAN_TRI_VIEN</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busyKey === 'create-staff'}
                    className="rounded bg-brand-navy font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                  >
                    + Tạo NV
                  </button>
                </form>

                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-b border-neutral-200 bg-neutral-100">
                      <tr>
                        <th className="p-2.5">Họ tên / Email</th>
                        <th className="p-2.5">Vai trò (RBAC)</th>
                        <th className="p-2.5">Hạng / Điểm / Chi tiêu</th>
                        <th className="p-2.5">Trạng thái</th>
                        <th className="p-2.5 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {users.map((u) => (
                        <tr key={u.ma_nguoi_dung}>
                          <td className="p-2.5">
                            <div className="font-bold text-brand-navy">{u.ho_ten}</div>
                            <div className="font-mono text-neutral-500">{u.email}</div>
                          </td>
                          <td className="p-2.5">
                            <select
                              disabled={u.ma_nguoi_dung === user?.ma_nguoi_dung || busyKey === `u-role-${u.ma_nguoi_dung}`}
                              value={u.vai_tro}
                              onChange={(e) => handleChangeUserRole(u, e.target.value)}
                              className="rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-[11px] font-bold disabled:opacity-60"
                            >
                              <option value="KHACH_HANG">KHACH_HANG</option>
                              <option value="NHAN_VIEN">NHAN_VIEN</option>
                              <option value="QUAN_TRI_VIEN">QUAN_TRI_VIEN</option>
                            </select>
                          </td>
                          <td className="p-2.5 font-mono">
                            {loyaltyEditId === u.ma_nguoi_dung ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <select
                                  value={loyaltyForm.hang_thanh_vien}
                                  onChange={(e) => setLoyaltyForm({ ...loyaltyForm, hang_thanh_vien: e.target.value })}
                                  className="rounded border border-neutral-300 px-1.5 py-1 text-[11px]"
                                >
                                  {['NEWBIE', 'ME_NHUA', 'NGHIEN_NHUA', 'TRUM_NHUA'].map((t) => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min="0"
                                  value={loyaltyForm.diem_tich_luy}
                                  onChange={(e) => setLoyaltyForm({ ...loyaltyForm, diem_tich_luy: e.target.value })}
                                  className="w-20 rounded border border-neutral-300 px-1.5 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  disabled={busyKey === `loyalty-${u.ma_nguoi_dung}`}
                                  onClick={() => handleSaveLoyalty(u.ma_nguoi_dung)}
                                  className="rounded bg-emerald-600 px-2 py-1 font-bold text-white"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setLoyaltyEditId('')}
                                  className="text-neutral-500"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <div>
                                <span className="font-bold text-brand-navy">{u.hang_thanh_vien}</span> •{' '}
                                <span>{u.diem_tich_luy} pts</span>
                                <div className="text-[11px] text-neutral-500">{formatVnd(u.tong_chi_tieu)}</div>
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 font-mono font-bold">{u.trang_thai_tai_khoan}</td>
                          <td className="whitespace-nowrap p-2.5 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setLoyaltyEditId(u.ma_nguoi_dung);
                                setLoyaltyForm({
                                  diem_tich_luy: u.diem_tich_luy || 0,
                                  hang_thanh_vien: u.hang_thanh_vien || 'NEWBIE',
                                });
                              }}
                              className="rounded border border-brand-orange px-2 py-1 font-semibold text-brand-orange hover:bg-brand-orangeSoft"
                            >
                              Điểm/Hạng
                            </button>
                            <button
                              type="button"
                              disabled={u.ma_nguoi_dung === user?.ma_nguoi_dung || busyKey === `u-status-${u.ma_nguoi_dung}`}
                              onClick={() => handleToggleUserStatus(u)}
                              className="rounded border border-neutral-300 px-2 py-1 font-semibold hover:border-brand-navy disabled:opacity-40"
                            >
                              {u.trang_thai_tai_khoan === 'TAM_KHOA' ? 'Mở khóa' : 'Khóa'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Khu vực kiểm duyệt đánh giá sản phẩm từ khách hàng */}
              <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5 text-xs">
                <h2 className="border-b border-neutral-200 pb-2 text-sm font-black uppercase text-brand-navy">
                  Kiểm duyệt Đánh giá sản phẩm ({reviews.length})
                </h2>
                {reviews.length === 0 ? (
                  <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-neutral-500">
                    Chưa có đánh giá nào từ khách hàng.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                    {reviews.map((rv) => (
                      <div key={rv.ma_danh_gia} className="flex flex-wrap items-center justify-between gap-2 p-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-brand-navy">{rv.ho_ten}</strong>
                            <span className="font-mono font-bold text-amber-500">{'★'.repeat(rv.so_sao)}</span>
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-bold">
                              {rv.trang_thai_duyet}
                            </span>
                          </div>
                          <div className="text-neutral-500">{rv.ten_san_pham}</div>
                          <p className="mt-1 text-neutral-700">{rv.noi_dung_nhan_xet}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey === `rev-st-${rv.ma_danh_gia}`}
                            onClick={() => handleReviewStatus(rv.ma_danh_gia, 'DA_DUYET')}
                            className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                          >
                            Duyệt
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `rev-st-${rv.ma_danh_gia}`}
                            onClick={() => handleReviewStatus(rv.ma_danh_gia, 'BI_TU_CHOI')}
                            className="rounded border border-amber-400 bg-amber-50 px-2.5 py-1 font-bold text-amber-800"
                          >
                            Ẩn
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `rev-del-${rv.ma_danh_gia}`}
                            onClick={() => handleDeleteReview(rv.ma_danh_gia)}
                            className="rounded border border-red-300 bg-red-50 px-2.5 py-1 font-bold text-red-700"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Modal quản lý thư viện 4 nhóm ảnh sản phẩm */}
      {imgModalProd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => e.target === e.currentTarget && setImgModalProd(null)}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-neutral-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
              <div>
                <div className="font-mono text-xs font-bold text-brand-orange">THƯ VIỆN 4 NHÓM ẢNH SẢN PHẨM</div>
                <h3 className="text-sm font-black text-brand-navy">{imgModalProd.ten_san_pham}</h3>
              </div>
              <button
                type="button"
                onClick={() => setImgModalProd(null)}
                className="rounded border border-neutral-300 px-2.5 py-1 text-xs"
              >
                Đóng
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <form
                onSubmit={handleAddProductImage}
                className="space-y-2.5 rounded border border-neutral-200 bg-neutral-50 p-3.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2 flex gap-1.5">
                    <input
                      required
                      placeholder="URL ảnh hoặc tải file lên..."
                      value={newImgForm.duong_dan_anh}
                      onChange={(e) => setNewImgForm({ ...newImgForm, duong_dan_anh: e.target.value })}
                      className="flex-1 rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-semibold text-brand-navy hover:border-brand-navy">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{busyKey === 'upload-prod-img' ? '...' : 'Tải'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => handleUploadProductImageFile(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  <select
                    value={newImgForm.loai_hinh_anh}
                    onChange={(e) => setNewImgForm({ ...newImgForm, loai_hinh_anh: e.target.value })}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono"
                  >
                    {Object.entries(IMAGE_GROUP_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={newImgForm.la_anh_chinh}
                      onChange={(e) => setNewImgForm({ ...newImgForm, la_anh_chinh: e.target.checked })}
                      className="accent-brand-orange"
                    />
                    Đặt làm ảnh đại diện chính
                  </label>
                  <button
                    type="submit"
                    disabled={busyKey === 'add-prod-img'}
                    className="rounded bg-brand-navy px-3.5 py-1.5 font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                  >
                    + Thêm ảnh
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {prodImages.length === 0 ? (
                  <div className="col-span-full rounded border border-dashed border-neutral-300 p-6 text-center text-neutral-500">
                    Sản phẩm chưa có ảnh nào trong thư viện.
                  </div>
                ) : (
                  prodImages.map((im) => (
                    <div
                      key={im.ma_hinh_anh}
                      className="overflow-hidden rounded border border-neutral-200 bg-white"
                    >
                      <div className="relative aspect-[4/3] bg-neutral-50 p-1">
                        <img
                          src={resolveAssetUrl(im.duong_dan_anh)}
                          alt={im.loai_hinh_anh}
                          onError={handleImgError}
                          className="h-full w-full object-contain"
                        />
                        {im.la_anh_chinh && (
                          <span className="absolute left-1.5 top-1.5 rounded bg-brand-orange px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            CHÍNH
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between border-t border-neutral-100 px-2 py-1.5">
                        <span className="truncate font-mono text-[10px] font-bold text-brand-navy">
                          {IMAGE_GROUP_LABELS[im.loai_hinh_anh] || im.loai_hinh_anh}
                        </span>
                        <button
                          type="button"
                          disabled={busyKey === `del-img-${im.ma_hinh_anh}`}
                          onClick={() => handleDeleteProductImage(im.ma_hinh_anh)}
                          className="text-red-600 hover:text-red-800"
                          title="Xóa vĩnh viễn"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
