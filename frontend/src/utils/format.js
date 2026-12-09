const API_ORIGIN = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  : import.meta.env.PROD
    ? ''
    : 'http://localhost:5000';

export function formatVnd(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')}đ`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('vi-VN');
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function resolveAssetUrl(url) {
  if (!url) return '/logo-nhua-store.jpg';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  if (url.startsWith('/uploads/')) return `${API_ORIGIN}${url}`;
  return url;
}

export function handleImgError(e) {
  if (!e?.currentTarget || e.currentTarget.dataset.fallbackApplied) return;
  e.currentTarget.dataset.fallbackApplied = '1';
  e.currentTarget.src = '/logo-nhua-store.jpg';
}

export function getEffectivePrice(product) {
  if (!product) return 0;
  if (product.dang_flash_sale && product.gia_flash_sale !== null && product.gia_flash_sale !== undefined) {
    return Number(product.gia_flash_sale);
  }
  return Number(product.gia_khuyen_mai ?? product.gia_niem_yet ?? 0);
}

export function getPreOrderDeposit(product) {
  if (!product) return 0;
  const fixed = Number(product.tien_coc_pre_order || 0);
  if (fixed > 0) return fixed;
  const rate = Number(product.ty_le_coc_pre_order || 30);
  return Math.round((getEffectivePrice(product) * rate) / 100);
}

export function toLocalDateTimeInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function splitMediaUrls(raw) {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const ORDER_STATUS_LABELS = {
  CHO_THANH_TOAN: 'Chờ thanh toán',
  CHO_XAC_NHAN: 'Chờ xác nhận',
  DA_XAC_NHAN: 'Đã xác nhận',
  DA_DAT_COC: 'Đã đặt cọc',
  CHO_TAT_TOAN: 'Chờ tất toán (7 ngày)',
  DANG_DONG_GOI: 'Đang đóng gói',
  DANG_GIAO: 'Đang giao hàng',
  HOAN_THANH: 'Hoàn thành',
  DA_HUY: 'Đã hủy',
};

export const PREORDER_STAGE_LABELS = {
  DAT_NSX: 'Đang đặt NSX',
  VAN_CHUYEN: 'Đang vận chuyển về kho',
  HANG_VE_KHO: 'Hàng đã về kho',
};

export const RETURN_REASON_LABELS = {
  GAY_RUNNER: 'Gãy runner nguyên seal',
  THIEU_PART: 'Thiếu part / thiếu runner',
  MOP_HOP_NANG: 'Móp hộp nặng do vận chuyển',
  GIAO_SAI_HANG: 'Giao sai sản phẩm',
};

export const RETURN_WISH_LABELS = {
  DOI_KIT_MOI: 'Đổi kit mới',
  HOAN_TIEN: 'Hoàn tiền qua MoMo',
};

export const DIFFICULTY_LABELS = {
  DE: 'Dễ (phù hợp người mới)',
  TRUNG_BINH: 'Trung bình',
  KHO: 'Khó (nhiều chi tiết)',
};

export const IMAGE_GROUP_LABELS = {
  ANH_HOP: 'Ảnh hộp (Box Art)',
  ANH_MO_HINH: 'Ảnh mô hình',
  ANH_RUNNER: 'Ảnh Runner',
  ANH_PHU_KIEN: 'Ảnh phụ kiện',
};

export function parseMultilineItems(text, fallbackComma = false) {
  if (!text) return [];
  const raw = String(text).replace(/\r\n/g, '\n').trim();
  if (!raw) return [];
  const parts = raw.includes('\n')
    ? raw.split('\n')
    : fallbackComma
      ? raw.split(/[,;]+/)
      : [raw];
  return parts
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

export const MEMBERSHIP_TIERS = [
  { code: 'NEWBIE', label: 'NEWBIE', minSpend: 0 },
  { code: 'ME_NHUA', label: 'ME_NHUA', minSpend: 3000000 },
  { code: 'NGHIEN_NHUA', label: 'NGHIEN_NHUA', minSpend: 10000000 },
  { code: 'TRUM_NHUA', label: 'TRUM_NHUA', minSpend: 25000000 },
];

export const TIER_RANK = {
  TAT_CA: 0,
  NEWBIE: 0,
  ME_NHUA: 1,
  NGHIEN_NHUA: 2,
  TRUM_NHUA: 3,
};
