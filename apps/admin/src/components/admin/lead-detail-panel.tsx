"use client";

import { CheckCircle2, ChevronLeft, ChevronRight, Mail, Pencil, PhoneCall, RotateCcw, Trash2, UserCheck } from "lucide-react";
import { useState, type ReactNode } from "react";

import { equipmentAvailabilityLabels } from "@iorder/shared/server/equipment/equipment-availability";
import type { LeadAssignee } from "@iorder/shared/server/leads/leads.contract";

import { availabilityTone, dateTimeFormatter, LeadAssigneeSelect, LeadContactEditor, LeadNoteEditor, LeadPhoneActions, LeadSentAgo, LeadStatusSelect, LeadWaiting, phoneLinks, priceFormatter, statusLabel, type Lead, type LeadPatch, type LeadStatus } from "./leads-parts";
import { AdminButton } from "./ui/admin-button";
import { AdminStatusBadge } from "./ui/admin-feedback";

type LeadDetailPanelProps = {
  lead: Lead;
  /** Nhân viên có thể được giao, tài khoản đang xem và tên của họ trong danh sách đó (null nếu không có quyền được giao). */
  assignees: LeadAssignee[];
  userId: string | null;
  myName: string | null;
  canUpdate: boolean;
  /** Liên hệ này đang có yêu cầu cập nhật chạy dở. */
  busy: boolean;
  /** Gửi phần sửa; trả về true khi lưu được. */
  onUpdate: (patch: LeadPatch) => Promise<boolean>;
  /** Ghi chú đang gõ chưa lưu (undefined = chưa sửa gì) và nơi cha giữ nó. */
  noteDraft: string | undefined;
  onNoteDraft: (note: string) => void;
  onShowSamePhone: () => void;
};

const deniedUpdate = "Cần quyền cập nhật liên hệ.";

// "Khách cần gì" tóm trong một dòng: nhu cầu, mô hình kinh doanh, số chi nhánh (mục nào trống thì bỏ).
function leadAbout(lead: Lead) {
  return [lead.need, lead.businessModel, lead.branches ? `Số chi nhánh: ${lead.branches}` : null].filter(Boolean).join(" · ");
}

// Dòng lịch sử ở chân khung: lúc gửi, lúc giao việc, lúc xử lý và người xử lý.
function leadHistory(lead: Lead) {
  return [
    `Gửi lúc ${dateTimeFormatter.format(new Date(lead.createdAt))}`,
    lead.assignedAt ? `Giao việc lúc ${dateTimeFormatter.format(new Date(lead.assignedAt))}` : null,
    lead.handledAt ? `Xử lý lúc ${dateTimeFormatter.format(new Date(lead.handledAt))}${lead.handledByName ? ` bởi ${lead.handledByName}` : ""}` : null,
  ].filter(Boolean);
}

// Khách cần gì: nhu cầu, thiết bị khách hỏi (kèm giá lúc gửi) và lời nhắn; không có gì thì ghi rõ khách chỉ để lại liên lạc.
function LeadNeedSection({ about, lead }: { about: string; lead: Lead }) {
  return <section>
    <h3>Khách cần gì</h3>
    {about ? <p>{about}</p> : null}
    {lead.context ? <p className="grid gap-1">
      <a className="admin-link font-semibold" href={`/admin/equipment/${lead.context.equipmentId}`}>{lead.context.name}</a>
      <span className="admin-text-muted">{[lead.context.modelCode ? `Mã / quy cách: ${lead.context.modelCode}` : null, lead.context.brand, lead.context.groupName].filter(Boolean).join(" · ")}</span>
      <span><AdminStatusBadge tone={availabilityTone[lead.context.availability]}>{equipmentAvailabilityLabels[lead.context.availability]}</AdminStatusBadge> · {priceFormatter.format(lead.context.priceVnd)} <span className="admin-text-muted">(lúc {dateTimeFormatter.format(new Date(lead.context.capturedAt))}, có thể khác hiện tại)</span></span>
    </p> : null}
    {lead.message ? <p className="admin-lead-detail__message">{lead.message}</p> : null}
    {about || lead.context || lead.message ? null : <p className="admin-text-muted">Khách chỉ để lại thông tin liên lạc.</p>}
  </section>;
}

