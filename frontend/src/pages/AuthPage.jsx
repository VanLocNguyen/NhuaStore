/**
 * @file AuthPage.jsx
 * @description Trang xác thực tài khoản người dùng Nhựa Store.
 * Hỗ trợ đầy đủ 5 luồng trạng thái: Đăng nhập (login), Đăng ký (register),
 * Xác thực OTP 6 số kích hoạt tài khoản (otp), Quên mật khẩu (forgot),
 * và Đặt lại mật khẩu mới bằng OTP (reset). Tự động gộp giỏ hàng khách khi đăng nhập.
 */

import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

/**
 * Component trang Đăng nhập / Đăng ký / Xác thực OTP / Khôi phục mật khẩu.
 * Đồng bộ chế độ hiển thị với đường dẫn URL (`/dang-nhap`, `/dang-ky`) và chuyển hướng
 * về tham số `redirect` sau khi đăng nhập thành công.
 *
 * @returns {JSX.Element} Giao diện cổng thành viên Nhựa Store.
 */
export default function AuthPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();
  const { cartItems, showToast } = useCart();

  // State quản lý chế độ màn hình, dữ liệu các form, 6 ô mã OTP và trạng thái gửi request
  const [mode, setMode] = useState(location.pathname === '/dang-ky' ? 'register' : 'login'); // 'login' | 'register' | 'otp' | 'forgot' | 'reset'
  const [loginForm, setLoginForm] = useState({ email: '', mat_khau: '' });
  const [regForm, setRegForm] = useState({ ho_ten: '', email: '', so_dien_thoai: '', mat_khau: '' });
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendSec, setResendSec] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Đồng bộ tab đăng nhập / đăng ký khi người dùng điều hướng qua đường dẫn URL
  useEffect(() => {
    if (location.pathname === '/dang-ky') setMode('register');
    else if (location.pathname === '/dang-nhap' && mode === 'register') setMode('login');
  }, [location.pathname]);

  // Nếu người dùng đã đăng nhập sẵn thì chuyển hướng thẳng tới trang đích
  useEffect(() => {
    if (isAuthenticated) navigate(redirect, { replace: true });
  }, [isAuthenticated, navigate, redirect]);

  // Bộ đếm ngược thời gian chờ (cooldown) gửi lại mã OTP mỗi 1 giây
  useEffect(() => {
    if (resendSec <= 0) return undefined;
    const t = setInterval(() => setResendSec((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [resendSec]);

  /**
   * Xử lý submit form đăng nhập.
   * Gửi kèm danh sách giỏ hàng khách (`guest_cart`) để backend gộp vào giỏ tài khoản.
   * Nếu tài khoản chưa xác thực OTP (HTTP 403), tự động chuyển sang màn hình nhập OTP.
   *
   * @param {React.FormEvent} e - Sự kiện submit form.
   */
  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      // Chuẩn hóa giỏ hàng tạm ở client để đồng bộ lên server khi đăng nhập thành công
      const guestCart = cartItems.map((i) => ({ ma_san_pham: i.ma_san_pham, so_luong: Number(i.so_luong || 1) }));
      await login({ email: loginForm.email, mat_khau: loginForm.mat_khau, guest_cart: guestCart });
      showToast('Đăng nhập thành công!');
      navigate(redirect, { replace: true });
    } catch (err) {
      const msg = err?.response?.data?.message || 'Đăng nhập thất bại';
      setError(msg);
      // Trường hợp tài khoản chưa kích hoạt OTP -> mở trực tiếp bước xác thực OTP
      if (err?.response?.status === 403 && msg.toLowerCase().includes('xác thực')) {
        setOtpEmail(loginForm.email);
        setMode('otp');
      }
    } finally {
      setBusy(false);
    }
  };

  /**
   * Xử lý submit form đăng ký tài khoản mới.
   * Gọi API `POST /auth/register`, khởi tạo bộ đếm 60s và chuyển sang màn hình xác thực OTP.
   *
   * @param {React.FormEvent} e - Sự kiện submit form.
   */
  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/register', regForm);
      setOtpEmail(regForm.email);
      setOtpDigits(['', '', '', '', '', '']);
      setResendSec(60);
      setMode('otp');
      showToast('Đã gửi mã OTP 6 số (hiệu lực 5 phút) tới Email!');
    } catch (err) {
      setError(err?.response?.data?.message || 'Đăng ký thất bại');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Xử lý thay đổi giá trị trong 6 ô nhập mã OTP.
   * Chỉ giữ lại chữ số, hỗ trợ dán (paste) nguyên chuỗi 6 số và tự động focus ô kế tiếp.
   *
   * @param {number} idx - Vị trí ô OTP hiện tại (0..5).
   * @param {string} rawVal - Giá trị người dùng vừa nhập hoặc dán.
   */
  const handleOtpChange = (idx, rawVal) => {
    const clean = rawVal.replace(/\D/g, '');
    // Nếu dán nhiều chữ số cùng lúc thì phân bổ lần lượt vào 6 ô
    if (clean.length > 1) {
      const next = Array.from({ length: 6 }, (_, i) => clean[i] || '');
      setOtpDigits(next);
      document.getElementById(`otp-box-${Math.min(5, clean.length)}`)?.focus();
      return;
    }
    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    // Tự động chuyển con trỏ sang ô tiếp theo sau khi nhập 1 chữ số
    if (clean && idx < 5) document.getElementById(`otp-box-${idx + 1}`)?.focus();
  };

  /**
   * Xử lý phím Backspace trong các ô OTP để xóa lùi và focus về ô liền trước
   * khi ô hiện tại đang rỗng.
   *
   * @param {number} idx - Vị trí ô OTP hiện tại (0..5).
   * @param {React.KeyboardEvent} e - Sự kiện bàn phím.
   */
  const handleOtpKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      const next = [...otpDigits];
      next[idx - 1] = '';
      setOtpDigits(next);
      document.getElementById(`otp-box-${idx - 1}`)?.focus();
    }
  };

  /**
   * Xác thực mã OTP 6 số kích hoạt tài khoản đăng ký qua `POST /auth/verify-otp`.
   * Khi thành công, điền sẵn email và quay về form đăng nhập.
   *
   * @param {React.FormEvent} e - Sự kiện submit form.
   */
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length < 6) {
      setError('Vui lòng nhập đủ 6 chữ số OTP.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/verify-otp', { email: otpEmail, otp_code: code });
      showToast('Xác thực OTP thành công! Bạn có thể đăng nhập ngay.');
      setLoginForm((f) => ({ ...f, email: otpEmail }));
      setMode('login');
    } catch (err) {
      setError(err?.response?.data?.message || 'Mã OTP không chính xác');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Gửi lại mã OTP kích hoạt tài khoản qua `POST /auth/resend-otp` sau khi hết thời gian chờ.
   */
  const handleResendOtp = async () => {
    if (resendSec > 0 || !otpEmail) return;
    try {
      await api.post('/auth/resend-otp', { email: otpEmail });
      setResendSec(60);
      showToast('Đã gửi lại mã OTP 6 số mới!');
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể gửi lại OTP');
    }
  };

  /**
   * Gửi yêu cầu nhận mã OTP khôi phục mật khẩu qua `POST /auth/forgot-password`
   * và chuyển sang màn hình nhập OTP + mật khẩu mới (`reset`).
   *
   * @param {React.FormEvent} e - Sự kiện submit form hoặc click nút gửi lại OTP.
   */
  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/forgot-password', { email: forgotEmail });
      setOtpDigits(['', '', '', '', '', '']);
      setResetNewPw('');
      setResendSec(60);
      setMode('reset');
      showToast('Đã gửi mã OTP 6 số khôi phục mật khẩu tới Email!');
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể gửi mã OTP khôi phục mật khẩu');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Kiểm tra hợp lệ OTP 6 số + mật khẩu mới (tối thiểu 6 ký tự) và gọi `POST /auth/reset-password`.
   * Đặt lại thành công sẽ chuyển về màn hình đăng nhập với email điền sẵn.
   *
   * @param {React.FormEvent} e - Sự kiện submit form.
   */
  const handleResetSubmit = async (e) => {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length < 6) {
      setError('Vui lòng nhập đủ 6 chữ số OTP.');
      return;
    }
    if (resetNewPw.length < 6) {
      setError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/reset-password', {
        email: forgotEmail,
        otp_code: code,
        mat_khau_moi: resetNewPw,
      });
      showToast('Đặt lại mật khẩu thành công! Vui lòng đăng nhập.');
      setLoginForm({ email: forgotEmail, mat_khau: '' });
      setMode('login');
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể đặt lại mật khẩu');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-neutral-200 bg-white lg:grid-cols-12">
        {/* Cột trái: Thông tin thương hiệu & quyền lợi thành viên */}
        <div className="flex flex-col justify-between border-b border-neutral-200 bg-brand-navy p-6 text-white sm:p-8 lg:col-span-5 lg:border-b-0 lg:border-r">
          <div>
            <img
              src="/logo-nhua-store.jpg"
              alt="Nhựa Store"
              className="h-14 w-14 rounded border border-neutral-700 object-cover"
            />
            <div className="mt-4 inline-block rounded bg-brand-orange/20 px-2.5 py-1 font-mono text-xs font-bold text-brand-orange">
              MEMBER PORTAL // NHỰA STORE
            </div>
            <h1 className="mt-3 text-2xl font-black leading-snug tracking-tight">
              Tài khoản thành viên mô hình lắp ráp chính hãng
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-neutral-300">
              Đồng bộ giỏ hàng, giữ slot Pre-order qua MoMo, tích điểm 4 hạng thành viên (NEWBIE → ME_NHUA → NGHIEN_NHUA → TRUM_NHUA) và bảo hành part lỗi 7 ngày.
            </p>
            <ul className="mt-6 space-y-2.5 text-xs text-neutral-300">
              <li>• Xác thực OTP 6 số (hiệu lực 5 phút), tự khóa 15 phút khi sai 5 lần.</li>
              <li>• Quy đổi 10.000đ chi tiêu = 1 điểm tích lũy.</li>
              <li>• Địa chỉ giao hàng 2 cấp (Phường/Xã – Tỉnh/Thành phố).</li>
            </ul>
          </div>
          <div className="mt-8 border-t border-neutral-800 pt-4 font-mono text-[11px] text-neutral-400">
            JWT + Refresh Token • Bcrypt • Rate-Limit OTP
          </div>
        </div>

        {/* Cột phải: Khu vực hiển thị form theo từng chế độ xác thực */}
        <div className="p-6 sm:p-8 lg:col-span-7">
          {/* Thanh tab chuyển đổi nhanh giữa Đăng nhập và Đăng ký */}
          {(mode === 'login' || mode === 'register') && (
            <div className="mb-6 grid grid-cols-2 rounded-md border border-neutral-200 bg-neutral-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`rounded py-2 transition ${
                  mode === 'login' ? 'bg-white text-brand-navy shadow-sm' : 'text-neutral-500'
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); }}
                className={`rounded py-2 transition ${
                  mode === 'register' ? 'bg-white text-brand-navy shadow-sm' : 'text-neutral-500'
                }`}
              >
                Đăng ký tài khoản
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-md border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {/* Form đăng nhập */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-lg font-black text-brand-navy">Đăng nhập tài khoản</h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Mật khẩu mẫu seed: <code className="font-mono font-bold text-brand-orange">NhuaStore@123</code> (VD: <code>loc.nguyen@example.com</code>, <code>nhanvien@nhuastore.vn</code>, <code>admin@nhuastore.vn</code>)
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-neutral-800">Email</label>
                <input
                  type="email"
                  required
                  value={loginForm.email}
                  onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  placeholder="loc.nguyen@example.com"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2.5 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-neutral-800">Mật khẩu</label>
                <input
                  type="password"
                  required
                  value={loginForm.mat_khau}
                  onChange={(e) => setLoginForm({ ...loginForm, mat_khau: e.target.value })}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2.5 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(loginForm.email);
                    setError('');
                    setMode('forgot');
                  }}
                  className="text-xs font-semibold text-brand-orange hover:underline"
                >
                  Quên mật khẩu?
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-brand-navy py-2.5 text-xs font-bold text-white transition hover:bg-brand-orange disabled:opacity-50"
              >
                {busy ? 'Đang đăng nhập...' : 'Đăng nhập ngay'}
              </button>
            </form>
          )}

          {/* Form quên mật khẩu (nhập email nhận OTP) */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(''); }}
                  className="text-xs font-semibold text-neutral-500 hover:text-brand-navy"
                >
                  ← Quay lại đăng nhập
                </button>
                <h2 className="mt-2 text-lg font-black text-brand-navy">Quên mật khẩu</h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Nhập email tài khoản của bạn để nhận mã OTP 6 số khôi phục mật khẩu (hiệu lực 5 phút).
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-neutral-800">Email tài khoản *</label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="loc.nguyen@example.com"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2.5 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-brand-orange py-2.5 text-xs font-bold text-white transition hover:bg-brand-orangeHover disabled:opacity-50"
              >
                {busy ? 'Đang gửi OTP...' : 'Gửi mã OTP khôi phục →'}
              </button>
            </form>
          )}

          {/* Form đặt lại mật khẩu mới bằng mã OTP 6 số */}
          {mode === 'reset' && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setError(''); }}
                  className="text-xs font-semibold text-neutral-500 hover:text-brand-navy"
                >
                  ← Đổi email nhận OTP
                </button>
                <h2 className="mt-2 text-lg font-black text-brand-navy">Đặt lại mật khẩu mới</h2>
                <p className="mt-0.5 text-xs text-neutral-600">
                  Nhập mã OTP 6 số gửi đến <strong className="text-brand-navy">{forgotEmail}</strong> và mật khẩu mới.
                </p>
              </div>

              <div className="flex max-w-sm items-center justify-between gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-box-${idx}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    className={`h-12 w-11 rounded-md border-2 text-center font-mono text-lg font-black text-brand-navy focus:border-brand-orange focus:outline-none sm:h-14 sm:w-12 ${
                      digit ? 'border-brand-navy bg-neutral-50' : 'border-neutral-300 bg-white'
                    }`}
                  />
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-neutral-800">Mật khẩu mới (tối thiểu 6 ký tự) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetNewPw}
                  onChange={(e) => setResetNewPw(e.target.value)}
                  placeholder="Nhập mật khẩu mới..."
                  className="w-full rounded-md border border-neutral-300 px-3 py-2.5 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-md bg-brand-navy px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                >
                  {busy ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
                </button>
                <button
                  type="button"
                  disabled={resendSec > 0 || busy}
                  onClick={handleForgotSubmit}
                  className="rounded-md border border-neutral-300 px-3.5 py-2.5 text-xs font-semibold text-neutral-700 hover:border-brand-navy disabled:opacity-40"
                >
                  {resendSec > 0 ? `Gửi lại sau ${resendSec}s` : 'Gửi lại OTP'}
                </button>
              </div>
            </form>
          )}

          {/* Form đăng ký tài khoản mới */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h2 className="text-lg font-black text-brand-navy">Tạo tài khoản Nhựa Store</h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Mã OTP 6 số sẽ được gửi qua Email để kích hoạt tài khoản.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-neutral-800">Họ và tên *</label>
                  <input
                    type="text"
                    required
                    value={regForm.ho_ten}
                    onChange={(e) => setRegForm({ ...regForm, ho_ten: e.target.value })}
                    className="w-full rounded-md border border-neutral-300 px-3 py-2 text-xs focus:border-brand-navy focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-neutral-800">Số điện thoại</label>
                  <input
                    type="tel"
                    value={regForm.so_dien_thoai}
                    onChange={(e) => setRegForm({ ...regForm, so_dien_thoai: e.target.value })}
                    className="w-full rounded-md border border-neutral-300 px-3 py-2 text-xs focus:border-brand-navy focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-neutral-800">Email nhận OTP *</label>
                <input
                  type="email"
                  required
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-neutral-800">Mật khẩu (tối thiểu 6 ký tự) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regForm.mat_khau}
                  onChange={(e) => setRegForm({ ...regForm, mat_khau: e.target.value })}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-xs focus:border-brand-navy focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-brand-orange py-2.5 text-xs font-bold text-white transition hover:bg-brand-orangeHover disabled:opacity-50"
              >
                {busy ? 'Đang gửi OTP...' : 'Đăng ký & Nhận mã OTP 6 số →'}
              </button>
            </form>
          )}

          {/* Form nhập mã OTP 6 số kích hoạt tài khoản */}
          {mode === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs font-semibold text-neutral-500 hover:text-brand-navy"
                >
                  ← Quay lại đăng nhập
                </button>
                <h2 className="mt-2 text-lg font-black text-brand-navy">Xác thực mã OTP 6 số</h2>
                <p className="mt-1 text-xs text-neutral-600">
                  Nhập mã OTP 6 số gửi đến <strong className="text-brand-navy">{otpEmail}</strong> (hiệu lực 5 phút).
                </p>
              </div>

              <div className="flex max-w-sm items-center justify-between gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-box-${idx}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    className={`h-12 w-11 rounded-md border-2 text-center font-mono text-lg font-black text-brand-navy focus:border-brand-orange focus:outline-none sm:h-14 sm:w-12 ${
                      digit ? 'border-brand-navy bg-neutral-50' : 'border-neutral-300 bg-white'
                    }`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-md bg-brand-navy px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-orange disabled:opacity-50"
                >
                  {busy ? 'Đang xác thực...' : 'Xác nhận OTP'}
                </button>
                <button
                  type="button"
                  disabled={resendSec > 0}
                  onClick={handleResendOtp}
                  className="rounded-md border border-neutral-300 px-3.5 py-2.5 text-xs font-semibold text-neutral-700 hover:border-brand-navy disabled:opacity-40"
                >
                  {resendSec > 0 ? `Gửi lại sau ${resendSec}s` : 'Gửi lại mã OTP'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
