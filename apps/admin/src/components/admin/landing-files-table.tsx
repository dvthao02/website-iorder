"use client";

import { Download, Eye, FilePlus2, FileUp, Pencil, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { isLandingTextFile, landingAcceptExtensions, landingMaxTextBytes, type LandingFile, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { LandingFileEditor } from "./landing-file-editor";
import { formatBytes } from "./system-status-panel";
import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminFileIcon, fileKindOf } from "./ui/admin-file-icon";
import { AdminPagination } from "./ui/admin-pagination";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSearchField } from "./ui/admin-search-field";
import { useRowSelection } from "./ui/content-bulk-bar";
import { useClientPagination } from "./ui/use-client-pagination";
import { landingApi, useLandingAction } from "./use-landing-action";

/** Từng tệp của bản nháp: sửa, tải về, xóa, thêm tệp lẻ. */
export function LandingFilesTable({ onUpload, site }: { onUpload: (files: File[]) => void; site: LandingSiteDetail }) {
  const { can } = useAdminPermissions();
  const { confirm } = useAdminConfirm();
  const { busy, run } = useLandingAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<{ path: string | null } | null>(null);
  const [query, setQuery] = useState("");
  const canEdit = can("settings.update");
  const keyword = query.trim().toLowerCase();
  const rows = useMemo(() => site.files.filter((file) => file.path.toLowerCase().includes(keyword)), [keyword, site.files]);
  const paged = useClientPagination(rows, keyword);
  const selected = useRowSelection(`${keyword}|${paged.pagination.page}|${site.version}`);

  async function remove(paths: string[]) {
    if (!await confirm({ title: paths.length === 1 ? "Xóa tệp?" : `Xóa ${paths.length} tệp?`, message: `${paths.length === 1 ? `${paths[0]} sẽ bị bỏ` : "Các tệp đã chọn sẽ bị bỏ"} khỏi bản nháp. Khách vẫn thấy bản đang chạy cho tới khi bạn đưa bản nháp lên mạng.`, confirmLabel: "Xóa", tone: "danger" })) return;
    if (await run("remove", async () => { await requestAdminJson(landingApi(site.id, "/files"), "PATCH", { expectedVersion: site.version, mode: "merge", set: [], remove: paths }, "Không xóa được tệp."); return `Đã xóa ${paths.length} tệp khỏi bản nháp.`; })) selected.clear();
  }

  const fileUrl = (path: string) => `${landingApi(site.id, "/files")}?path=${encodeURIComponent(path)}`;
  const editable = (file: LandingFile) => isLandingTextFile(file.path) && file.size <= landingMaxTextBytes;
  const columns: AdminDataTableColumn<LandingFile>[] = [
    { id: "path", label: "Tệp", defaultWidth: 460, minWidth: 220, sortValue: (file) => file.path, cell: (file) => <span className="admin-landing-file"><AdminFileIcon kind={fileKindOf(file.path)} size="sm" /><span>{file.path}</span></span> },
    { id: "size", label: "Dung lượng", defaultWidth: 130, minWidth: 100, align: "right", sortValue: (file) => file.size, cell: (file) => formatBytes(file.size) },
    { id: "actions", label: "Thao tác", defaultWidth: 126, minWidth: 116, align: "right", cell: (file) => <span className="admin-content-actions">
      {editable(file) ? <button aria-label={`${canEdit ? "Sửa" : "Xem"} ${file.path}`} className="admin-content-actions__button admin-content-actions__edit" onClick={() => setEditing({ path: file.path })} title={canEdit ? "Sửa" : "Xem"} type="button">{canEdit ? <Pencil aria-hidden="true" size={16} /> : <Eye aria-hidden="true" size={16} />}</button> : null}
      <a aria-label={`Tải ${file.path} về`} className="admin-content-actions__button" download href={fileUrl(file.path)} title="Tải về"><Download aria-hidden="true" size={16} /></a>
      {canEdit ? <button aria-label={`Xóa ${file.path}`} className="admin-content-actions__button admin-content-actions__delete" disabled={Boolean(busy)} onClick={() => void remove([file.path])} title="Xóa" type="button"><Trash2 aria-hidden="true" size={16} /></button> : null}
    </span> },
  ];

  return <>
    {canEdit ? <div className="admin-landing-buttons">
      <AdminButton leadingIcon={<FileUp aria-hidden="true" size={14} />} onClick={() => fileInput.current?.click()} size="sm" variant="secondary">Thêm tệp</AdminButton>
      <AdminButton leadingIcon={<FilePlus2 aria-hidden="true" size={14} />} onClick={() => setEditing({ path: null })} size="sm" variant="secondary">Tạo tệp mới</AdminButton>
    </div> : null}
    <input accept={landingAcceptExtensions.join(",")} aria-label="Chọn tệp" hidden multiple onChange={(event) => { const files = [...event.target.files ?? []]; event.target.value = ""; onUpload(files); }} ref={fileInput} type="file" />
    {site.files.length > 10 ? <AdminSearchField label="Tìm tệp" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo tên tệp hoặc thư mục" value={query} /> : null}
    <AdminBulkBar count={selected.selectedIds.length} onClear={selected.clear}><AdminButton disabled={Boolean(busy)} leadingIcon={<Trash2 aria-hidden="true" size={16} />} onClick={() => void remove(selected.selectedIds)} size="sm" variant="danger">Xóa</AdminButton></AdminBulkBar>
    <AdminDataTable columns={columns} emptyMessage="Không có tệp phù hợp." getRowId={(file) => file.path} onRowClick={(file) => { if (editable(file)) setEditing({ path: file.path }); }} rows={paged.rows} selectedIds={canEdit ? selected.selectedIds : undefined} onSelectionChange={canEdit ? selected.setSelectedIds : undefined} tableId="landing-files" />
    {rows.length > 25 ? <AdminPagination label="Phân trang tệp" unit="tệp" {...paged.pagination} /> : null}
    {editing ? <LandingFileEditor key={editing.path ?? "new"} onClose={() => setEditing(null)} path={editing.path} site={site} /> : null}
  </>;
}
