const DEFAULT_ZALO_PHONE = '0945137403';

export function getZaloChatUrl() {
  const customUrl = import.meta.env.VITE_ZALO_URL?.trim();
  if (customUrl) {
    return customUrl;
  }

  const rawPhone = (import.meta.env.VITE_ZALO_PHONE || DEFAULT_ZALO_PHONE).trim();
  const normalizedPhone = rawPhone.replace(/[^\d]/g, '');
  return `https://zalo.me/${normalizedPhone || DEFAULT_ZALO_PHONE}`;
}

export function openZaloChat() {
  window.open(getZaloChatUrl(), '_blank', 'noopener,noreferrer');
}
