/**
 * @file api.js
 * @description Cấu hình Axios client dùng chung cho toàn bộ frontend Nhựa Store.
 * Tự động đính kèm JWT access token vào header Authorization và xử lý cơ chế
 * tự động làm mới token (refresh token) có hàng đợi (queue) khi gặp lỗi 401.
 */

import axios from 'axios';

// Xác định base URL của backend API theo biến môi trường hoặc chế độ chạy (prod/dev)
const API_BASE_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

/**
 * Request interceptor: tự động lấy access token từ localStorage và gắn vào header `Authorization`.
 */
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('nhua_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Cờ khóa và hàng đợi các request đang chờ access token mới để tránh gọi `/auth/refresh` song song
let isRefreshing = false;
let pendingQueue = [];

/**
 * Giải phóng toàn bộ hàng đợi request đang chờ kết quả làm mới token.
 * @param {Error|null} error - Lỗi phát sinh khi refresh thất bại (nếu có).
 * @param {string|null} [newAccessToken=null] - Access token mới để các request đang chờ tiếp tục gửi lại.
 */
function flushQueue(error, newAccessToken = null) {
  pendingQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(newAccessToken);
  });
  pendingQueue = [];
}

/**
 * Xóa toàn bộ thông tin phiên đăng nhập lưu trong localStorage và phát sự kiện
 * `nhua:auth-expired` để `AuthContext` đồng bộ cập nhật state người dùng về null.
 */
function clearStoredSession() {
  localStorage.removeItem('nhua_access_token');
  localStorage.removeItem('nhua_refresh_token');
  localStorage.removeItem('nhua_user');
  window.dispatchEvent(new Event('nhua:auth-expired'));
}

/**
 * Response interceptor: chặn lỗi 401 (hết hạn access token), tự động gọi `/auth/refresh`
 * để cấp token mới, đồng thời xếp hàng các request đồng thời rồi gửi lại request gốc.
 */
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const url = String(originalRequest?.url || '');

    // Không tự refresh cho các endpoint đăng nhập / refresh hoặc request đã retry
    if (
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      url.includes('/auth/login') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/register')
    ) {
      return Promise.reject(error);
    }

    // Kiểm tra refresh token; nếu không có thì xóa phiên cục bộ (nếu còn sót) và báo lỗi
    const refreshToken = localStorage.getItem('nhua_refresh_token');
    if (!refreshToken) {
      if (localStorage.getItem('nhua_access_token')) {
        clearStoredSession();
      }
      return Promise.reject(error);
    }

    // Nếu đang có tiến trình refresh khác chạy, đưa request hiện tại vào hàng đợi chờ token mới
    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        pendingQueue.push({ resolve, reject });
      }).then((token) => {
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
      });
    }

    // Đánh dấu request đã thử lại và khóa tiến trình refresh
    originalRequest._retry = true;
    isRefreshing = true;

    try {
      // Dùng axios gốc (không qua interceptor) để gọi endpoint làm mới token
      const res = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 });
      const { accessToken, refreshToken: nextRefreshToken } = res.data?.data || {};
      if (!accessToken) throw new Error('Thiếu access token mới');

      // Lưu cặp token mới vào localStorage
      localStorage.setItem('nhua_access_token', accessToken);
      if (nextRefreshToken) {
        localStorage.setItem('nhua_refresh_token', nextRefreshToken);
      }

      // Đánh thức các request đang đợi và thực thi lại request ban đầu
      flushQueue(null, accessToken);
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    } catch (refreshErr) {
      // Refresh thất bại: hủy hàng đợi và đăng xuất phiên hiện tại
      flushQueue(refreshErr, null);
      clearStoredSession();
      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  }
);

export default api;
