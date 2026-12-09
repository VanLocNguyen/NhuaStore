import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('nhua_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  const clearLocalAuth = useCallback(() => {
    localStorage.removeItem('nhua_access_token');
    localStorage.removeItem('nhua_refresh_token');
    localStorage.removeItem('nhua_user');
    setUser(null);
  }, []);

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

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('nhua:auth-expired', onExpired);
    return () => window.removeEventListener('nhua:auth-expired', onExpired);
  }, []);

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

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    clearLocalAuth();
  };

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

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được dùng trong AuthProvider');
  return ctx;
}
