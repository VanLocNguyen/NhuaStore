/**
 * @file format.js
 * @description Tập hợp các hàm định dạng hiển thị (tiền tệ VND, ngày giờ, đường dẫn ảnh,
 * giá bán thực tế, tiền cọc Pre-Order, escape HTML, tách danh sách) và các bảng hằng số
 * ánh xạ mã trạng thái/nhãn nghiệp vụ dùng chung toàn frontend.
 */

// Origin của server backend dùng để ghép đường dẫn đầy đủ cho file trong `/uploads/`
const API_ORIGIN = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  : import.meta.env.PROD
    ? ''
    : 'http://localhost:5000';

/**
 * Định dạng số tiền sang chuẩn tiền tệ Việt Nam (ví dụ: `1.250.000đ`).
 * @param {number|string} amount - Giá trị tiền cần định dạng.
 * @returns {string} Chuỗi tiền tệ có dấu phân tách hàng nghìn và hậu tố `đ`.
 */
export function formatVnd(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')}đ`;
}

/**
 * Định dạng giá trị thời gian thành chuỗi ngày theo chuẩn Việt Nam (`dd/mm/yyyy`).
 * @param {string|number|Date} value - Giá trị ngày cần định dạng.
 * @returns {string} Chuỗi ngày đã định dạng hoặc `'—'` nếu rỗng.
 */
export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('vi-VN');
}

/**
 * Định dạng giá trị thời gian thành chuỗi ngày và giờ phút theo chuẩn Việt Nam.
 * @param {string|number|Date} value - Giá trị ngày giờ cần định dạng.
 * @returns {string} Chuỗi ngày giờ đầy đủ hoặc `'—'` nếu rỗng.
 */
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

/**
 * Chuẩn hóa đường dẫn tài nguyên ảnh: trả về logo mặc định nếu rỗng, giữ nguyên URL tuyệt đối/data URL,
 * và tự động ghép `API_ORIGIN` cho đường dẫn upload cục bộ (`/uploads/...`).
 * @param {string} url - Đường dẫn ảnh gốc từ database hoặc bên ngoài.
 * @returns {string} Đường dẫn ảnh hợp lệ để gán vào thuộc tính `src`.
 */
export function resolveAssetUrl(url) {
  if (!url) return '/logo-nhua-store.jpg';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  if (url.startsWith('/uploads/')) return `${API_ORIGIN}${url}`;
  return url;
}

/**
 * Xử lý sự kiện `onError` của thẻ `<img>`, thay thế bằng logo mặc định của cửa hàng
 * và gắn cờ `dataset.fallbackApplied` để tránh vòng lặp lỗi vô hạn.
 * @param {React.SyntheticEvent<HTMLImageElement>} e - Sự kiện lỗi tải ảnh.
 */
export function handleImgError(e) {
  if (!e?.currentTarget || e.currentTarget.dataset.fallbackApplied) return;
  e.currentTarget.dataset.fallbackApplied = '1';
  e.currentTarget.src = '/logo-nhua-store.jpg';
}

/**
 * Tính giá bán hiệu lực hiện tại của sản phẩm theo thứ tự ưu tiên:
 * Giá Flash Sale (khi đang mở) > Giá khuyến mãi > Giá niêm yết.
 * @param {Object|null} product - Đối tượng sản phẩm.
 * @returns {number} Giá bán hiện hành (VND).
 */
export function getEffectivePrice(product) {
  if (!product) return 0;
  if (product.dang_flash_sale && product.gia_flash_sale !== null && product.gia_flash_sale !== undefined) {
    return Number(product.gia_flash_sale);
  }
  return Number(product.gia_khuyen_mai ?? product.gia_niem_yet ?? 0);
}

/**
 * Tính số tiền đặt cọc cho sản phẩm Pre-Order.
 * Ưu tiên số tiền cọc cố định (`tien_coc_pre_order`); nếu không có sẽ tính theo tỷ lệ phần trăm (mặc định 30%).
 * @param {Object|null} product - Đối tượng sản phẩm Pre-Order.
 * @returns {number} Số tiền cọc cần thanh toán trước (VND).
 */
export function getPreOrderDeposit(product) {
  if (!product) return 0;
  const fixed = Number(product.tien_coc_pre_order || 0);
  if (fixed > 0) return fixed;
  const rate = Number(product.ty_le_coc_pre_order || 30);
  return Math.round((getEffectivePrice(product) * rate) / 100);
}

