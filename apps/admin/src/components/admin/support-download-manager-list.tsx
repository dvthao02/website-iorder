"use client";
import { requestAdminJson } from "@/lib/admin-api";

import { Archive, ArchiveRestore, Download, FileDown, Link2, Pencil, Plus, RotateCcw, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode, type RefObject } from "react";

import type { AdminSupportDownload, AdminSupportDownloadInput } from "@iorder/shared/server/support/support-downloads.contract";
import { adminSupportDownloadInputSchema, parseSavedSupportDownload, supportDownloadCreateRequestSchema, supportDownloadMutationSchema } from "@iorder/shared/server/support/support-downloads.contract";
import type { MediaAsset } from "@iorder/shared/server/media/media.contract";
import { externalUrlProblem } from "@iorder/shared/server/shared/external-url";

import { MediaPicker } from "./media-picker";
import { RevisionHistory } from "./revision-history";
import { AdminButton } from "./ui/admin-button";
import { AdminFileIcon, fileKindOf } from "./ui/admin-file-icon";
import { ContentBulkBar, useRowSelection } from "./ui/content-bulk-bar";
import { AdminEmptyState } from "./ui/admin-empty-state";
import { AdminNotice, AdminStatusBadge, useAdminToast, type AdminFeedbackTone } from "./ui/admin-feedback";
import { AdminCard } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminPagination } from "./ui/admin-pagination";
import { useClientPagination } from "./ui/use-client-pagination";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { interpretLinkImport, shouldAutoImportLink, titleFromLink } from "./ui/link-import-policy";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useRevisionRestore } from "./ui/use-revision-restore";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminFormField } from "./ui/admin-form-field";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useAdminClientReady } from "./ui/use-admin-client-ready";
import { AdminCheckbox } from "./ui/admin-checkbox";

type Filter = "all" | "draft" | "published" | "archived";

// Nhóm gợi ý khi nhập "Nhóm hiển thị" (ngoài các nhóm đã dùng): theo hệ điều hành như trang Hỗ trợ cài đặt cũ.
const presetGroups = ["Driver trên Windows", "Driver trên macOS"];

const blank: AdminSupportDownloadInput = {
  fileMediaId: null,
  externalUrl: null,
  groupName: null,
  icon: "download",
  title: "",
  description: null,
  meta: null,
  sortOrder: 0,
  isEnabled: false,
};

const downloadFormSchema = adminSupportDownloadInputSchema.superRefine((values, context) => {
  if (values.isEnabled && !values.fileMediaId && !values.externalUrl) context.addIssue({ code: "custom", path: ["fileMediaId"], message: "Chọn tệp tải xuống hoặc nhập link tải về trước khi hiển thị trên website." });
});

const statusLabel: Record<AdminSupportDownload["status"], string> = {
  draft: "Bản nháp",
  published: "Đang hiển thị",
  archived: "Lưu trữ",
};
const statusTone: Record<AdminSupportDownload["status"], AdminFeedbackTone> = {
  draft: "neutral",
  published: "success",
  archived: "warning",
};

function valuesOf(item: AdminSupportDownload): AdminSupportDownloadInput {
  return {
    fileMediaId: item.fileMediaId,
    externalUrl: item.externalUrl,
    groupName: item.groupName,
    icon: item.icon,
    title: item.title,
    description: item.description,
    meta: item.meta,
    sortOrder: item.sortOrder,
    isEnabled: item.isEnabled,
  };
}

function equalValues(first: AdminSupportDownloadInput | null, second: AdminSupportDownloadInput | null) {
  return JSON.stringify(first) === JSON.stringify(second);
}

// Tên tệp gợi ý từ link (đoạn cuối của đường dẫn), dùng làm tên hiển thị khi người dùng chưa nhập.
function fileNameFromUrl(url: string) {
  try { return decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? ""); } catch { return ""; }
}

function hostOf(url: string) {
  try { return new URL(url).hostname; } catch { return url; }
}

function titleFromFileName(name: string) {
  return name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ").trim() || "Tệp cài đặt mới";
}

async function requestJson(url: string, method: "PATCH" | "POST", body: unknown) {
  const mutationResult = method === "PATCH" ? supportDownloadMutationSchema.safeParse(body) : undefined;
  const createResult = method === "POST" ? supportDownloadCreateRequestSchema.safeParse(body) : undefined;
  if (mutationResult?.success === false || createResult?.success === false) throw new Error("Vui lòng kiểm tra tên, thông tin và tệp liên kết trước khi lưu.");
  const mutation = mutationResult?.data;
  const create = createResult?.data;
  const payload = await requestAdminJson(url, method, body, "Không thể cập nhật tệp cài đặt.");
  const isEnabled = mutation?.action === "save" ? mutation.values.isEnabled : create?.values.isEnabled;
  const download = parseSavedSupportDownload(payload, {
    id: mutation ? url.split("/").at(-1) : undefined,
    version: mutation ? mutation.expectedVersion + 1 : 1,
    status: mutation?.action === "archive" ? "archived" : mutation?.action === "restore" ? "draft" : isEnabled ? "published" : "draft",
  });
  if (!download) throw new Error("Phản hồi lưu tệp cài đặt không hợp lệ hoặc không khớp. Vui lòng tải lại để kiểm tra trước khi thử lại.");
  return download;
}

