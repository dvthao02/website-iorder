"use client";

import { Search, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "./messages-provider";

// Nút kính lúp trên đầu trang website nhánh: bấm mở ô tìm sản phẩm ngay dưới đầu trang, gửi sang trang sản phẩm của nhánh (vd. /ev/products?q=…)
// (form GET thường, không cần JavaScript để tìm). Esc hoặc bấm lại nút để đóng; chuyển trang là tự đóng.
export function BranchHeaderSearch({ action }: { action: string }) {
  const t = useT();
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpenOn(null); toggle.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return <div className="ev-search">
    <button aria-controls={id} aria-expanded={open} aria-label={open ? t("evSearch.close") : t("evSearch.open")} className="ev-search__toggle" onClick={() => setOpenOn(open ? null : pathname)} ref={toggle} type="button">{open ? <X aria-hidden="true" size={20} /> : <Search aria-hidden="true" size={20} />}</button>
    <form action={action} className="ev-search__panel" hidden={!open} id={id} method="get" role="search">
      <label className="sr-only" htmlFor={`${id}-q`}>{t("evSearch.label")}</label>
      <Search aria-hidden="true" className="ev-search__icon" size={18} />
      <input autoComplete="off" className="ev-search__input" id={`${id}-q`} maxLength={80} name="q" placeholder={t("evSearch.placeholder")} ref={input} required type="search" />
      <button className="button button--primary ev-search__submit" type="submit">{t("evSearch.submit")}</button>
    </form>
  </div>;
}
