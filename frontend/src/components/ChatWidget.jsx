import { useEffect } from 'react';
import { getZaloChatUrl, openZaloChat } from '../utils/zalo';

function ZaloIcon({ className = 'h-7 w-7' }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M24 5C13.507 5 5 12.64 5 22.065c0 5.34 2.742 10.104 7.032 13.237-.24 2.755-1.45 5.452-1.56 5.69-.196.428.083.888.532.78 2.917-.704 5.95-2.067 7.775-3.164A21.37 21.37 0 0 0 24 39.13c10.493 0 19-7.64 19-17.065S34.493 5 24 5Z"
        fill="currentColor"
      />
      <text
        x="24"
        y="26.5"
        textAnchor="middle"
        fill="#0068FF"
        fontSize="12.5"
        fontWeight="800"
        fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      >
        Zalo
      </text>
    </svg>
  );
}

export default function ChatWidget() {
  const zaloUrl = getZaloChatUrl();

  useEffect(() => {
    const handleOpen = () => openZaloChat();
    window.addEventListener('open-nhua-chat', handleOpen);
    return () => window.removeEventListener('open-nhua-chat', handleOpen);
  }, []);

  return (
    <div className="group fixed bottom-5 right-5 z-50 flex items-center">
      <span className="pointer-events-none mr-3 hidden rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100 sm:inline-block sm:translate-x-1">
        Chat hỗ trợ qua Zalo
      </span>

      <a
        href={zaloUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Hỗ trợ khách hàng qua Zalo"
        title="Chat hỗ trợ qua Zalo"
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#0068FF] text-white shadow-xl ring-4 ring-[#0068FF]/20 transition duration-200 hover:scale-105 hover:bg-[#0052CC] focus:outline-none focus:ring-4 focus:ring-[#0068FF]/40"
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 animate-ping rounded-full bg-[#0068FF]/35"
        />
        <ZaloIcon className="h-8 w-8" />
      </a>
    </div>
  );
}
