/**
 * @file CartContext.jsx
 * @description Context quản lý toàn bộ trạng thái mua sắm phía khách hàng:
 * giỏ hàng (đồng bộ server khi đăng nhập hoặc localStorage khi là khách vãng lai),
 * mua ngay (`buyNowItem`), danh sách yêu thích (wishlist), danh sách so sánh (tối đa 3 sản phẩm),
 * lịch sử sản phẩm đã xem gần đây và thông báo toast toàn cục.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { useAuth } from './AuthContext';

// Các khóa lưu trữ cục bộ trong localStorage / sessionStorage
const CART_STORAGE_KEY = 'nhua_guest_cart';
const BUY_NOW_STORAGE_KEY = 'nhua_buy_now_item';
const COMPARE_STORAGE_KEY = 'nhua_compare_ids';
const WISHLIST_STORAGE_KEY = 'nhua_guest_wishlist';
const RECENT_STORAGE_KEY = 'nhua_recently_viewed';

const CartContext = createContext(null);

/**
 * Provider quản lý giỏ hàng, yêu thích, so sánh, lịch sử xem sản phẩm và toast thông báo.
 * @param {{ children: React.ReactNode }} props - Các component con sử dụng dữ liệu mua sắm.
 * @returns {JSX.Element} Context provider kèm thanh thông báo toast nổi ở góc dưới bên trái.
 */
