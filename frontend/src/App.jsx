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
import CheckoutPage from './pages/CheckoutPage';
import AuthPage from './pages/AuthPage';
import AccountPage from './pages/AccountPage';
import ArticlesPage from './pages/ArticlesPage';
import ArticleDetailPage from './pages/ArticleDetailPage';
import StaffPortalPage from './pages/StaffPortalPage';
import AdminPortalPage from './pages/AdminPortalPage';

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <div className="flex min-h-screen flex-col bg-[#F5F5F5]">
            <Navbar />
            <div className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
                <Route path="/yeu-thich" element={<WishlistPage />} />
                <Route path="/so-sanh" element={<ComparePage />} />
                <Route path="/gio-hang" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/dang-nhap" element={<AuthPage />} />
                <Route path="/dang-ky" element={<AuthPage />} />
                <Route path="/tai-khoan" element={<AccountPage />} />
                <Route path="/tin-tuc" element={<ArticlesPage />} />
                <Route path="/tin-tuc/:slug" element={<ArticleDetailPage />} />
                <Route path="/staff/*" element={<StaffPortalPage />} />
                <Route path="/admin/*" element={<AdminPortalPage />} />
              </Routes>
            </div>
            <Footer />
            <ChatWidget />
          </div>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  );
}
