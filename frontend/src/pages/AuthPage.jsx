import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();
  const { cartItems, fetchServerCart, fetchServerWishlist, showToast } = useCart();

  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'otp'
  const [loginForm, setLoginForm] = useState({ email: '', mat_khau: '' });
  const [regForm, setRegForm] = useState({ ho_ten: '', email: '', so_dien_thoai: '', mat_khau: '' });
  const [otpEmail, setOtpEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendSec, setResendSec] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isAuthenticated) navigate(redirect, { replace: true });
  }, [isAuthenticated, navigate, redirect]);

  useEffect(() => {
    if (resendSec <= 0) return undefined;
    const t = setInterval(() => setResendSec((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [resendSec]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const guestCart = cartItems.map((i) => ({ ma_san_pham: i.ma_san_pham, so_luong: Number(i.so_luong || 1) }));
      await login({ email: loginForm.email, mat_khau: loginForm.mat_khau, guest_cart: guestCart });
      await Promise.all([fetchServerCart(), fetchServerWishlist()]);
      showToast('Đăng nhập thành công!');
      navigate(redirect, { replace: true });
    } catch (err) {
      const msg = err?.response?.data?.message || 'Đăng nhập thất bại';
      setError(msg);
      if (err?.response?.status === 403 && msg.toLowerCase().includes('xác thực')) {
        setOtpEmail(loginForm.email);
        setMode('otp');
      }
    } finally {
      setBusy(false);
    }
  };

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

  const handleOtpChange = (idx, rawVal) => {
    const clean = rawVal.replace(/\D/g, '');
    if (clean.length > 1) {
      const next = Array.from({ length: 6 }, (_, i) => clean[i] || '');
      setOtpDigits(next);
      document.getElementById(`otp-box-${Math.min(5, clean.length)}`)?.focus();
      return;
    }
    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    if (clean && idx < 5) document.getElementById(`otp-box-${idx + 1}`)?.focus();
  };

  const handleOtpKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      const next = [...otpDigits];
      next[idx - 1] = '';
      setOtpDigits(next);
      document.getElementById(`otp-box-${idx - 1}`)?.focus();
    }
  };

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

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-neutral-200 bg-white lg:grid-cols-12">
        {/* Left Brand Panel */}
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

        {/* Right Form Panel */}
        <div className="p-6 sm:p-8 lg:col-span-7">
          {mode !== 'otp' && (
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
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-brand-navy py-2.5 text-xs font-bold text-white transition hover:bg-brand-orange disabled:opacity-50"
              >
                {busy ? 'Đang đăng nhập...' : 'Đăng nhập ngay'}
              </button>
            </form>
          )}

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