export function CartProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);

  // Khởi tạo giỏ hàng ban đầu từ localStorage (dành cho khách chưa đăng nhập)
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Khởi tạo sản phẩm "Mua ngay" từ sessionStorage để không bị mất khi chuyển trang sang Checkout
  const [buyNowItem, setBuyNowItemState] = useState(() => {
    try {
      const saved = sessionStorage.getItem(BUY_NOW_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  /**
   * Cập nhật sản phẩm chế độ "Mua ngay" và đồng bộ vào sessionStorage.
   * @param {Object|null} item - Sản phẩm mua ngay hoặc `null` để xóa.
   */
  const setBuyNowItem = useCallback((item) => {
    setBuyNowItemState(item);
    try {
      if (item) sessionStorage.setItem(BUY_NOW_STORAGE_KEY, JSON.stringify(item));
      else sessionStorage.removeItem(BUY_NOW_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Danh sách mã sản phẩm đang chọn để so sánh (lưu ở localStorage)
  const [compareIds, setCompareIds] = useState(() => {
    try {
      const saved = localStorage.getItem(COMPARE_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Danh sách sản phẩm yêu thích (guest dùng localStorage, user đăng nhập đồng bộ từ server)
  const [wishlistItems, setWishlistItems] = useState(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Danh sách sản phẩm đã xem gần đây (tối đa 8 sản phẩm)
  const [recentlyViewed, setRecentlyViewed] = useState(() => {
    try {
      const saved = localStorage.getItem(RECENT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  /**
   * Hiển thị thông báo toast ngắn trong 3 giây và tự hủy hẹn giờ cũ nếu có thông báo mới đè lên.
   * @param {string} msg - Nội dung thông báo cần hiển thị.
   */
  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 3000);
  }, []);

  // Dọn dẹp bộ hẹn giờ toast khi unmount provider
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  /**
   * Tải danh sách sản phẩm trong giỏ hàng từ backend cho người dùng đã đăng nhập.
   */
  const fetchServerCart = useCallback(async () => {
    try {
      const res = await api.get('/cart');
      setCartItems(res.data?.data || []);
    } catch {
      // ignore if offline
    }
  }, []);

  /**
   * Tải danh sách yêu thích từ backend cho người dùng đã đăng nhập.
   */
  const fetchServerWishlist = useCallback(async () => {
    try {
      const res = await api.get('/wishlist');
      setWishlistItems(res.data?.data || []);
    } catch {
      // ignore if offline
    }
  }, []);

  // Tự động chuyển đổi nguồn dữ liệu giỏ hàng & yêu thích giữa server và localStorage khi trạng thái đăng nhập thay đổi
  useEffect(() => {
    if (isAuthenticated) {
      fetchServerCart();
      fetchServerWishlist();
    } else {
      try {
        const savedCart = localStorage.getItem(CART_STORAGE_KEY);
        setCartItems(savedCart ? JSON.parse(savedCart) : []);
        const savedWish = localStorage.getItem(WISHLIST_STORAGE_KEY);
        setWishlistItems(savedWish ? JSON.parse(savedWish) : []);
      } catch {
        setCartItems([]);
        setWishlistItems([]);
      }
    }
  }, [isAuthenticated, fetchServerCart, fetchServerWishlist]);

  // Đồng bộ giỏ hàng khách vãng lai xuống localStorage mỗi khi thay đổi
  useEffect(() => {
    if (!isAuthenticated) {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    }
  }, [cartItems, isAuthenticated]);

  // Đồng bộ danh sách yêu thích khách vãng lai xuống localStorage mỗi khi thay đổi
  useEffect(() => {
    if (!isAuthenticated) {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistItems));
    }
  }, [wishlistItems, isAuthenticated]);

  // Lưu danh sách ID so sánh vào localStorage
  useEffect(() => {
    localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(compareIds));
  }, [compareIds]);

  // Lưu danh sách sản phẩm đã xem gần đây vào localStorage
  useEffect(() => {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentlyViewed));
  }, [recentlyViewed]);

  /**
   * Thêm sản phẩm vào giỏ hàng (gọi API nếu đã đăng nhập, hoặc cập nhật state cục bộ nếu là khách).
   * @param {Object} product - Thông tin sản phẩm cần thêm.
   * @param {number} [quantity=1] - Số lượng cần thêm.
   */
  const addToCart = async (product, quantity = 1) => {
    try {
      if (isAuthenticated) {
        await api.post('/cart', { ma_san_pham: product.ma_san_pham, so_luong: quantity });
        await fetchServerCart();
      } else {
        setCartItems((prev) => {
          const existing = prev.find((i) => i.ma_san_pham === product.ma_san_pham);
          if (existing) {
            return prev.map((i) =>
              i.ma_san_pham === product.ma_san_pham ? { ...i, so_luong: Number(i.so_luong) + quantity } : i
            );
          }
          return [...prev, { ...product, so_luong: quantity }];
        });
      }
      showToast(`Đã thêm "${product.ten_san_pham}" vào giỏ hàng`);
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể thêm vào giỏ hàng');
    }
  };

  /**
   * Cập nhật số lượng của một sản phẩm trong giỏ; nếu số lượng <= 0 thì tự động xóa khỏi giỏ.
   * @param {number|string} maSanPham - Mã sản phẩm cần cập nhật.
   * @param {number} soLuong - Số lượng mới.
   */
  const updateQuantity = async (maSanPham, soLuong) => {
    if (soLuong <= 0) return removeFromCart(maSanPham);
    try {
      if (isAuthenticated) {
        await api.patch(`/cart/${maSanPham}`, { so_luong: soLuong });
        await fetchServerCart();
        return;
      }
      setCartItems((prev) =>
        prev.map((i) => (i.ma_san_pham === maSanPham ? { ...i, so_luong: soLuong } : i))
      );
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật số lượng');
    }
  };

  /**
   * Xóa một sản phẩm cụ thể khỏi giỏ hàng.
   * @param {number|string} maSanPham - Mã sản phẩm cần xóa.
   */
  const removeFromCart = async (maSanPham) => {
    try {
      if (isAuthenticated) {
        await api.delete(`/cart/${maSanPham}`);
        await fetchServerCart();
        return;
      }
      setCartItems((prev) => prev.filter((i) => i.ma_san_pham !== maSanPham));
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể xóa sản phẩm');
    }
  };

  /**
   * Xóa toàn bộ sản phẩm khỏi giỏ hàng (trên cả server hoặc localStorage).
   */
  const clearCart = async () => {
    try {
      if (isAuthenticated) {
        await api.delete('/cart');
        setCartItems([]);
      } else {
        localStorage.removeItem(CART_STORAGE_KEY);
        setCartItems([]);
      }
      showToast('Đã làm trống giỏ hàng');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể làm trống giỏ hàng');
    }
  };

  /**
   * Bật/tắt trạng thái yêu thích (wishlist) của sản phẩm.
   * Đồng bộ qua API `/wishlist/:id` nếu đã đăng nhập hoặc cập nhật mảng cục bộ nếu chưa đăng nhập.
   * @param {Object} product - Sản phẩm cần thêm hoặc gỡ khỏi danh sách yêu thích.
   */
  const toggleWishlist = async (product) => {
    const id = product.ma_san_pham;
    const exists = wishlistItems.some((item) => item.ma_san_pham === id);
    if (isAuthenticated) {
      try {
        const res = await api.post(`/wishlist/${id}`);
        await fetchServerWishlist();
        showToast(
          res.data?.data?.liked
            ? `Đã lưu "${product.ten_san_pham}" vào Yêu thích`
            : `Đã bỏ "${product.ten_san_pham}" khỏi Yêu thích`
        );
      } catch (err) {
        showToast(err?.response?.data?.message || 'Không thể cập nhật Yêu thích');
      }
      return;
    }

    if (exists) {
      setWishlistItems((prev) => prev.filter((item) => item.ma_san_pham !== id));
      showToast(`Đã bỏ "${product.ten_san_pham}" khỏi Yêu thích`);
    } else {
      setWishlistItems((prev) => [product, ...prev]);
      showToast(`Đã lưu "${product.ten_san_pham}" vào Yêu thích`);
    }
  };

  /**
   * Thêm hoặc bỏ mã sản phẩm khỏi danh sách so sánh (giới hạn tối đa 3 sản phẩm cùng lúc).
   * @param {number|string} maSanPham - Mã sản phẩm cần bật/tắt so sánh.
   */
  const toggleCompare = (maSanPham) => {
    setCompareIds((prev) => {
      if (prev.includes(maSanPham)) {
        showToast('Đã bỏ sản phẩm khỏi danh sách so sánh');
        return prev.filter((id) => id !== maSanPham);
      }
      if (prev.length >= 3) {
        showToast('Chỉ được so sánh tối đa 3 sản phẩm cùng lúc');
        return prev;
      }
      showToast(`Đã thêm vào so sánh (${prev.length + 1}/3)`);
      return [...prev, maSanPham];
    });
  };

  /**
   * Ghi nhận sản phẩm vừa xem lên đầu danh sách lịch sử xem gần đây, loại bỏ bản trùng và giới hạn tối đa 8 mục.
   * @param {Object} product - Đối tượng sản phẩm vừa được người dùng mở xem chi tiết.
   */
  const recordRecentlyViewed = useCallback((product) => {
    if (!product?.ma_san_pham) return;
    setRecentlyViewed((prev) => {
      const cleaned = prev.filter((p) => p.ma_san_pham !== product.ma_san_pham);
      return [
        {
          ma_san_pham: product.ma_san_pham,
          ten_san_pham: product.ten_san_pham,
          duong_dan_slug: product.duong_dan_slug,
          ten_thuong_hieu: product.ten_thuong_hieu,
          cap_do_grade: product.cap_do_grade,
          ti_le_scale: product.ti_le_scale,
          gia_niem_yet: product.gia_niem_yet,
          gia_khuyen_mai: product.gia_khuyen_mai,
          gia_flash_sale: product.gia_flash_sale,
          dang_flash_sale: product.dang_flash_sale,
          la_pre_order: product.la_pre_order,
          trang_thai_hang: product.trang_thai_hang,
          tien_coc_pre_order: product.tien_coc_pre_order,
          ty_le_coc_pre_order: product.ty_le_coc_pre_order,
          so_slot_pre_order: product.so_slot_pre_order,
          so_luong_kha_dung: product.so_luong_kha_dung,
          anh_chinh: product.anh_chinh || product.hinh_anh?.[0]?.duong_dan_anh,
        },
        ...cleaned,
      ].slice(0, 8);
    });
  }, []);

  // Danh sách ID yêu thích (tiện tra cứu nhanh) và tổng số lượng sản phẩm trong giỏ hàng
  const wishlistIds = wishlistItems.map((i) => i.ma_san_pham);
  const totalCount = cartItems.reduce((sum, item) => sum + Number(item.so_luong || 0), 0);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        totalCount,
        buyNowItem,
        setBuyNowItem,
        compareIds,
        toggleCompare,
        setCompareIds,
        wishlistItems,
        wishlistIds,
        toggleWishlist,
        fetchServerWishlist,
        recentlyViewed,
        recordRecentlyViewed,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        fetchServerCart,
        showToast,
      }}
    >
      {children}
      {/* Thông báo toast nổi dùng chung toàn ứng dụng */}
      {toastMsg && (
        <div className="fixed bottom-5 left-5 z-50 max-w-sm rounded-md border border-brand-orange/40 bg-brand-navy px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          {toastMsg}
        </div>
      )}
    </CartContext.Provider>
  );
}

/**
 * Custom hook truy cập vào `CartContext` từ bất kỳ component nào bên trong `CartProvider`.
 * @returns {Object} Dữ liệu và phương thức thao tác giỏ hàng, yêu thích, so sánh, lịch sử xem và toast.
 */
export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart phải được dùng trong CartProvider');
  return ctx;
}