type ImportNote = { tone: "error" | "success" | "info" | "warning"; text: string } | null;
type DownloadValidation = ReturnType<typeof useDownloadValidation>;
type DownloadUpdate = <K extends keyof AdminSupportDownloadInput>(key: K, value: AdminSupportDownloadInput[K]) => void;

const filterItems: Array<{ label: string; value: Filter }> = [
  { label: "Tất cả", value: "all" },
  { label: statusLabel.published, value: "published" },
  { label: statusLabel.draft, value: "draft" },
  { label: statusLabel.archived, value: "archived" },
];

function useDownloadValidation() {
  return useAdminFormValidation("support-download", {
    title: { label: "Tên hiển thị", message: "Nhập tên hiển thị từ 1 đến 220 ký tự." },
    description: { label: "Mô tả", message: "Nhập mô tả từ 1 đến 10.000 ký tự hoặc để trống." },
    meta: { label: "Thông tin phụ", message: "Nhập thông tin phụ tối đa 160 ký tự hoặc để trống." },
    sortOrder: { label: "Thứ tự", message: "Nhập số nguyên từ 0 đến 10.000." },
    fileMediaId: { label: "Tệp tải xuống", message: "Chọn lại tệp tải xuống từ thư viện." },
    externalUrl: { label: "Link tải về", message: "Nhập link bắt đầu bằng https:// (không kèm tài khoản, mật khẩu)." },
    groupName: { label: "Nhóm hiển thị", message: "Nhập tên nhóm từ 1 đến 120 ký tự hoặc để trống." },
    icon: { label: "Biểu tượng", message: "Biểu tượng không hợp lệ. Vui lòng tải lại để kiểm tra." },
    isEnabled: { label: "Hiển thị công khai", message: "Chọn trạng thái hiển thị hợp lệ." },
  });
}

// Biểu mẫu lúc mở màn: tạo mới (trống), mục đang chọn sẵn, hoặc chưa mở.
function startForm(startCreating: boolean, initialActive: AdminSupportDownload | undefined) {
  if (startCreating) return { ...blank };
  return initialActive ? valuesOf(initialActive) : null;
}

// Mục đang sửa: bản chụp lúc mở (giữ version của bản nhập), nếu đã đổi mục thì lấy từ danh sách.
function activeDownload(snapshot: AdminSupportDownload | undefined, activeId: string | null, rows: AdminSupportDownload[]) {
  return snapshot?.id === activeId ? snapshot : rows.find((item) => item.id === activeId);
}

// Sửa được khi có quyền tạo/sửa; mục đang hiển thị thì cần thêm quyền xuất bản.
function canEditDownload(can: (code: "support_downloads.update" | "support_downloads.create") => boolean, canPublish: boolean, active: AdminSupportDownload | undefined) {
  return can(active ? "support_downloads.update" : "support_downloads.create") && (canPublish || active?.status !== "published");
}

function matchesDownload(item: AdminSupportDownload, keyword: string, filter: Filter) {
  return (!keyword || `${item.title} ${item.groupName ?? ""} ${item.originalName ?? ""} ${item.externalUrl ?? ""}`.toLocaleLowerCase("vi").includes(keyword)) && (filter === "all" || item.status === filter);
}

/** Gửi lưu: sửa mục đã có (kèm phiên bản) hoặc tạo mục mới; ghi chú phiên bản theo từng trường hợp. */
function saveDownload(active: AdminSupportDownload | undefined, values: AdminSupportDownloadInput, notes: { update: string; create: string }) {
  return active
    ? requestJson(`/api/v1/admin/support-downloads/${active.id}`, "PATCH", { action: "save", values, expectedVersion: active.draftVersion, changeNote: notes.update })
    : requestJson("/api/v1/admin/support-downloads", "POST", { values, changeNote: notes.create });
}

function uploadedMessage(fromLink: boolean, updating: boolean) {
  if (fromLink) return updating ? "Đã tải tệp từ link về thư viện và lưu thay đổi." : "Đã tải tệp từ link về thư viện và tạo bản nháp tự động.";
  return updating ? "Đã tải tệp lên và lưu thay đổi." : "Đã tải tệp lên và tạo bản nháp tự động.";
}

