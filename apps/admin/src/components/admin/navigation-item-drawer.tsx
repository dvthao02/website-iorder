"use client";

import { Link2, Pencil, Search, Trash2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import type { NavigationItems, NavigationLinkType, NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";

import { contentEditHref } from "@/lib/navigation-content-href";
import { depthOf, descendants, itemProblem, type NavigationItem } from "./navigation-tree-ops";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminSelect } from "./ui/admin-select";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { AdminSwitch } from "./ui/admin-switch";
import { useNavigationGuard } from "./ui/use-navigation-guard";

export const linkTypeLabel: Record<NavigationLinkType, string> = {
  page: "Trang trên website",
  post: "Bài viết, hướng dẫn",
  offering: "Phần mềm, giải pháp",
  equipment: "Thiết bị",
  custom: "Đường dẫn tự nhập",
};

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** Chọn trang đích: gõ để tìm trong nội dung đã xuất bản thuộc loại đang chọn. */
function TargetPicker({ contentId, invalid, onPick, targets }: { contentId: string | null; invalid: boolean; onPick: (target: NavigationTarget) => void; targets: NavigationTarget[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const chosen = targets.find((target) => target.id === contentId);
  const search = normalize(query.trim());
  const matches = (search ? targets.filter((target) => normalize(`${target.label} ${target.url}`).includes(search)) : targets).slice(0, 8);

  if (chosen && !changing) return <div className="admin-field">
    <span>Trang đích</span>
    <div className="admin-link-picker__linked">
      <Link2 aria-hidden="true" size={16} />
      <span><strong>{chosen.label}</strong><small>{chosen.typeLabel} · {chosen.url}</small></span>
      <button className="admin-link-picker__change" onClick={() => { setChanging(true); setQuery(""); setOpen(true); }} type="button">Đổi trang</button>
    </div>
    <AdminHelpTip className="admin-help-tip--corner" label="Giải thích liên kết trực tiếp">Liên kết trực tiếp: tự cập nhật khi nội dung đổi đường dẫn, tự ẩn khi bị gỡ xuất bản.</AdminHelpTip>
  </div>;

  function pick(target: NavigationTarget) { onPick(target); setOpen(false); setChanging(false); setQuery(""); }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive((current) => Math.min(current + 1, matches.length - 1)); }
    if (event.key === "ArrowUp") { event.preventDefault(); setActive((current) => Math.max(current - 1, 0)); }
    if (event.key === "Enter") { event.preventDefault(); if (open && matches[active]) pick(matches[active]); }
    if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
  }

  return <div className="admin-field admin-link-picker">
    <label htmlFor={`${id}-input`}>Trang đích</label>
    <div className="admin-link-picker__control">
      <Search aria-hidden="true" size={15} />
      <input aria-autocomplete="list" aria-controls={`${id}-list`} aria-expanded={open && matches.length > 0} aria-invalid={invalid || undefined} autoComplete="off" className="admin-input" data-field="target" id={`${id}-input`}
        onBlur={() => setTimeout(() => setOpen(false), 120)} onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }} onClick={() => setOpen(true)} onKeyDown={onKeyDown}
        placeholder="Gõ tên hoặc đường dẫn để tìm" role="combobox" value={query} />
    </div>
    {open ? <ul className="admin-link-picker__list" id={`${id}-list`} role="listbox">{matches.length ? matches.map((target, index) => <li aria-selected={index === active} key={`${target.linkType}:${target.id}`} onMouseDown={(event) => { event.preventDefault(); pick(target); }} onMouseEnter={() => setActive(index)} role="option">
      <strong>{target.label}</strong><small>{target.typeLabel} · {target.url}</small>
    </li>) : <li className="admin-help">Không thấy nội dung đã xuất bản phù hợp.</li>}</ul> : null}
    {chosen ? <span className="admin-help"><button className="admin-link-picker__change" onClick={() => { setChanging(false); setOpen(false); }} type="button">Giữ trang cũ</button></span> : null}
  </div>;
}

/**
 * Khung thêm/sửa một mục menu. Sửa trên bản nháp riêng: "Lưu mục" mới đưa vào danh sách, "Hủy" bỏ hết.
 * Website chỉ đổi sau khi bấm "Lưu thay đổi" ở cuối trang.
 */
