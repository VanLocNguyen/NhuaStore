import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import { MessageSquare, X, Send, ExternalLink, Headphones } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { getZaloChatUrl } from '../utils/zalo';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.PROD ? window.location.origin : 'http://localhost:5000');

const QUICK_PROMPTS = [
  'Chính sách đặt cọc Pre-order?',
  'Đổi trả gãy runner cần gì?',
  'Đơn COD trên 3 triệu cần OTP không?',
  'Cách tích điểm và lên hạng thành viên?',
];

export default function ChatWidget() {
  const { user } = useAuth();
  const { showToast } = useCart();
  const location = useLocation();
  const zaloUrl = getZaloChatUrl();

  const [open, setOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const [staffRequested, setStaffRequested] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    {
      sender: 'BOT_FAQ',
      text: 'Xin chào! Mình là Trợ lý Nhựa Store 24/7. Bạn có thể hỏi nhanh về Pre-order, đổi trả runner, COD OTP, hạng thành viên hoặc bấm "Gặp nhân viên tư vấn" / Zalo OA.',
      timestamp: new Date().toISOString(),
    },
  ]);

  const socketRef = useRef(null);
  const roomIdRef = useRef(`room-${Math.random().toString(36).slice(2, 10)}`);
  const bottomRef = useRef(null);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener('open-nhua-chat', handleOpen);
    return () => window.removeEventListener('open-nhua-chat', handleOpen);
  }, []);

  // Kết nối một lần khi người dùng mở chat lần đầu và giữ phiên ổn định khi đóng/mở lại
  useEffect(() => {
    if (!open || socketRef.current) return;

    const token = localStorage.getItem('nhua_access_token');
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      auth: token ? { token } : undefined,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('chat:join', {
        roomId: roomIdRef.current,
        customerName: user?.ho_ten || 'Khách vãng lai',
      });
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('chat:message', (msg) => {
      setMessages((prev) => [...prev, msg]);
    });

    socket.on('chat:system', (sys) => {
      if (sys?.message) {
        setMessages((prev) => [
          ...prev,
          { sender: 'SYSTEM', text: sys.message, timestamp: new Date().toISOString() },
        ]);
      }
    });
  }, [open, user?.ho_ten]);

  useEffect(() => () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const sendText = (rawText) => {
    const text = String(rawText || '').trim();
    if (!text) return;

    if (socketRef.current && connected) {
      socketRef.current.emit('chat:message', {
        roomId: roomIdRef.current,
        sender: 'CUSTOMER',
        text,
      });
    } else {
      const now = new Date().toISOString();
      setMessages((prev) => [
        ...prev,
        { sender: 'CUSTOMER', text, timestamp: now },
        {
          sender: 'BOT_FAQ',
          text: 'Hiện kết nối máy chủ chat đang gián đoạn. Bạn có thể bấm nút "Zalo" bên trên để được nhân viên hỗ trợ trực tiếp ngay nhé!',
          timestamp: now,
        },
      ]);
    }
    setInput('');
  };

  const handleRequestStaff = () => {
    if (socketRef.current && connected) {
      socketRef.current.emit('chat:request_staff', {
        roomId: roomIdRef.current,
        customerName: user?.ho_ten || 'Khách vãng lai',
      });
      setStaffRequested(true);
    } else {
      showToast('Chưa kết nối được máy chủ chat — vui lòng liên hệ qua Zalo OA');
    }
  };

  const handleOpenZaloWithContext = () => {
    if (location.pathname.startsWith('/san-pham/')) {
      const heading = document.querySelector('main h1')?.textContent?.trim();
      const label = heading || location.pathname.replace('/san-pham/', '');
      const contextText = `Mình cần tư vấn sản phẩm Nhựa Store: ${label} (${window.location.href})`;
      navigator.clipboard?.writeText(contextText).catch(() => {});
      showToast(`Đã sao chép tên sản phẩm "${label}" để dán vào Zalo OA!`);
    }
    window.open(zaloUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2.5">
      {open && (
        <div className="flex h-[480px] w-[350px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between bg-brand-navy px-4 py-3 text-white">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-black">
                <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                Hỗ trợ Nhựa Store 24/7
              </div>
              <div className="text-[11px] text-neutral-300">Chatbot FAQ tự động &amp; CSKH trực tiếp</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenZaloWithContext}
                title="Mở Zalo OA (tự sao chép tên sản phẩm đang xem)"
                className="inline-flex items-center gap-1 rounded bg-[#0068FF] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0052CC]"
              >
                Zalo <ExternalLink className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng khung chat"
                className="rounded p-1 text-neutral-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Live Staff Request Bar */}
          <div className="flex items-center justify-between border-b border-neutral-200 bg-brand-orangeSoft/60 px-3 py-1.5 text-[11px]">
            <span className="font-semibold text-brand-navy">
              {staffRequested ? 'Đã gửi yêu cầu kết nối nhân viên CSKH' : 'Cần tư vấn chuyên sâu?'}
            </span>
            <button
              type="button"
              onClick={handleRequestStaff}
              className="inline-flex items-center gap-1 rounded bg-brand-orange px-2.5 py-1 font-bold text-white hover:bg-brand-orangeHover"
            >
              <Headphones className="h-3 w-3" />
              {staffRequested ? 'Nhắc lại CSKH' : 'Gặp nhân viên tư vấn'}
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-2.5 overflow-y-auto bg-neutral-50 p-3 text-xs">
            {messages.map((m, i) => {
              const isMe = m.sender === 'CUSTOMER';
              const isStaffMsg = m.sender === 'STAFF';
              return (
                <div key={i} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  {isStaffMsg && (
                    <span className="mb-0.5 text-[10px] font-bold text-emerald-700">
                      {m.senderName || 'Nhân viên CSKH'}
                    </span>
                  )}
                  <div
                    className={`max-w-[85%] rounded-lg px-3 py-2 leading-relaxed ${
                      isMe
                        ? 'bg-brand-navy text-white'
                        : isStaffMsg
                          ? 'border border-emerald-300 bg-emerald-50 text-emerald-950'
                          : m.sender === 'SYSTEM'
                            ? 'border border-neutral-200 bg-white text-[11px] italic text-neutral-500'
                            : 'border border-neutral-200 bg-white text-neutral-800'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {/* Quick Prompts */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-neutral-200 bg-white px-2.5 py-2 no-scrollbar">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendText(q)}
                className="shrink-0 rounded-full border border-neutral-300 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-brand-navy hover:border-brand-orange hover:text-brand-orange"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendText(input);
            }}
            className="flex items-center gap-1.5 border-t border-neutral-200 bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi về mô hình, đơn hàng..."
              className="flex-1 rounded-md border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-brand-navy focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-orange text-white hover:bg-brand-orangeHover"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Buttons */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleOpenZaloWithContext}
          title="Chat hỗ trợ nhanh qua Zalo OA"
          className="flex h-11 items-center gap-1.5 rounded-full bg-[#0068FF] px-3.5 text-xs font-bold text-white shadow-lg transition hover:scale-105 hover:bg-[#0052CC]"
        >
          Zalo OA
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Mở Chatbot hỗ trợ Nhựa Store"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-navy text-white shadow-xl ring-4 ring-brand-navy/20 transition hover:scale-105 hover:bg-brand-orange"
        >
          {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
        </button>
      </div>
    </div>
  );
}