// Khung chi tiết một liên hệ, xếp theo đúng thứ tự một cuộc gọi: đầu khung là trạng thái và người phụ trách, rồi số để gọi,
// khách cần gì, ghi lại kết quả. Mục nào khách không điền thì không hiện.
// Cha đặt `key` theo mã liên hệ nên mở liên hệ khác thì biểu mẫu sửa tự đóng.
export function LeadDetailPanel({ lead, assignees, userId, myName, canUpdate, busy, onUpdate, onShowSamePhone, noteDraft, onNoteDraft }: LeadDetailPanelProps) {
  const [editing, setEditing] = useState(false);
  const phone = phoneLinks(lead.phone);
  const about = leadAbout(lead);
  const history = leadHistory(lead);
  return <>
    <header className="admin-list-manager__panel-header">
      <h2>{lead.name}</h2>
      <small className="inline-flex flex-wrap items-center gap-2"><LeadSentAgo lead={lead} /><LeadWaiting lead={lead} /></small>
      <div className="admin-lead-detail__controls">
        <LeadStatusSelect disabled={busy || !canUpdate} label="Trạng thái liên hệ" lead={lead} onChange={(status) => void onUpdate({ status })} />
        <LeadAssigneeSelect assignees={assignees} disabled={busy || !canUpdate} label="Người phụ trách liên hệ" lead={lead} onChange={(assignedTo) => void onUpdate({ assignedTo })} userId={userId} />
        {userId && myName && !lead.assignedToId ? <AdminButton disabled={!canUpdate || busy} leadingIcon={<UserCheck aria-hidden="true" size={14} />} onClick={() => void onUpdate({ assignedTo: userId })} size="sm" title={canUpdate ? "Giao liên hệ này cho bạn" : deniedUpdate} type="button" variant="secondary">Nhận xử lý</AdminButton> : null}
      </div>
    </header>
    <div className="admin-lead-detail">
      <section aria-label="Liên lạc">
        {editing ? <LeadContactEditor lead={lead} onCancel={() => setEditing(false)} onSave={onUpdate} saving={busy} /> : <>
          <p className="admin-lead-detail__phone"><a href={phone.tel}>{phone.text}</a>{phone.valid ? null : <AdminStatusBadge tone="warning">Số chưa chuẩn</AdminStatusBadge>}</p>
          {lead.email ? <a className="inline-flex items-center gap-1.5 justify-self-start break-all" href={`mailto:${lead.email}`}><Mail aria-hidden="true" size={15} />{lead.email}</a> : null}
          <div className="flex flex-wrap items-center gap-2">
            <LeadPhoneActions labeled raw={lead.phone} />
            {canUpdate ? <AdminButton leadingIcon={<Pencil aria-hidden="true" size={14} />} onClick={() => setEditing(true)} size="sm" type="button" variant="ghost">Sửa thông tin</AdminButton> : null}
          </div>
        </>}
        {lead.sameCustomerCount > 1 ? <p className="admin-text-muted">Số này đã gửi {lead.sameCustomerCount} liên hệ. <button className="admin-link" onClick={onShowSamePhone} type="button">Xem tất cả</button> để chọn và gộp liên hệ trùng.</p> : null}
      </section>
      <LeadNeedSection about={about} lead={lead} />
      <section>
        <h3>Ghi chú nội bộ</h3>
        <LeadNoteEditor canUpdate={canUpdate} draft={noteDraft} lead={lead} onDraftChange={onNoteDraft} onSave={(note) => void onUpdate({ internalNote: note })} saving={busy} />
      </section>
      <p className="admin-lead-detail__history">{history.join(" · ")}</p>
    </div>
  </>;
}

type LeadDetailFooterProps = {
  lead: Lead;
  /** Vị trí trong danh sách đang xem (null khi liên hệ mở từ thông báo và không nằm ở trang này): có thì hiện nút Trước / Sau. */
  position: { index: number; total: number } | null;
  canUpdate: boolean;
  canDelete: boolean;
  busy: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onStatus: (status: LeadStatus) => void;
  onDelete: () => void;
};

// Việc tiếp theo hợp lý nhất của từng trạng thái: Mới → vừa gọi xong, Đã liên hệ → xử lý xong, Đã xử lý → mở lại nếu cần.
const nextStatus = {
  new: { status: "contacted", label: "Đã liên hệ", icon: <PhoneCall aria-hidden="true" size={14} />, variant: "primary" },
  contacted: { status: "closed", label: "Đã xử lý", icon: <CheckCircle2 aria-hidden="true" size={14} />, variant: "primary" },
  closed: { status: "new", label: "Mở lại", icon: <RotateCcw aria-hidden="true" size={14} />, variant: "secondary" },
} as const satisfies Record<LeadStatus, { status: LeadStatus; label: string; icon: ReactNode; variant: "primary" | "secondary" }>;

/**
 * Thanh nút cố định ở chân khung chi tiết, luôn thấy dù khung cuộn dài: chuyển sang liên hệ trước/sau (phím ↑ ↓ hoặc K J), đổi trạng thái một chạm
 * và xóa liên hệ rác. Đổi trạng thái xong ở một tab lọc thì liên hệ rời danh sách và khung tự chuyển sang liên hệ kế tiếp (xem leads-manager.tsx).
 */
export function LeadDetailFooter({ lead, position, canUpdate, canDelete, busy, onPrevious, onNext, onStatus, onDelete }: LeadDetailFooterProps) {
  const next = nextStatus[lead.status];
  return <>
    {/* Xóa nằm góc trái, cách xa nút đổi trạng thái để không bấm nhầm trên điện thoại. */}
    {canDelete ? <AdminButton className="mr-auto" disabled={busy} leadingIcon={<Trash2 aria-hidden="true" size={14} />} onClick={onDelete} size="sm" title="Xóa liên hệ rác (xóa cả thông tin khách)" type="button" variant="danger">Xóa</AdminButton> : <span className="mr-auto" />}
    {position ? <span aria-label="Chuyển liên hệ" className="inline-flex items-center gap-1" role="group">
      <AdminButton aria-label="Liên hệ trước" disabled={position.index <= 0} leadingIcon={<ChevronLeft aria-hidden="true" size={15} />} onClick={onPrevious} size="sm" title="Liên hệ trước (↑ hoặc K)" type="button" variant="ghost">Trước</AdminButton>
      <small aria-live="polite" className="admin-text-muted">{position.index + 1}/{position.total}</small>
      <AdminButton aria-label="Liên hệ sau" disabled={position.index >= position.total - 1} leadingIcon={<ChevronRight aria-hidden="true" size={15} />} onClick={onNext} size="sm" title="Liên hệ sau (↓ hoặc J)" type="button" variant="ghost">Sau</AdminButton>
    </span> : null}
    <AdminButton disabled={!canUpdate || busy} leadingIcon={next.icon} onClick={() => onStatus(next.status)} size="sm" title={canUpdate ? `Chuyển sang “${statusLabel[next.status]}”` : deniedUpdate} type="button" variant={next.variant}>{busy ? "Đang lưu…" : next.label}</AdminButton>
  </>;
}