/**
 * Chuyển đổi giá trị ngày giờ sang định dạng `YYYY-MM-DDTHH:mm` theo múi giờ cục bộ
 * để gán vào thẻ `<input type="datetime-local" />`.
 * @param {string|number|Date} value - Giá trị thời gian đầu vào.
 * @returns {string} Chuỗi hợp lệ cho input datetime-local hoặc chuỗi rỗng nếu không hợp lệ.
 */
export function toLocalDateTimeInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Mã hóa các ký tự HTML đặc biệt nhằm phòng chống XSS khi cần nội suy chuỗi vào HTML.
 * @param {string} [str=''] - Chuỗi văn bản thô.
 * @returns {string} Chuỗi đã được escape an toàn.
 */
export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Tách chuỗi chứa nhiều URL media ngăn cách bởi dấu phẩy thành mảng URL đã cắt khoảng trắng.
 * @param {string} raw - Chuỗi URL phân tách bởi dấu phẩy.
 * @returns {string[]} Mảng các URL không rỗng.
 */
export function splitMediaUrls(raw) {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// Ánh xạ mã trạng thái đơn hàng sang nhãn tiếng Việt hiển thị cho người dùng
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

// Ánh xạ các giai đoạn tiến độ hàng Pre-Order sang nhãn hiển thị
export const PREORDER_STAGE_LABELS = {
  DAT_NSX: 'Đang đặt NSX',
  VAN_CHUYEN: 'Đang vận chuyển về kho',
  HANG_VE_KHO: 'Hàng đã về kho',
};

// Ánh xạ lý do đổi trả/bảo hành sang nhãn tiếng Việt
export const RETURN_REASON_LABELS = {
  GAY_RUNNER: 'Gãy runner nguyên seal',
  THIEU_PART: 'Thiếu part / thiếu runner',
  MOP_HOP_NANG: 'Móp hộp nặng do vận chuyển',
  GIAO_SAI_HANG: 'Giao sai sản phẩm',
};

// Ánh xạ nguyện vọng xử lý đổi trả (đổi mới hoặc hoàn tiền)
export const RETURN_WISH_LABELS = {
  DOI_KIT_MOI: 'Đổi kit mới',
  HOAN_TIEN: 'Hoàn tiền qua MoMo',
};

// Ánh xạ mức độ khó lắp ráp mô hình sang nhãn mô tả
export const DIFFICULTY_LABELS = {
  DE: 'Dễ (phù hợp người mới)',
  TRUNG_BINH: 'Trung bình',
  KHO: 'Khó (nhiều chi tiết)',
};

// Ánh xạ phân nhóm hình ảnh sản phẩm (hộp, mô hình, runner, phụ kiện)
export const IMAGE_GROUP_LABELS = {
  ANH_HOP: 'Ảnh hộp (Box Art)',
  ANH_MO_HINH: 'Ảnh mô hình',
  ANH_RUNNER: 'Ảnh Runner',
  ANH_PHU_KIEN: 'Ảnh phụ kiện',
};

/**
 * Tách nội dung nhiều dòng (hoặc ngăn cách bởi dấu phẩy/chấm phẩy khi bật `fallbackComma`)
 * thành danh sách mục sạch, tự động loại bỏ ký tự gạch đầu dòng (`-`, `•`, `*`).
 * @param {string} text - Văn bản đầu vào.
 * @param {boolean} [fallbackComma=false] - Có tách theo `,` hoặc `;` khi không có ký tự xuống dòng hay không.
 * @returns {string[]} Mảng các dòng/mục đã làm sạch.
 */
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

// Danh sách các hạng thành viên và ngưỡng chi tiêu tối thiểu (VND)
export const MEMBERSHIP_TIERS = [
  { code: 'NEWBIE', label: 'NEWBIE', minSpend: 0 },
  { code: 'ME_NHUA', label: 'ME_NHUA', minSpend: 3000000 },
  { code: 'NGHIEN_NHUA', label: 'NGHIEN_NHUA', minSpend: 10000000 },
  { code: 'TRUM_NHUA', label: 'TRUM_NHUA', minSpend: 25000000 },
];

// Bảng quy đổi thứ bậc hạng thành viên sang số nguyên để so sánh điều kiện ưu đãi/voucher
export const TIER_RANK = {
  TAT_CA: 0,
  NEWBIE: 0,
  ME_NHUA: 1,
  NGHIEN_NHUA: 2,
  TRUM_NHUA: 3,
};