function FileCell({ item }: { item: AdminSupportDownload }) {
  if (item.originalName) return <span className="admin-file-name"><AdminFileIcon kind={fileKindOf(item.originalName)} size="sm" /><span className="truncate">{item.originalName}</span></span>;
  if (item.externalUrl) return <span className="admin-file-name" title={item.externalUrl}><AdminFileIcon kind={fileKindOf(fileNameFromUrl(item.externalUrl) || "link")} size="sm" /><span className="truncate">Link: {hostOf(item.externalUrl)}</span></span>;
  return <span className="admin-text-muted">Chưa chọn tệp</span>;
}

// Bảng giống các danh sách khác: bấm dòng hoặc nút bút để mở panel sửa; tệp đang hiển thị tải được ngay.
function downloadColumns(onSelect: (item: AdminSupportDownload) => void): AdminDataTableColumn<AdminSupportDownload>[] {
  return [
    { id: "title", label: "Tên", defaultWidth: 300, minWidth: 200, sortValue: (item) => item.title, cell: (item) => <span className="grid min-w-0"><strong className="truncate">{item.title}</strong><small className="admin-text-muted truncate">{item.meta ?? item.description ?? ""}</small></span> },
    { id: "group", label: "Nhóm", defaultWidth: 160, minWidth: 110, sortValue: (item) => item.groupName ?? "", cell: (item) => item.groupName ? <span className="truncate">{item.groupName}</span> : <span className="admin-text-muted">Khác</span> },
    { id: "file", label: "Tệp", defaultWidth: 200, minWidth: 140, sortValue: (item) => item.originalName ?? "", cell: (item) => <FileCell item={item} /> },
    { id: "status", label: "Trạng thái", defaultWidth: 140, minWidth: 120, sortValue: (item) => item.status, cell: (item) => <AdminStatusBadge tone={statusTone[item.status]}>{statusLabel[item.status]}</AdminStatusBadge> },
    { id: "sortOrder", label: "Thứ tự", defaultWidth: 100, minWidth: 90, align: "right", sortValue: (item) => item.sortOrder, cell: (item) => <span className="admin-text-muted">{item.sortOrder}</span> },
    { id: "actions", label: "Thao tác", defaultWidth: 96, minWidth: 96, align: "right", cell: (item) => <span className="admin-content-actions">
      {item.downloadUrl && item.status === "published" ? <a aria-label={`Tải ${item.title}`} className="admin-content-actions__button" href={item.downloadUrl} rel="noreferrer" target="_blank" title="Tải tệp công khai"><Download aria-hidden="true" size={16} /></a> : null}
      <button aria-label={`Sửa ${item.title}`} className="admin-content-actions__button admin-content-actions__edit" onClick={() => onSelect(item)} title="Sửa" type="button"><Pencil aria-hidden="true" size={16} /></button>
    </span> },
  ];
}

function DownloadsList({ rows, query, filter, onQuery, onFilter, onSelect, onCreate, clientReady }: { rows: AdminSupportDownload[]; query: string; filter: Filter; onQuery: (value: string) => void; onFilter: (value: Filter) => void; onSelect: (item: AdminSupportDownload) => void; onCreate: () => void; clientReady: boolean }) {
  const chips: AdminFilterChip[] = [
    ...(query.trim() ? [{ key: "query", label: `Từ khóa: “${query.trim()}”`, onRemove: () => onQuery("") }] : []),
    ...(filter !== "all" ? [{ key: "status", label: `Trạng thái: ${(filterItems.find((item) => item.value === filter)?.label ?? filter).replace(/ \(\d+\)$/, "")}`, onRemove: () => onFilter("all") }] : []),
  ];
  const visibleRows = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase("vi");
    return rows.filter((item) => matchesDownload(item, keyword, filter));
  }, [filter, query, rows]);
  // Phân trang trong trình duyệt (cả danh sách đã nạp sẵn); đổi từ khóa/bộ lọc thì về trang 1, và dòng đã chọn bỏ khi đổi trang.
  const filterKey = `${query.trim()}|${filter}`;
  const paged = useClientPagination(visibleRows, filterKey);
  const selection = useRowSelection(`${filterKey}|${paged.pagination.page}`);
  const clearFilters = () => { onQuery(""); onFilter("all"); };
  return <>
    <AdminListHeader actions={<AdminButton disabled={!clientReady} hideWithoutPermission permission="support_downloads.create" leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={onCreate}>Thêm tệp</AdminButton>} description={`${rows.length} tệp tải xuống`} headingLevel={1} title="Tệp cài đặt" />
    <AdminFilterBar onSubmit={(event) => event.preventDefault()} chips={chips} onClearAll={clearFilters} search={<AdminSearchField id="support-download-search" label="Tìm tệp cài đặt" onChange={(event) => onQuery(event.target.value)} placeholder="Tìm tên hoặc tệp" value={query} />}><select aria-label="Lọc trạng thái" onChange={(event) => onFilter(event.target.value as Filter)} value={filter}>{filterItems.map((item) => <option key={item.value} value={item.value}>{item.value === "all" ? "Tất cả trạng thái" : item.label}</option>)}</select></AdminFilterBar>
    <ContentBulkBar
      deleteRequest={(item) => ({ method: "DELETE", url: `/api/v1/admin/support-downloads/${item.id}?version=${item.draftVersion}` })}
      items={paged.rows}
      module="support_downloads"
      noun="tệp cài đặt"
      onClear={selection.clear}
      request={(item, action) => ({ method: "PATCH", url: `/api/v1/admin/support-downloads/${item.id}`, body: action === "publish" || action === "unpublish"
        ? { action: "save", values: { ...valuesOf(item), isEnabled: action === "publish" }, expectedVersion: item.draftVersion }
        : { action, expectedVersion: item.draftVersion } })}
      selectedIds={selection.selectedIds}
    />
    <AdminDataTable columns={downloadColumns(onSelect)} emptyAction={rows.length ? <AdminButton onClick={clearFilters} variant="secondary">Xóa bộ lọc</AdminButton> : <AdminButton hideWithoutPermission permission="support_downloads.create" onClick={onCreate}>Thêm tệp cài đặt</AdminButton>} emptyMessage={rows.length ? "Không có tệp cài đặt phù hợp với bộ lọc." : "Chưa có tệp cài đặt. Bấm “Thêm tệp” để tải PDF hoặc ZIP; hệ thống tự tạo bản nháp để bạn hoàn thiện."} getRowId={(item) => item.id} getRowLabel={(item) => item.title} onRowClick={onSelect} onSelectionChange={selection.setSelectedIds} rows={paged.rows} selectedIds={selection.selectedIds} tableId="support-downloads" />
    <AdminPagination label="Phân trang tệp cài đặt" unit="tệp" {...paged.pagination} />
  </>;
}

