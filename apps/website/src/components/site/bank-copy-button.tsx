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

export function BankCopyButton({ value }: { value: string }) {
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

  return <button aria-live="polite" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-small font-semibold text-ink transition hover:border-brand-300 hover:text-brand-700" onClick={copy} type="button">
    {copied ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
    {copied ? t("bank.copied") : t("bank.copy")}
  </button>;
}
