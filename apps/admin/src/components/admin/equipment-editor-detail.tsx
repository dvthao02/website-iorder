"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { EquipmentEditor, type EquipmentGroup, type EquipmentItem } from "@/components/admin/equipment-editor";
import { AdminDetailPanel } from "@/components/admin/ui/admin-detail-panel";
import { equipmentEditorContext, withEditorFrom, type EditorFrom } from "@/lib/editor-context";
import type { ContentSite } from "@/lib/site-slug";
import { useAdminToast } from "@/components/admin/ui/admin-feedback";
import { contentSavedMessage } from "@/components/admin/ui/content-status-choice";

type EquipmentEditorDetailProps = {
  groups: EquipmentGroup[];
  item?: EquipmentItem;
  /** Mở từ một website nhánh (?from=<mã nhánh> hoặc thêm sản phẩm của nhánh): thanh vị trí và nút đóng về danh sách sản phẩm của nhánh. */
  from?: EditorFrom;
  /** Website của thiết bị: giữ đường dẫn đúng website (thiết bị mới của nhánh tự có tiền tố) và nhóm tạo nhanh cùng website. */
  site: ContentSite;
};

export function EquipmentEditorDetail({ from, groups, item, site }: EquipmentEditorDetailProps) {
  const { crumbs, back } = equipmentEditorContext(from);
  const router = useRouter();
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const { show: showToast } = useAdminToast();
  const title = item?.name ?? "Thêm thiết bị";
  const description = item ? "Chỉnh sửa thông tin, thông số kỹ thuật, xuất bản và SEO của thiết bị." : "Hoàn thiện thông tin rồi lưu để tạo thiết bị mới.";

  return <AdminDetailPanel backHref={back} canEditPath crumbs={crumbs} eyebrow="Thiết bị" help={description} hasUnsavedChanges={hasUnsavedChanges} title={title}><EquipmentEditor groups={groups} item={item} site={site} key={item?.id ?? "new"} onDirtyChange={setHasUnsavedChanges} onError={(message) => showToast(message, "error")} onSaved={(savedId, created, status) => { showToast(contentSavedMessage(status, item?.status, "thiết bị"), "success"); if (created) router.replace(from ? withEditorFrom(`/admin/equipment/${savedId}`, from) : `/admin/equipment/${savedId}`); router.refresh(); }} /></AdminDetailPanel>;
}