function EditorHeader({ active, hasForm, dirty }: { active?: AdminSupportDownload; hasForm: boolean; dirty: boolean }) {
  const note = dirty ? "Có thay đổi chưa lưu." : active ? `Phiên bản ${active.draftVersion}` : "Tải PDF hoặc ZIP để tự tạo bản nháp, hoặc nhập tên rồi bấm Lưu.";
  return <header className="admin-list-manager__panel-header">
    <div><div className="flex items-center gap-2"><h2>{active?.title || (hasForm ? "Thêm tệp cài đặt" : "Tệp cài đặt")}</h2>{active ? <AdminStatusBadge tone={statusTone[active.status]}>{statusLabel[active.status]}</AdminStatusBadge> : null}</div><small className={dirty ? "admin-list-manager__dirty" : undefined}>{note}</small></div>
  </header>;
}

function EditorNotices({ saveError, summary, canEdit, publishedLocked, archived }: { saveError: string; summary: ReactNode; canEdit: boolean; publishedLocked: boolean; archived: boolean }) {
  return <>
    {saveError ? <AdminNotice tone="error">{saveError}</AdminNotice> : null}
    {summary}
    {canEdit ? null : <AdminNotice tone="info">{publishedLocked ? "Tệp đang hiển thị trên website. Bạn cần quyền xuất bản tệp cài đặt để sửa mục này." : "Bạn chỉ có quyền xem tệp cài đặt này."}</AdminNotice>}
    {archived ? <AdminNotice tone="warning">Tệp cài đặt đang lưu trữ và không xuất hiện trên website. Khôi phục để chỉnh sửa.</AdminNotice> : null}
  </>;
}

// Nguồn link: dán/nhập link (tự tải về thư viện nếu bật), nút tải về thủ công và ghi chú kết quả.
function LinkSourceField({ form, validation, locked, autoImport, importNote, onAutoImport, onType, onBlur, onEnter, onPaste, onImport }: { form: AdminSupportDownloadInput; validation: DownloadValidation; locked: boolean; autoImport: boolean; importNote: ImportNote; onAutoImport: (value: boolean) => void; onType: (value: string) => void; onBlur: (value: string) => void; onEnter: (value: string) => void; onPaste: (event: ClipboardEvent<HTMLInputElement>) => void; onImport: () => void }) {
  return <div className="grid gap-2">
    <AdminFormField id={validation.props("externalUrl").id} label="Hoặc dùng link tải về" error={validation.message("externalUrl")}>
      <div className="flex gap-2">
        <input {...validation.props("externalUrl")} autoComplete="off" className="admin-input min-w-0 flex-1" inputMode="url" maxLength={1000} placeholder="https://…/iOrder-Setup.zip" type="url" value={form.externalUrl ?? ""}
          onBlur={(event) => onBlur(event.target.value)}
          onChange={(event) => onType(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onEnter(event.currentTarget.value); } }}
          onPaste={onPaste} />
        <AdminButton disabled={locked || !form.externalUrl} onClick={onImport} type="button" variant="secondary"><Link2 aria-hidden="true" size={16} />Tải về thư viện</AdminButton>
      </div>
    </AdminFormField>
    <AdminCheckbox checked={autoImport} onChange={(event) => onAutoImport(event.target.checked)}>Tự tải tệp về thư viện khi dán hoặc nhập link</AdminCheckbox>
    <p className="admin-help">Dán link tải trực tiếp. Tệp PDF, tệp nén (ZIP, RAR, 7Z, GZ) hoặc tài liệu Word/Excel/PowerPoint (tối đa 20 MB) được tải về thư viện của iOrder; tệp khác như .exe, .msi, .dmg hoặc tệp lớn hơn giữ nguyên dạng link, website mở link ở tab mới. Mỗi mục dùng một nguồn: chọn tệp thì bỏ link và ngược lại.</p>
    {importNote ? <AdminNotice tone={importNote.tone}>{importNote.text}</AdminNotice> : null}
  </div>;
}

