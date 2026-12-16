"use client";

import { useState, type ReactNode } from "react";

import type { NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";

import { AdminFormField } from "./admin-form-field";
import { AdminInput } from "./admin-input";
import { AdminSelect } from "./admin-select";
import { TargetPicker } from "./admin-target-picker";

type LinkKind = "page" | "url" | "phone" | "email";
const kindLabels: Record<LinkKind, string> = { page: "Trang trên website", url: "Đường dẫn hoặc URL ngoài", phone: "Số điện thoại", email: "Email" };

function kindOf(value: string, targets: readonly NavigationTarget[]): LinkKind {
  if (value.startsWith("tel:")) return "phone";
  if (value.startsWith("mailto:")) return "email";
  if (value && targets.some((target) => target.url === value)) return "page";
  return value ? "url" : targets.length ? "page" : "url";
}

/**
 * Ô chọn liên kết dùng chung (nút header, liên kết về website chính, nút và CTA của CMS): chọn trang đã xuất bản bằng cách gõ tìm, nhập đường dẫn
 * hoặc URL ngoài, số điện thoại (lưu `tel:`) hay email (lưu `mailto:`). Giá trị luôn là một chuỗi liên kết hợp lệ; trang nội bộ lưu đường dẫn hiện tại
 * và tự đổi theo khi trang đổi slug (Backend đổi liên kết nội bộ cùng lúc tạo chuyển hướng 301).
 * `shortcuts`: lối tắt một chạm tới các đích hay dùng (trang chủ website, trang chủ nhánh). `inputProps`: id/aria của ô nhập để thanh lỗi biểu mẫu nhảy tới đúng ô.
 */
export function AdminLinkField({ disabled = false, error, hint, inputProps, label, onChange, placeholder, shortcuts = [], targets, value, wide = false }: {
  disabled?: boolean;
  error?: ReactNode;
  hint?: ReactNode;
  inputProps: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string };
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  shortcuts?: ReadonlyArray<{ label: string; url: string }>;
  targets: readonly NavigationTarget[];
  value: string;
  wide?: boolean;
}) {
  const [kind, setKind] = useState<LinkKind>(() => kindOf(value, targets));
  const effective = kind === "page" && !targets.length ? "url" : kind;
  const options: LinkKind[] = targets.length ? ["page", "url", "phone", "email"] : ["url", "phone", "email"];
  const fits = (next: LinkKind) => next === "phone" ? value.startsWith("tel:") : next === "email" ? value.startsWith("mailto:") : next === "page" ? targets.some((target) => target.url === value) : value !== "" && !value.startsWith("tel:") && !value.startsWith("mailto:");
  function changeKind(next: LinkKind) { setKind(next); if (!fits(next)) onChange(""); }

  let control: ReactNode;
  if (effective === "page") control = <TargetPicker contentId={targets.find((target) => target.url === value)?.id ?? null} invalid={Boolean(inputProps["aria-invalid"])} onPick={(target) => onChange(target.url)} targets={[...targets]} />;
  else if (effective === "phone") control = <AdminInput {...inputProps} disabled={disabled} inputMode="tel" onChange={(event) => { const digits = event.target.value.replace(/[^\d+]/g, ""); onChange(digits ? `tel:${digits}` : ""); }} placeholder="0901234567" type="tel" value={value.replace(/^tel:/, "")} />;
  else if (effective === "email") control = <AdminInput {...inputProps} disabled={disabled} onChange={(event) => { const text = event.target.value.trim(); onChange(text ? `mailto:${text}` : ""); }} placeholder="ten@congty.vn" type="email" value={value.replace(/^mailto:/, "")} />;
  else control = <AdminInput {...inputProps} disabled={disabled} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} value={value} />;

  return <AdminFormField error={error} hint={hint} id={inputProps.id} label={label} wide={wide}>
    <div className="admin-link-field">
      <AdminSelect aria-label={`Loại liên kết: ${label}`} disabled={disabled} onChange={(event) => changeKind(event.target.value as LinkKind)} value={effective}>
        {options.map((option) => <option key={option} value={option}>{kindLabels[option]}</option>)}
      </AdminSelect>
      {control}
      {shortcuts.length ? <div className="admin-link-field__shortcuts" role="group" aria-label={`Chọn nhanh: ${label}`}>
        {shortcuts.map((shortcut) => <button aria-pressed={value === shortcut.url} className="admin-link-field__shortcut" disabled={disabled} key={shortcut.url} onClick={() => { setKind("url"); onChange(shortcut.url); }} type="button">{shortcut.label} <code>{shortcut.url}</code></button>)}
      </div> : null}
    </div>
  </AdminFormField>;
}