export function NavigationItemDrawer({ initial, isNew, items, menuName, onClose, onRemove, onSave, targets }: {
  initial: NavigationItem;
  isNew: boolean;
  items: NavigationItems;
  menuName: string;
  targets: NavigationTarget[];
  onClose: () => void;
  onSave: (item: NavigationItem) => void;
  onRemove: () => void;
}) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(initial);
  // Chỉ tô đỏ ô thiếu sau khi bấm Lưu, để khung mới mở không đỏ sẵn.
  const [checked, setChecked] = useState(false);
  const { confirm } = useAdminConfirm();
  const { show: showToast } = useAdminToast();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useNavigationGuard(dirty);

  const patch = (changes: Partial<NavigationItem>) => setDraft((current) => ({ ...current, ...changes }));
  const problem = itemProblem(draft);
  const invalid = (field: string) => checked && problem?.field === field;
  const urlWarning = draft.linkType === "custom" && draft.url.trim() && problem?.field === "url" ? problem.message : null;
  const editHref = contentEditHref(draft, targets);
  const excluded = isNew ? new Set<string>() : descendants(items, draft.key);
  const parents = items.filter((item) => !excluded.has(item.key));

  async function close() {
    if (dirty && !(await confirm({ title: "Bỏ thay đổi của mục này?", message: "Những gì vừa nhập trong khung sẽ không được giữ lại.", confirmLabel: "Bỏ thay đổi", cancelLabel: "Sửa tiếp", tone: "danger" }))) return;
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (problem) {
      setChecked(true);
      showToast(problem.message, "error");
      formRef.current?.querySelector<HTMLElement>(`[data-field="${problem.field}"]`)?.focus();
      return;
    }
    onSave({ ...draft, label: draft.label.trim(), url: draft.url.trim() });
  }

  function changeType(linkType: NavigationLinkType) {
    // Quay lại loại ban đầu thì lấy lại trang đã chọn.
    if (linkType === initial.linkType) patch({ linkType, contentId: initial.contentId, url: initial.url });
    else patch({ linkType, contentId: null, url: linkType === "custom" ? draft.url : "" });
  }

  const title = isNew ? "Thêm mục menu" : "Sửa mục menu";
  return <AdminSidePanel isOpen label={title} onClose={close} footer={<>
    {isNew ? <span className="mr-auto" /> : <AdminButton className="mr-auto" onClick={onRemove} variant="danger"><Trash2 aria-hidden="true" size={16} />Xóa</AdminButton>}
    <AdminHelpTip label="Giải thích nút Lưu mục">Lưu mục đưa thay đổi vào danh sách. Website chỉ đổi sau khi bấm Lưu thay đổi ở cuối trang.</AdminHelpTip>
    <AdminButton onClick={close} variant="secondary">Hủy</AdminButton>
    <AdminButton form={formId} type="submit">Lưu mục</AdminButton>
  </>}>
    <form className="admin-nav-editor__form" id={formId} noValidate onSubmit={submit} ref={formRef}>
      <header className="admin-nav-editor__form-head"><h2>{title}</h2><p className="admin-help">{menuName}</p></header>
      <label className="admin-field">Tên menu<input aria-invalid={invalid("label") || undefined} className="admin-input" data-field="label" maxLength={180} onChange={(event) => patch({ label: event.target.value })} placeholder="Ví dụ: Sản phẩm" value={draft.label} /></label>
      <label className="admin-field">Loại liên kết<AdminSelect onChange={(event) => changeType(event.target.value as NavigationLinkType)} value={draft.linkType}>{(Object.keys(linkTypeLabel) as NavigationLinkType[]).map((type) => <option key={type} value={type}>{linkTypeLabel[type]}</option>)}</AdminSelect></label>
      {draft.linkType === "custom"
        ? <label className="admin-field">Đường dẫn<input aria-invalid={Boolean(urlWarning) || invalid("url") || undefined} className="admin-input" data-field="url" maxLength={1000} onChange={(event) => patch({ url: event.target.value })} placeholder="/lien-he hoặc https://…" value={draft.url} />{urlWarning ? <span className="admin-nav-editor__warning" role="status">{urlWarning}</span> : null}</label>
        : <TargetPicker contentId={draft.contentId} invalid={invalid("target")} key={draft.linkType} onPick={(target) => patch({ contentId: target.id, linkType: target.linkType, url: target.url, label: draft.label.trim() ? draft.label : target.label.slice(0, 180) })} targets={targets.filter((target) => target.linkType === draft.linkType)} />}
      {editHref && !isNew ? <AdminButton className="justify-self-start" href={editHref} leadingIcon={<Pencil aria-hidden="true" size={15} />} size="sm" variant="secondary">Sửa nội dung trang đích</AdminButton> : null}
      <label className="admin-field">Menu cha<AdminSelect onChange={(event) => patch({ parentKey: event.target.value || null })} value={draft.parentKey ?? ""}>
        <option value="">Không có (mục cấp 1)</option>
        {parents.map((item) => <option key={item.key} value={item.key}>{"— ".repeat(depthOf(items, item))}{item.label}</option>)}
      </AdminSelect></label>
      <label className="admin-field">Khi bấm<AdminSelect onChange={(event) => patch({ target: event.target.value as "_self" | "_blank" })} value={draft.target}><option value="_self">Mở trong cùng tab</option><option value="_blank">Mở tab mới</option></AdminSelect></label>
      <AdminSwitch checked={draft.isEnabled} label="Hiển thị trên website" onChange={(isEnabled) => patch({ isEnabled })} />
    </form>
  </AdminSidePanel>;
}