function DetailFields({ form, validation, update, titleRef, groupSuggestions, canPublish }: { form: AdminSupportDownloadInput; validation: DownloadValidation; update: DownloadUpdate; titleRef: RefObject<HTMLInputElement | null>; groupSuggestions: string[]; canPublish: boolean }) {
  return <>
    <AdminFormField id={validation.props("title").id} label="Tên hiển thị" error={validation.message("title")}><input {...validation.props("title")} className="admin-input" ref={titleRef} maxLength={220} onChange={(event) => update("title", event.target.value)} required value={form.title} /></AdminFormField>
    <AdminFormField id={validation.props("groupName").id} label="Nhóm hiển thị" error={validation.message("groupName")}>
      <>
        <input {...validation.props("groupName")} autoComplete="off" className="admin-input" list="support-download-groups" maxLength={120} onChange={(event) => update("groupName", event.target.value || null)} placeholder="Ví dụ: Driver trên Windows" value={form.groupName ?? ""} />
        <datalist id="support-download-groups">{groupSuggestions.map((name) => <option key={name} value={name} />)}</datalist>
      </>
    </AdminFormField>
    <p className="admin-help -mt-2">Các tệp cùng nhóm nằm chung một khối trên trang Hỗ trợ cài đặt (nhóm xếp theo thứ tự tệp đầu tiên của nhóm). Để trống thì vào nhóm &ldquo;Khác&rdquo;.</p>
    <AdminFormField id={validation.props("description").id} label="Mô tả" error={validation.message("description")}><textarea {...validation.props("description")} className="min-h-28" maxLength={10000} onChange={(event) => update("description", event.target.value || null)} value={form.description ?? ""} /></AdminFormField>
    <div className="admin-form-grid"><AdminFormField id={validation.props("meta").id} label="Thông tin phụ" error={validation.message("meta")}><input {...validation.props("meta")} className="admin-input" maxLength={160} onChange={(event) => update("meta", event.target.value || null)} value={form.meta ?? ""} /></AdminFormField><AdminFormField id={validation.props("sortOrder").id} label="Thứ tự" error={validation.message("sortOrder")}><input {...validation.props("sortOrder")} className="admin-input" max={10000} min={0} onChange={(event) => update("sortOrder", Number(event.target.value))} type="number" value={form.sortOrder} /></AdminFormField></div>
    <AdminCheckbox checked={form.isEnabled} disabled={!canPublish} onChange={(event) => update("isEnabled", event.target.checked)}>Hiển thị công khai trên website</AdminCheckbox>
    {canPublish ? null : <p className="admin-help">Cần quyền xuất bản tệp cài đặt để thay đổi hiển thị trên website.</p>}
  </>;
}

function ActiveExtras({ active, disabled, restore }: { active?: AdminSupportDownload; disabled: boolean; restore: ReturnType<typeof useRevisionRestore> }) {
  if (!active) return null;
  return <>
    {active.downloadUrl && active.status === "published" ? <AdminButton href={active.downloadUrl} target="_blank" variant="secondary"><Download aria-hidden="true" size={16} />Mở tệp công khai</AdminButton> : null}
    <details className="border-t border-[var(--cms-border)] pt-4"><summary className="admin-link cursor-pointer">Lịch sử và khôi phục</summary><RevisionHistory disabled={disabled} expectedVersion={active.draftVersion} id={active.id} target="downloads" onRestorePendingChange={restore.onPendingChange} onRestored={restore.onRestored} /></details>
  </>;
}

