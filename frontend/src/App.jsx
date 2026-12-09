/**
 * @file App.jsx
 * @description Component gốc của ứng dụng Nhựa Store.
 * Bọc toàn bộ ứng dụng trong `AuthProvider`, `CartProvider` và `BrowserRouter`,
 * đồng thời định nghĩa bố cục chung (Navbar, nội dung route, Footer, ChatWidget)
 * và bảng định tuyến (routing) kết hợp lazy-loading cho các trang nặng/nội bộ.
 */

import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ChatWidget from './components/ChatWidget';

import HomePage from './pages/HomePage';
import ProductDetailPage from './pages/ProductDetailPage';
import WishlistPage from './pages/WishlistPage';
import ComparePage from './pages/ComparePage';
import CartPage from './pages/CartPage';
import AuthPage from './pages/AuthPage';
import ArticlesPage from './pages/ArticlesPage';
import ArticleDetailPage from './pages/ArticleDetailPage';
import StoreInfoPage from './pages/StoreInfoPage';
import NotFoundPage from './pages/NotFoundPage';

// Lazy-load các trang thanh toán, tài khoản và portal nhân viên/quản trị để giảm kích thước bundle ban đầu
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const CheckoutResultPage = lazy(() => import('./pages/CheckoutResultPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const StaffPortalPage = lazy(() => import('./pages/StaffPortalPage'));
const AdminPortalPage = lazy(() => import('./pages/AdminPortalPage'));

/**
 * Giao diện fallback hiển thị tạm thời trong lúc các trang lazy-load đang tải về.
 * @returns {JSX.Element} Thông báo đang tải giao diện.
 */
function RouteLoader() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 text-center text-xs text-neutral-500">
      Đang tải giao diện...
    </div>
  );
}

/**
 * Component gốc dựng khung trang và cây định tuyến toàn bộ hệ thống.
 * @returns {JSX.Element} Cây ứng dụng Nhựa Store.
 */
export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <div className="flex min-h-screen flex-col bg-[#F5F5F5]">
            <Navbar />
            <div className="flex-1">
              <Suspense fallback={<RouteLoader />}>
                <Routes>
                  {/* Các trang mua sắm công khai */}
                  <Route path="/" element={<HomePage />} />
                  <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
                  <Route path="/yeu-thich" element={<WishlistPage />} />
                  <Route path="/so-sanh" element={<ComparePage />} />
                  <Route path="/gio-hang" element={<CartPage />} />

                  {/* Luồng đặt hàng và kết quả thanh toán */}
                  <Route path="/checkout" element={<CheckoutPage />} />
                  <Route path="/checkout/result" element={<CheckoutResultPage />} />

                  {/* Xác thực và quản lý tài khoản cá nhân */}
                  <Route path="/dang-nhap" element={<AuthPage />} />
                  <Route path="/dang-ky" element={<AuthPage />} />
                  <Route path="/tai-khoan" element={<AccountPage />} />

                  {/* Tin tức và thông tin cửa hàng / chính sách */}
                  <Route path="/tin-tuc" element={<ArticlesPage />} />
                  <Route path="/tin-tuc/:slug" element={<ArticleDetailPage />} />
                  <Route path="/cua-hang" element={<StoreInfoPage />} />
                  <Route path="/chinh-sach" element={<StoreInfoPage />} />

                  {/* Cổng quản trị dành cho nhân viên và admin */}
                  <Route path="/staff/*" element={<StaffPortalPage />} />
                  <Route path="/admin/*" element={<AdminPortalPage />} />

                  {/* Trang 404 mặc định khi không khớp route nào */}
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </div>
            <Footer />
            <ChatWidget />
          </div>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  );
}
