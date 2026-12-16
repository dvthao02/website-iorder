"use client";

import { Circle, CircleCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { AdminButton } from "./ui/admin-button";
import { useAdminPermissions } from "./ui/admin-permissions";

export type BranchSetupStep = {
  key: string;
  title: string;
  /** Một dòng nói vì sao bước này cần, không hướng dẫn thao tác. */
  hint: string;
  done: boolean;
  /** Không bắt buộc: vẫn hiện để gợi ý nhưng không tính vào tiến độ và không giữ danh sách lại khi mọi bước bắt buộc đã xong. */
  optional?: boolean;
  /** Không có hành động (thiếu quyền hoặc bước chưa làm được) thì chỉ hiện chữ. */
  action?: { label: string; href?: string; onClick?: () => void } | null;
};

// Cờ “đã ẩn” đọc thẳng từ localStorage (máy chủ không biết: null, tránh nháy hình khi tải trang).
const listeners = new Set<() => void>();
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function readHidden(key: string) { try { return window.localStorage.getItem(key) === "1"; } catch { return false; } }

/**
 * Danh sách việc cần làm để một website nhánh mới mở được cho khách (trang chủ, xuất bản, logo, menu). Trạng thái suy ra từ dữ liệu thật nên
 * không lưu gì ở máy chủ; tự biến mất khi đủ các bước, hoặc người dùng bấm “Ẩn” (nhớ theo tài khoản và nhánh trên trình duyệt này).
 */
export function BranchSetupChecklist({ siteId, siteName, steps }: { siteId: string; siteName: string; steps: BranchSetupStep[] }) {
  const { userId } = useAdminPermissions();
  const storageKey = `branch-setup-hidden:v1:${userId ?? "anonymous"}:${siteId}`;
  const hidden = useSyncExternalStore(subscribe, () => readHidden(storageKey), () => null);

  if (hidden !== false || steps.every((step) => step.done || step.optional)) return null;
  const hide = () => {
    try { window.localStorage.setItem(storageKey, "1"); } catch { /* trình duyệt chặn lưu: lần sau hướng dẫn hiện lại */ }
    listeners.forEach((listener) => listener());
  };
  return <BranchSetupChecklistView onHide={hide} siteId={siteId} siteName={siteName} steps={steps} />;
}

export function BranchSetupChecklistView({ onHide, siteId, siteName, steps }: { onHide: () => void; siteId: string; siteName: string; steps: BranchSetupStep[] }) {
  const required = steps.filter((step) => !step.optional);
  const doneCount = required.filter((step) => step.done).length;
  const nextKey = required.find((step) => !step.done)?.key;
  return <section aria-labelledby={`branch-setup-${siteId}`} className="admin-setup">
    <header className="admin-setup__head">
      <div>
        <h2 id={`branch-setup-${siteId}`}>Đưa website {siteName} lên</h2>
        <p>{doneCount}/{required.length} bước bắt buộc. Xong các bước này là khách mở website thấy trang đầy đủ.</p>
      </div>
      <button aria-label="Ẩn hướng dẫn thiết lập" className="admin-setup__close" onClick={onHide} title="Ẩn hướng dẫn" type="button"><X aria-hidden="true" size={16} /></button>
    </header>
    <ol className="admin-setup__steps">
      {steps.map((step) => {
        const action = !step.done ? step.action : null;
        return <li className={step.done ? "admin-setup__step admin-setup__step--done" : "admin-setup__step"} key={step.key}>
          {step.done ? <CircleCheck aria-hidden="true" className="admin-setup__mark" size={18} /> : <Circle aria-hidden="true" className="admin-setup__mark" size={18} />}
          <div className="admin-setup__text">
            <strong>{step.title}{step.optional && !step.done ? <span className="admin-setup__optional"> (không bắt buộc)</span> : null}{step.done ? <span className="sr-only"> (đã xong)</span> : null}</strong>
            {step.done ? null : <span>{step.hint}</span>}
          </div>
          {action ? action.href
            ? <AdminButton href={action.href} size="sm" variant={step.key === nextKey ? "primary" : "secondary"}>{action.label}</AdminButton>
            : <AdminButton onClick={action.onClick} size="sm" variant={step.key === nextKey ? "primary" : "secondary"}>{action.label}</AdminButton>
            : null}
        </li>;
      })}
    </ol>
  </section>;
}