function EditorActions({ active, dirty, busy, archived, canEdit, canUpdate, onDiscard, onArchive }: { active?: AdminSupportDownload; dirty: boolean; busy: boolean; archived: boolean; canEdit: boolean; canUpdate: boolean; onDiscard: () => void; onArchive: () => void }) {
  return <>{dirty ? <AdminButton disabled={busy} onClick={onDiscard} variant="secondary"><RotateCcw aria-hidden="true" size={16} />Bỏ thay đổi</AdminButton> : null}{active ? <AdminButton disabled={busy || dirty || !canUpdate} hideWithoutPermission onClick={onArchive} permission="support_downloads.publish" variant="secondary">{archived ? <ArchiveRestore aria-hidden="true" size={16} /> : <Archive aria-hidden="true" size={16} />}{archived ? "Khôi phục" : "Lưu trữ"}</AdminButton> : null}<AdminButton disabled={busy || !dirty || archived || !canEdit} form="support-download-editor" type="submit" permission={active ? "support_downloads.update" : "support_downloads.create"}><Save aria-hidden="true" size={16} />{busy ? "Đang lưu…" : "Lưu"}</AdminButton></>;
}

export function SupportDownloadManagerList({
  items,
  initialSelectedId,
  startCreating = false,
}: {
  items: AdminSupportDownload[];
  initialSelectedId?: string;
  startCreating?: boolean;
}) {
  const { can } = useAdminPermissions();
  const clientReady = useAdminClientReady();
  const router = useRouter();
  const { show: showToast } = useAdminToast();
  const initialActive = items.find((item) => item.id === initialSelectedId);
  const [rows, setRows] = useState(items);
  // Thao tác hàng loạt xong gọi router.refresh(): nhận danh sách mới từ máy chủ thay cho bản đang giữ.
  const [loadedItems, setLoadedItems] = useState(items);
  if (loadedItems !== items) {
    setLoadedItems(items);
    setRows(items);
  }
  const [activeId, setActiveId] = useState<string | null>(initialActive?.id ?? null);
  // Phiên bản gắn với bản nhập đang sửa; refresh danh sách không được thay version của bản nhập cũ.
  const [activeSnapshot, setActiveSnapshot] = useState(initialActive);
  const [form, setForm] = useState<AdminSupportDownloadInput | null>(() => startForm(startCreating, initialActive));
  const [initialValues, setInitialValues] = useState<AdminSupportDownloadInput | null>(() => startForm(startCreating, initialActive));
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [isSaving, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const validation = useDownloadValidation();
  const formElement = useRef<HTMLFormElement>(null);
  useEffect(() => {
    function onSave(event: KeyboardEvent) {
      if (formElement.current && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); formElement.current.requestSubmit(); }
    }
    window.addEventListener("keydown", onSave);
    return () => window.removeEventListener("keydown", onSave);
  }, []);
  const saving = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [isUploading, setUploading] = useState(false);
  // Tự tải tệp về thư viện khi nhập link (chỉ PDF, tệp nén, tài liệu Office ≤ 20 MB lưu được; loại khác giữ nguyên dạng link).
  const [autoImport, setAutoImport] = useState(true);
  const [importNote, setImportNote] = useState<ImportNote>(null);
  const importedUrl = useRef("");
  const revisionRestore = useRevisionRestore();
  const busy = isSaving || isUploading || revisionRestore.restoring;
  const onUploadingChange = useCallback((pending: boolean) => {
    uploading.current = pending;
    setUploading(pending);
  }, []);
  const active = activeDownload(activeSnapshot, activeId, rows);
  // Gợi ý nhóm: các nhóm đã dùng trước, rồi tới nhóm mẫu chưa dùng.
  const groupSuggestions = useMemo(() => {
    const used = rows.flatMap((item) => item.groupName ? [item.groupName] : []);
    return [...new Set([...used, ...presetGroups])];
  }, [rows]);
  const dirty = !equalValues(form, initialValues);
  const archived = active?.status === "archived";
  const canPublish = can("support_downloads.publish");
  const canEdit = canEditDownload(can, canPublish, active);

  useNavigationGuard(!revisionRestore.completing && (dirty || busy), () => {
    showToast(busy ? "Đang xử lý tệp cài đặt. Vui lòng chờ trước khi rời trang." : "Bạn có thay đổi chưa lưu. Hãy lưu hoặc bỏ thay đổi trước khi rời trang.", "warning");
  });

  const processingNow = () => saving.current || uploading.current || revisionRestore.pending.current;
  const editLocked = () => saving.current || revisionRestore.pending.current || !canEdit;

  function allowSelectionChange() {
    if (processingNow()) {
      showToast("Đang xử lý tệp cài đặt. Vui lòng chờ trước khi đổi hoặc đóng.", "info");
      return false;
    }
    if (!dirty) return true;
    showToast("Hãy lưu hoặc bỏ thay đổi hiện tại trước khi chọn tệp cài đặt khác.", "warning");
    return false;
  }

  function resetNotes() {
    setSaveError(""); validation.reset(); setImportNote(null); importedUrl.current = "";
  }

  // Mở (hoặc đóng khi values là null) khung sửa cho một mục.
  function openEditor(item: AdminSupportDownload | undefined, values: AdminSupportDownloadInput | null) {
    setActiveId(item?.id ?? null);
    setActiveSnapshot(item);
    setForm(values);
    setInitialValues(values);
    resetNotes();
  }

  function select(item: AdminSupportDownload) {
    if (!allowSelectionChange()) return;
    openEditor(item, valuesOf(item));
  }

  function create() {
    if (!can("support_downloads.create") || !allowSelectionChange()) return;
    setActiveId(null);
    setActiveSnapshot(undefined);
    setForm({ ...blank });
    setInitialValues({ ...blank });
    resetNotes();
  }

  function closeEditor() {
    if (!allowSelectionChange()) return;
    openEditor(undefined, null);
  }

  function update<K extends keyof AdminSupportDownloadInput>(key: K, value: AdminSupportDownloadInput[K]) {
    if (editLocked()) return;
    setForm((current) => current ? { ...current, [key]: value } : current);
  }

  // Một mục chỉ có MỘT nguồn: chọn tệp thì bỏ link, nhập link thì bỏ tệp.
  function pickFile(fileMediaId: string | null) {
    if (editLocked()) return;
    setImportNote(null);
    setForm((current) => current ? { ...current, fileMediaId, externalUrl: fileMediaId ? null : current.externalUrl } : current);
  }

  function typeLink(value: string) {
    if (editLocked()) return;
    const externalUrl = value.trim() ? value : null;
    setImportNote(null);
    setForm((current) => current ? { ...current, externalUrl, fileMediaId: externalUrl ? null : current.fileMediaId } : current);
  }

  // Tự tải tệp từ link vào thư viện. Được: lưu luôn như khi tải tệp lên. Không được (quá 20 MB, .exe/.msi…, link lỗi): giữ link, báo lý do.
  async function importFromLink(rawUrl: string) {
    const url = rawUrl.trim();
    if (!url || !canEdit || archived || processingNow()) return;
    const problem = externalUrlProblem(url);
    if (problem) { setImportNote({ tone: "error", text: problem }); return; }
    if (importedUrl.current === url) return;
    importedUrl.current = url;
    onUploadingChange(true);
    setImportNote({ tone: "info", text: "Đang kiểm tra link và tải tệp về thư viện…" });
    try {
      const payload = await requestAdminJson("/api/v1/admin/media/import-url", "POST", { url }, "Không thể tải tệp từ link lúc này.");
      const outcome = interpretLinkImport(payload);
      onUploadingChange(false);
      if (outcome.kind === "imported") {
        setImportNote({ tone: "success", text: `Đã tải ${outcome.asset.originalName} về thư viện.` });
        await saveUploadedFile(outcome.asset, "link");
        return;
      }
      const suggestedTitle = titleFromLink(url);
      setForm((current) => current && !current.title.trim() && suggestedTitle ? { ...current, title: suggestedTitle } : current);
      setImportNote({ tone: "info", text: `${outcome.message} Giữ nguyên dạng link: website sẽ mở trực tiếp link này khi người dùng bấm Tải xuống.` });
    } catch (error) {
      onUploadingChange(false);
      importedUrl.current = "";
      setImportNote({ tone: "error", text: error instanceof Error ? error.message : "Không thể tải tệp từ link lúc này." });
    }
  }

  // Link vừa dán hoặc rời ô nhập: tự tải về thư viện khi bật tự tải và link chưa thử.
  const shouldImport = (url: string) => shouldAutoImportLink({ autoImport, url, lastTried: importedUrl.current });
  function blurLink(value: string) {
    if (shouldImport(value)) void importFromLink(value);
  }
  function pasteLink(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text").trim();
    if (!shouldImport(text)) return;
    event.preventDefault();
    typeLink(text);
    void importFromLink(text);
  }

  function discardChanges() {
    if (processingNow()) return;
    setForm(initialValues);
    resetNotes();
    titleInput.current?.focus();
    showToast("Đã bỏ các thay đổi chưa lưu.", "info");
  }

  function applySaved(download: AdminSupportDownload) {
    setRows((current) => current.some((item) => item.id === download.id)
      ? current.map((item) => item.id === download.id ? download : item)
      : [...current, download]);
    openEditor(download, valuesOf(download));
  }

  // Gửi lưu với khóa chống bấm hai lần; lỗi thì báo ở khung sửa và toast.
  async function persist(values: AdminSupportDownloadInput, notes: { update: string; create: string }, successMessage: string, fallbackError: string) {
    saving.current = true;
    setBusy(true);
    try {
      applySaved(await saveDownload(active, values, notes));
      showToast(successMessage, "success");
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : fallbackError;
      setSaveError(message); showToast(message, "error");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (!form || archived || processingNow() || !canEdit || !dirty) return;
    setSaveError("");
    const parsed = downloadFormSchema.safeParse(form);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    await persist(parsed.data, { update: "Cập nhật từ trình biên tập tệp cài đặt", create: "Tạo từ trình biên tập tệp cài đặt" }, active ? "Đã lưu tệp cài đặt và tạo phiên bản mới." : "Đã thêm tệp cài đặt.", "Không kết nối được máy chủ.");
  }

  async function saveUploadedFile(asset: MediaAsset, origin: "upload" | "link" = "upload") {
    if (!form || archived || saving.current || revisionRestore.pending.current || !canEdit) throw new Error("Không thể lưu tệp lúc này. Vui lòng chọn lại tệp trong thư viện.");
    const values = {
      ...form,
      fileMediaId: asset.id,
      externalUrl: null,
      title: form.title.trim() || titleFromFileName(asset.originalName),
    };
    setForm(values);
    setSaveError("");
    const parsed = downloadFormSchema.safeParse(values);
    if (!parsed.success) {
      validation.report(parsed.error.issues);
      const message = "Tệp đã tải lên thư viện. Sửa thông tin được đánh dấu rồi bấm Lưu để hoàn tất.";
      setSaveError(message);
      showToast(message, "error");
      return;
    }
    validation.reset();
    await persist(parsed.data, { update: "Tải tệp mới từ trình biên tập tệp cài đặt", create: "Tải tệp lên và tạo bản nháp tự động" }, uploadedMessage(origin === "link", Boolean(active)), "Không thể lưu tệp cài đặt vừa tải lên.");
  }

  async function changeArchiveState() {
    if (processingNow() || !can("support_downloads.update") || !canPublish) return;
    if (!active || dirty) {
      if (dirty) showToast("Hãy lưu hoặc bỏ thay đổi trước khi lưu trữ.", "warning");
      return;
    }
    setSaveError("");
    saving.current = true;
    setBusy(true);
    try {
      const download = await requestJson(`/api/v1/admin/support-downloads/${active.id}`, "PATCH", {
        action: archived ? "restore" : "archive",
        expectedVersion: active.draftVersion,
      });
      applySaved(download);
      showToast(archived ? "Đã khôi phục tệp cài đặt về bản nháp." : "Đã chuyển tệp cài đặt vào lưu trữ.", archived ? "success" : "warning");
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không kết nối được máy chủ.";
      setSaveError(message); showToast(message, "error");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const locked = busy || archived || !canEdit;
  const editor = <>
    <EditorHeader active={active} dirty={dirty} hasForm={form !== null} />
    <div className="admin-list-manager__form">
      {form ? <form className="grid gap-4" id="support-download-editor" noValidate onSubmit={event => { event.preventDefault(); void save(); }} ref={formElement}>
        <EditorNotices archived={archived} canEdit={canEdit} publishedLocked={active?.status === "published" && !canPublish} saveError={saveError} summary={validation.summary} />
        <fieldset className="grid gap-4" disabled={locked}>
          <div {...validation.props("fileMediaId")} tabIndex={-1}><MediaPicker disabled={locked} files hint="Tải tệp mới sẽ tự lưu thông tin hiện tại. Chọn tệp có sẵn từ thư viện thì bấm Lưu để hoàn tất." onUploadingChange={onUploadingChange} onChange={pickFile} onUploaded={(asset) => saveUploadedFile(asset)} value={form.fileMediaId} /></div>
          {validation.message("fileMediaId")}
          <LinkSourceField autoImport={autoImport} form={form} importNote={importNote} locked={locked} onAutoImport={setAutoImport} onBlur={blurLink} onEnter={(value) => void importFromLink(value)} onImport={() => { importedUrl.current = ""; void importFromLink(form.externalUrl ?? ""); }} onPaste={pasteLink} onType={typeLink} validation={validation} />
          <DetailFields canPublish={canPublish} form={form} groupSuggestions={groupSuggestions} titleRef={titleInput} update={update} validation={validation} />
        </fieldset>
        <ActiveExtras active={active} disabled={dirty || busy || !canEdit} restore={revisionRestore} />
      </form> : <AdminEmptyState action={<AdminButton hideWithoutPermission permission="support_downloads.create" onClick={create}>Thêm tệp cài đặt</AdminButton>} description="Chọn một tệp trong bảng để chỉnh sửa." icon={<FileDown aria-hidden="true" size={20} />} title="Chưa chọn tệp cài đặt" />}
    </div>
  </>;

  const actions = form ? <EditorActions active={active} archived={archived} busy={busy} canEdit={canEdit} canUpdate={can("support_downloads.update")} dirty={dirty} onArchive={changeArchiveState} onDiscard={discardChanges} /> : null;

  return <AdminListPage><AdminCard><DownloadsList clientReady={clientReady} filter={filter} onCreate={create} onFilter={setFilter} onQuery={setQuery} onSelect={select} query={query} rows={rows} /></AdminCard><AdminSidePanel label={active ? `Tệp cài đặt: ${active.title}` : "Thêm tệp cài đặt"} footer={actions} isOpen={form !== null} onClose={closeEditor}>{editor}</AdminSidePanel></AdminListPage>;
}
