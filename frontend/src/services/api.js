import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('nhua_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let pendingQueue = [];

function flushQueue(error, newAccessToken = null) {
  pendingQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(newAccessToken);
  });
  pendingQueue = [];
}

function clearStoredSession() {
  localStorage.removeItem('nhua_access_token');
  localStorage.removeItem('nhua_refresh_token');
  localStorage.removeItem('nhua_user');
  window.dispatchEvent(new Event('nhua:auth-expired'));
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const url = String(originalRequest?.url || '');

    // Không tự refresh cho các endpoint đăng nhập / refresh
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

    const refreshToken = localStorage.getItem('nhua_refresh_token');
    if (!refreshToken) {
      if (localStorage.getItem('nhua_access_token')) {
        clearStoredSession();
      }
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        pendingQueue.push({ resolve, reject });
      }).then((token) => {
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const res = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 });
      const { accessToken, refreshToken: nextRefreshToken } = res.data?.data || {};
      if (!accessToken) throw new Error('Thiếu access token mới');

      localStorage.setItem('nhua_access_token', accessToken);
      if (nextRefreshToken) {
        localStorage.setItem('nhua_refresh_token', nextRefreshToken);
      }

      flushQueue(null, accessToken);
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    } catch (refreshErr) {
      flushQueue(refreshErr, null);
      clearStoredSession();
      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  }
);

export default api;
