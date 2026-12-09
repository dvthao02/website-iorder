"use client";

import { Check, Copy } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { useT } from "./messages-provider";

// Chép số tài khoản vào bộ nhớ tạm. Trang chạy http (mạng nội bộ) không có Clipboard API thì dùng cách chép dự phòng.
async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  }
}

/** `compact`: chỉ hiện biểu tượng (dùng trong thẻ tài khoản ở chân trang); mặc định là nút có chữ. */
export function BankCopyButton({ value, compact = false }: { value: string; compact?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    if (!await copyText(value)) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  const label = copied ? t("bank.copied") : t("bank.copy");
  if (compact) return <button aria-label={label} aria-live="polite" className="inline-grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-brand-50 hover:text-brand-700" onClick={copy} title={label} type="button">{copied ? <Check aria-hidden="true" size={17} /> : <Copy aria-hidden="true" size={17} />}</button>;
  return <button aria-live="polite" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-small font-semibold text-ink transition hover:border-brand-300 hover:text-brand-700" onClick={copy} type="button">
    {copied ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
    {copied ? t("bank.copied") : t("bank.copy")}
  </button>;
}
