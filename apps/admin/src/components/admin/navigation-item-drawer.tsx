"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import type { NavigationItems, NavigationLinkType, NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";

import { contentEditHref } from "@/lib/navigation-content-href";
import { depthOf, descendants, itemProblem, type NavigationItem } from "./navigation-tree-ops";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminSelect } from "./ui/admin-select";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { TargetPicker } from "./ui/admin-target-picker";
import { AdminSwitch } from "./ui/admin-switch";
import { useNavigationGuard } from "./ui/use-navigation-guard";

export const linkTypeLabel: Record<NavigationLinkType, string> = {
  page: "Trang trên website",
  post: "Bài viết, hướng dẫn",
  offering: "Phần mềm, giải pháp",
  equipment: "Thiết bị",
  custom: "Đường dẫn tự nhập",
};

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
