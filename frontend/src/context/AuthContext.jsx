/**
 * @file AuthContext.jsx
 * @description Context quản lý trạng thái xác thực và phân quyền người dùng (khách hàng, nhân viên, quản trị viên).
 * Xử lý lưu trữ phiên đăng nhập vào localStorage, tự động đồng bộ thông tin hồ sơ từ `/auth/me`,
 * và lắng nghe sự kiện hết hạn phiên (`nhua:auth-expired`) từ tầng API interceptor.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

/**
 * Provider cung cấp state người dùng và các hành động xác thực (`login`, `logout`, `refreshUser`, `clearLocalAuth`)
 * cho toàn bộ cây component con.
 * @param {{ children: React.ReactNode }} props - Các component con được bọc bởi provider.
 * @returns {JSX.Element} Context provider của AuthContext.
 */
export function AuthProvider({ children }) {
  // Khởi tạo state user từ localStorage để giữ trạng thái đăng nhập tức thì khi tải lại trang
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('nhua_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  /**
   * Xóa sạch token và thông tin người dùng ở phía trình duyệt, đưa trạng thái về chưa đăng nhập.
   */
  const clearLocalAuth = useCallback(() => {
    localStorage.removeItem('nhua_access_token');
    localStorage.removeItem('nhua_refresh_token');
    localStorage.removeItem('nhua_user');
    setUser(null);
  }, []);

  /**
   * Gọi API `/auth/me` để đồng bộ lại thông tin người dùng mới nhất (hạng thành viên, vai trò, điểm tích lũy...).
   * Nếu token hết hạn/không hợp lệ (401/403) sẽ tự động xóa phiên cục bộ.
   */
  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('nhua_access_token');
    if (!token) {
      setUser(null);
      localStorage.removeItem('nhua_user');
      return;
    }
    try {
      const res = await api.get('/auth/me');
      const u = res.data?.data;
      if (u) {
        setUser(u);
        localStorage.setItem('nhua_user', JSON.stringify(u));
      }
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        clearLocalAuth();
      }
    }
  }, [clearLocalAuth]);

  // Đồng bộ hồ sơ người dùng ngay khi ứng dụng khởi chạy
  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Lắng nghe sự kiện phiên đăng nhập hết hạn do axios interceptor phát ra
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('nhua:auth-expired', onExpired);
    return () => window.removeEventListener('nhua:auth-expired', onExpired);
  }, []);

  /**
   * Đăng nhập tài khoản qua API `/auth/login`, lưu access/refresh token và thông tin user vào localStorage,
   * đồng thời gửi kèm giỏ hàng khách vãng lai (`guest_cart`) để backend tự động gộp vào tài khoản.
   * @param {{ email: string, mat_khau: string, guest_cart?: Array }} credentials - Thông tin đăng nhập và giỏ hàng tạm.
   * @returns {Promise<Object>} Phản hồi từ API đăng nhập.
   */
  const login = async ({ email, mat_khau, guest_cart = [] }) => {
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { email, mat_khau, guest_cart });
      const { accessToken, refreshToken, user: loggedUser } = res.data.data;
      localStorage.setItem('nhua_access_token', accessToken);
      localStorage.setItem('nhua_refresh_token', refreshToken);
      localStorage.setItem('nhua_user', JSON.stringify(loggedUser));
      // Xóa giỏ hàng tạm ngay khi đã gộp lên máy chủ để tránh cộng dồn trùng khi đăng nhập lại
      localStorage.removeItem('nhua_guest_cart');
      setUser(loggedUser);
      return res.data;
    } finally {
      setLoading(false);
    }
  };

  /**
   * Đăng xuất khỏi hệ thống: thông báo thu hồi phiên ở backend (bỏ qua nếu lỗi mạng) rồi xóa dữ liệu cục bộ.
   */
  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    clearLocalAuth();
  };

  // Các cờ quyền truy cập dẫn xuất từ thông tin người dùng hiện tại
  const isAuthenticated = Boolean(user);
  const isStaff = user?.vai_tro === 'NHAN_VIEN' || user?.vai_tro === 'QUAN_TRI_VIEN';
  const isAdmin = user?.vai_tro === 'QUAN_TRI_VIEN';

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        isAuthenticated,
        isStaff,
        isAdmin,
        login,
        logout,
        clearLocalAuth,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Custom hook truy cập vào `AuthContext` từ bất kỳ component nào bên trong `AuthProvider`.
 * @returns {Object} Các trạng thái và hàm xử lý xác thực.
 */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được dùng trong AuthProvider');
  return ctx;
}
