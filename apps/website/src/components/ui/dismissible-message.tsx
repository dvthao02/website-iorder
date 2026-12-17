"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";

import { Message, type MessageProps } from "./message";

// Message có nút đóng (closable) và/hoặc tự ẩn sau `life` mili giây, như PrimeVue. Chữ nút đóng do nơi gọi truyền vào (đã dịch).
export function DismissibleMessage({ closeLabel, life, onClose, ...props }: Omit<MessageProps, "action"> & { closeLabel?: string; life?: number; onClose?: () => void }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!life || !open) return;
    const timer = window.setTimeout(() => { setOpen(false); onClose?.(); }, life);
    return () => window.clearTimeout(timer);
  }, [life, open, onClose]);
  if (!open) return null;
  const close = () => { setOpen(false); onClose?.(); };
  return <Message {...props} action={closeLabel ? <button aria-label={closeLabel} className="message__close" onClick={close} title={closeLabel} type="button"><X aria-hidden="true" size={16} /></button> : undefined} />;
}
