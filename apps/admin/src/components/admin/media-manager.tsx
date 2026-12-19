"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { anyMediaAccept } from "@iorder/shared/server/media/media-types";
import { useWebsiteUrl } from "./website-origin-context";
import { ChevronLeft, ChevronRight, Copy, ExternalLink, ImageIcon, LayoutGrid, List, Trash2, UploadCloud } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type FormEvent } from "react";

import type { MediaAsset, MediaListQuery, MediaUsage } from "@iorder/shared/server/media/media.contract";
import { mediaAssetSchema, mediaListResponseSchema, mediaUsageSchema } from "@iorder/shared/server/media/media.contract";

import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { AdminBulkMenu } from "./ui/admin-bulk-menu";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminButton } from "./ui/admin-button";
import { AdminPagination } from "./ui/admin-pagination";
import { AdminFileIcon, fileKindOf } from "./ui/admin-file-icon";
import { useRowSelection } from "./ui/content-bulk-bar";
import { AdminCard } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminEmptyState } from "./ui/admin-empty-state";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { useNavigationGuard } from "./ui/use-navigation-guard";

type MediaFilter = "all" | "images" | "documents" | "missing_alt";
const filterLabels: Record<Exclude<MediaFilter, "all">, string> = { images: "Hình ảnh", documents: "Tài liệu", missing_alt: "Ảnh thiếu mô tả" };
function matchesFilter(asset: MediaAsset, filter: MediaFilter) {
  if (filter === "images") return isImage(asset);
  if (filter === "documents") return !isImage(asset);
  if (filter === "missing_alt") return isImage(asset) && !asset.altText;
  return true;
}
type MediaView = "grid" | "list";
const uploadHint = "Ảnh PNG, JPEG, WebP, GIF, AVIF, SVG; tệp PDF, ZIP, RAR, 7Z, GZ, Word, Excel, PowerPoint. Tối đa 20 MB mỗi tệp.";

// Kiểu xem (lưới/danh sách) nhớ theo trình duyệt; bộ nhớ trình duyệt bị chặn thì nhớ trong phiên.
const viewKey = "iorder.cms.media-view";
const viewListeners = new Set<() => void>();
let memoryView: MediaView = "grid";
function readView(): MediaView {
  try { return localStorage.getItem(viewKey) === "list" ? "list" : localStorage.getItem(viewKey) === "grid" ? "grid" : memoryView; } catch { return memoryView; }
}
function writeView(next: MediaView) {
  memoryView = next;
  try { localStorage.setItem(viewKey, next); } catch { /* chỉ nhớ trong phiên */ }
  viewListeners.forEach((listener) => listener());
}
function useMediaView() {
  return useSyncExternalStore((listener) => { viewListeners.add(listener); return () => { viewListeners.delete(listener); }; }, readView, () => "grid" as MediaView);
}

type LoadPage = (nextPage: number, nextFilter?: MediaFilter, nextQuery?: string, nextOrder?: string, nextPageSize?: number) => Promise<void>;
type EditorState = { dirty: boolean; pending: boolean };

// Thứ tự dạng "khóa:chiều"; mặc định mới tải lên trước.
function initialOrder(query: MediaListQuery) {
  return `${query.sort ?? "createdAt"}:${query.dir ?? "desc"}`;
}

// Loại mở từ thanh bên (Thư viện ảnh, Tệp tải lên) là loại gốc của màn: không hiện thẻ lọc, "Xóa bộ lọc" đưa về đúng loại này.
function homeTypeOf(type: MediaFilter): MediaFilter {
  return type === "images" || type === "documents" ? type : "all";
}

/** Ghi trạng thái danh sách lên địa chỉ trang (bỏ giá trị mặc định cho gọn). */
function syncMediaUrl(page: number, pageSize: number, filter: MediaFilter, query: string, order: string) {
  const [sort, dir] = order.split(":");
  const url = new URL(window.location.href);
  url.searchParams.set("page", String(page));
  if (pageSize === 25) url.searchParams.delete("pageSize"); else url.searchParams.set("pageSize", String(pageSize));
  url.searchParams.set("type", filter);
  if (query) url.searchParams.set("query", query); else url.searchParams.delete("query");
  if (order === "createdAt:desc") { url.searchParams.delete("sort"); url.searchParams.delete("dir"); } else { url.searchParams.set("sort", sort); url.searchParams.set("dir", dir); }
  window.history.replaceState(null, "", url);
}

function deleteSummary(deleted: string[], inUse: string[], failed: string[]) {
  const kept = inUse.length ? `Giữ lại ${inUse.length} tệp đang được dùng: ${inUse.slice(0, 3).join(", ")}${inUse.length > 3 ? "…" : ""}.` : "";
  return [deleted.length ? `Đã xóa ${deleted.length} tệp.` : "", kept, failed.length ? `Không xóa được ${failed.length} tệp.` : ""].filter(Boolean).join(" ");
}

function uploadFailureText(file: File, error: unknown) {
  return `${file.name}: ${error instanceof Error && !(error instanceof TypeError) ? error.message : "không kết nối được máy chủ"}`;
}

function uploadSuccessText(query: string, count: number, uploaded: number) {
  if (query) return "Đã tải tệp lên. Tìm kiếm lại hoặc xóa từ khóa để thấy tệp mới.";
  return count > 1 ? `Đã tải lên ${uploaded} tệp.` : "Đã tải tệp lên thư viện.";
}

/** Tải một tệp lên; trả về tệp đã lưu hoặc ném lỗi. */
async function uploadOne(file: File) {
  const body = new FormData();
  body.set("file", file);
  const response = await fetch("/api/v1/admin/media", { method: "POST", body });
  const result = await readAdminJson(response);
  if (!response.ok || !result.asset?.id) throw adminApiError(result, "Không thể tải tệp lên.");
  const parsed = mediaAssetSchema.safeParse(result.asset);
  if (!parsed.success) throw new Error("Máy chủ đã nhận tệp nhưng phản hồi không hợp lệ. Hãy kiểm tra thư viện trước khi tải lại.");
  return parsed.data;
}

function emptyListTexts(loading: boolean, emptyLibrary: boolean, homeType: MediaFilter) {
  if (loading) return { title: "Đang tải thư viện…", description: "Vui lòng chờ trong giây lát." };
  if (!emptyLibrary) return { title: "Không có kết quả", description: "Thử từ khóa hoặc bộ lọc khác; nếu trang hiện tại đã hết dữ liệu, hãy quay về trang trước." };
  const title = homeType === "images" ? "Chưa có hình ảnh nào" : homeType === "documents" ? "Chưa có tài liệu nào" : "Thư viện chưa có tệp";
  return { title, description: `Bấm “Tải tệp lên” hoặc kéo thả tệp vào đây. ${uploadHint}` };
}

const mediaColumns: AdminDataTableColumn<MediaAsset>[] = [
  { id: "file", label: "Tệp", defaultWidth: 380, minWidth: 240, sortKey: "name", sortFirst: "asc", cell: (asset) => <span className="admin-media-row"><Thumb asset={asset} size={40} /><span><strong>{asset.originalName}</strong><small>{fileTypeLabel(asset)}</small></span></span> },
  { id: "size", label: "Dung lượng", defaultWidth: 130, align: "right", sortKey: "size", sortFirst: "desc", cell: (asset) => formatFileSize(asset.fileSize) },
  { id: "alt", label: "Mô tả ảnh", defaultWidth: 260, cell: (asset) => !isImage(asset) ? <span className="admin-field__hint">—</span> : asset.altText ? <span className="admin-media-row__alt" title={asset.altText}>{asset.altText}</span> : <AdminStatusBadge tone="warning">Thiếu mô tả ảnh</AdminStatusBadge> },
  { id: "caption", label: "Chú thích", defaultWidth: 220, defaultHidden: true, cell: (asset) => asset.caption ? <span className="admin-media-row__alt" title={asset.caption}>{asset.caption}</span> : <span className="admin-field__hint">—</span> },
];

function viewButtonClass(active: boolean) {
  return active ? "admin-view-toggle__btn admin-view-toggle__btn--active" : "admin-view-toggle__btn";
}

function MediaFilterBar({ query, filter, homeType, order, view, locked, searchDraft, setSearchDraft, loadPage }: { query: string; filter: MediaFilter; homeType: MediaFilter; order: string; view: MediaView; locked: boolean; searchDraft: string; setSearchDraft: (value: string) => void; loadPage: LoadPage }) {
  const chips: AdminFilterChip[] = [
    ...(query ? [{ key: "query", label: `Từ khóa: “${query}”`, onRemove: () => { setSearchDraft(""); void loadPage(1, filter, ""); } }] : []),
    ...(filter !== "all" && filter !== homeType ? [{ key: "type", label: `Loại: ${filterLabels[filter]}`, onRemove: () => void loadPage(1, homeType) }] : []),
  ];
  return <AdminFilterBar onSubmit={(event) => { event.preventDefault(); void loadPage(1, filter, searchDraft); }} chips={chips} onClearAll={() => { setSearchDraft(""); void loadPage(1, homeType, ""); }} search={<AdminSearchField disabled={locked} label="Tìm tệp" maxLength={160} onChange={event => setSearchDraft(event.target.value)} placeholder="Tên tệp, mô tả hoặc chú thích" value={searchDraft} />}>
    <select aria-label="Lọc loại tệp" disabled={locked} onChange={(event) => void loadPage(1, event.target.value as MediaFilter)} value={filter}><option value="all">Tất cả loại tệp</option><option value="images">Hình ảnh</option><option value="documents">Tài liệu</option><option value="missing_alt">Ảnh thiếu mô tả</option></select>
    {view === "grid" ? <select aria-label="Sắp xếp tệp" disabled={locked} onChange={(event) => void loadPage(1, filter, query, event.target.value)} value={order}><option value="createdAt:desc">Mới tải lên trước</option><option value="createdAt:asc">Cũ nhất trước</option><option value="name:asc">Tên A → Z</option><option value="name:desc">Tên Z → A</option><option value="size:desc">Dung lượng lớn nhất</option><option value="size:asc">Dung lượng nhỏ nhất</option></select> : null}
    <div aria-label="Kiểu hiển thị" className="admin-view-toggle" role="group">
      <button aria-pressed={view === "grid"} className={viewButtonClass(view === "grid")} onClick={() => writeView("grid")} title="Dạng lưới" type="button"><LayoutGrid aria-hidden="true" size={16} /><span>Lưới</span></button>
      <button aria-pressed={view === "list"} className={viewButtonClass(view === "list")} onClick={() => writeView("list")} title="Dạng danh sách" type="button"><List aria-hidden="true" size={16} /><span>Danh sách</span></button>
    </div>
  </AdminFilterBar>;
}

function MediaTile({ asset, selected, active, onToggle, onOpen }: { asset: MediaAsset; selected: boolean; active: boolean; onToggle: (id: string, checked: boolean) => void; onOpen: (id: string) => void }) {
  return <li className={selected ? "admin-media-grid__item admin-media-grid__item--selected" : "admin-media-grid__item"}>
    <input aria-label={`Chọn ${asset.originalName}`} checked={selected} className="admin-media-grid__check" onChange={(event) => onToggle(asset.id, event.target.checked)} type="checkbox" />
    <button aria-label={`Xem chi tiết ${asset.originalName}`} className={active ? "admin-media-tile admin-media-tile--active" : "admin-media-tile"} onClick={() => onOpen(asset.id)} type="button">
      <Thumb asset={asset} size={220} />
      <span className="admin-media-tile__name" title={asset.originalName}>{asset.originalName}</span>
      <span className="admin-media-tile__meta">{formatFileSize(asset.fileSize)}{isImage(asset) && !asset.altText ? <AdminStatusBadge tone="warning">Thiếu mô tả</AdminStatusBadge> : null}</span>
    </button>
  </li>;
}

function MediaListBody({ assets, listError, unfiltered, locked, empty, view, allSelected, canUpload, selectedIds, activeId, order, onClearFilters, onToggle, onOpen, setSelectedIds, loadSorted }: {
  assets: MediaAsset[];
  listError: string;
  unfiltered: boolean;
  locked: boolean;
  empty: { title: string; description: string };
  view: MediaView;
  allSelected: boolean;
  canUpload: boolean;
  selectedIds: string[];
  activeId: string | null;
  order: string;
  onClearFilters: () => void;
  onToggle: (id: string, checked: boolean) => void;
  onOpen: (id: string) => void;
  setSelectedIds: (ids: string[]) => void;
  loadSorted: (order: string) => void;
}) {
  if (assets.length === 0) return listError ? null : <div className="p-[var(--cms-card-padding)]"><AdminEmptyState action={!unfiltered ? <AdminButton disabled={locked} onClick={onClearFilters} variant="secondary">Xóa bộ lọc</AdminButton> : undefined} description={empty.description} icon={<ImageIcon aria-hidden="true" size={21} />} title={empty.title} /></div>;
  if (view === "grid") return <>
    <div className="admin-media-select-row">
      <label className="admin-media-select-all"><input checked={allSelected} onChange={(event) => setSelectedIds(event.target.checked ? assets.map((asset) => asset.id) : [])} type="checkbox" />Chọn tất cả trên trang</label>
      {canUpload ? <span>Kéo thả tệp vào đây để tải lên, tối đa 20 MB mỗi tệp</span> : null}
    </div>
    <ul aria-label="Tệp trong thư viện" className="admin-media-grid">{assets.map((asset) => <MediaTile active={asset.id === activeId} asset={asset} key={asset.id} onOpen={onOpen} onToggle={onToggle} selected={selectedIds.includes(asset.id)} />)}</ul></>;
  const [sortKey, sortDir] = order.split(":") as [string, "asc" | "desc"];
  return <AdminDataTable columns={mediaColumns} emptyMessage="Không có tệp." getRowId={(asset) => asset.id} getRowLabel={(asset) => asset.originalName} onRowClick={(asset) => onOpen(asset.id)} onSortChange={(next) => loadSorted(next ? `${next.key}:${next.dir}` : "createdAt:desc")} onSelectionChange={setSelectedIds} rows={assets} selectedIds={selectedIds} sort={sortKey === "createdAt" ? null : { key: sortKey, dir: sortDir }} tableId="media" />;
}

export function MediaManager({ initialPage, initialQuery }: { initialPage: { assets: MediaAsset[]; page: number; pageSize: number; total: number; totalPages: number }; initialQuery: MediaListQuery }) {
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const { can } = useAdminPermissions();
  const view = useMediaView();
  const [assets, setAssets] = useState(initialPage.assets);
  const [page, setPage] = useState(initialPage.page);
  const [total, setTotal] = useState(initialPage.total);
  const [pageSize, setPageSize] = useState(initialPage.pageSize);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const [loading, setLoading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const listing = useRef(false);
  const [listError, setListError] = useState("");
  const [query, setQuery] = useState(initialQuery.query);
  const [searchDraft, setSearchDraft] = useState(initialQuery.query);
  const [filter, setFilter] = useState<MediaFilter>(initialQuery.type);
  const [order, setOrder] = useState(initialOrder(initialQuery));
  const homeType = homeTypeOf(initialQuery.type);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const uploading = useRef(false);
  // Chọn nhiều để xóa hàng loạt; tự bỏ chọn khi đổi trang/bộ lọc.
  const { selectedIds, setSelectedIds, clear: clearSelection } = useRowSelection(`${page}|${filter}|${query}|${order}`);
  const editorStates = useRef(new Map<string, EditorState>());
  const reportEditorState = useCallback((id: string, state: EditorState | null) => {
    if (state) editorStates.current.set(id, state);
    else editorStates.current.delete(id);
  }, []);
  useNavigationGuard(busy, () => showToast("Đang tải tệp lên. Vui lòng chờ trước khi rời thư viện.", "info"));
  const editing = () => [...editorStates.current.values()].some(state => state.pending || state.dirty);
  const activeEditor = () => activeId ? editorStates.current.get(activeId) : undefined;

  async function loadPage(nextPage: number, nextFilter: MediaFilter = filter, nextQuery: string = query, nextOrder: string = order, nextPageSize: number = pageSize) {
    if (listing.current || uploading.current || editing()) {
      showToast("Hãy hoàn tất xử lý và lưu hoặc bỏ thay đổi thông tin tệp trước khi chuyển bộ lọc.", "warning");
      return;
    }
    listing.current = true;
    setLoading(true);
    setListError("");
    try {
      const [sort, dir] = nextOrder.split(":");
      const params = new URLSearchParams({ page: String(nextPage), pageSize: String(nextPageSize), type: nextFilter, query: nextQuery, sort, dir });
      const response = await fetch(`/api/v1/admin/media?${params}`);
      const body = await readAdminJson(response);
      if (!response.ok) throw adminApiError(body, "Không tải được danh sách tệp.");
      const result = mediaListResponseSchema.safeParse(body);
      if (!result.success || result.data.page !== nextPage || result.data.pageSize !== nextPageSize) throw new Error("Phản hồi danh sách tệp không hợp lệ.");
      setAssets(result.data.assets);
      setPage(result.data.page);
      setPageSize(nextPageSize);
      setTotal(result.data.total);
      setFilter(nextFilter);
      setQuery(nextQuery);
      setOrder(nextOrder);
      syncMediaUrl(result.data.page, nextPageSize, nextFilter, nextQuery, nextOrder);
    } catch (error) { setListError(error instanceof Error ? error.message : "Không tải được danh sách tệp."); }
    finally { listing.current = false; setLoading(false); }
  }

  function handleDeleted(id: string) {
    setAssets(current => current.filter(item => item.id !== id));
    setTotal(current => Math.max(0, current - 1));
    setActiveId(null);
  }
  const visibleAssets = useMemo(() => assets.filter((asset) => matchesFilter(asset, filter)), [assets, filter]);
  const activeAsset = assets.find((asset) => asset.id === activeId) ?? null;
  const activeIndex = activeAsset ? visibleAssets.findIndex((asset) => asset.id === activeAsset.id) : -1;
  const toggleSelected = (id: string, checked: boolean) => setSelectedIds(checked ? [...selectedIds, id] : selectedIds.filter((item) => item !== id));
  const allSelected = visibleAssets.length > 0 && visibleAssets.every((asset) => selectedIds.includes(asset.id));

  // Đang sửa dở thông tin tệp: hỏi trước khi bỏ thay đổi chưa lưu; đang lưu thì không cho rời.
  async function mayLeaveEditor() {
    const state = activeEditor();
    if (state?.pending) return false;
    return !state?.dirty || await confirm({ title: "Bỏ thay đổi chưa lưu?", message: "Mô tả hoặc chú thích vừa nhập chưa được lưu.", confirmLabel: "Bỏ thay đổi", cancelLabel: "Tiếp tục sửa", tone: "danger" });
  }

  // Xem tệp trước/sau trong khung chi tiết (nút hoặc phím ← →); hỏi trước nếu đang có thay đổi chưa lưu.
  async function step(delta: number) {
    const next = visibleAssets[activeIndex + delta];
    if (!next || !activeId) return;
    if (!await mayLeaveEditor()) return;
    setActiveId(next.id);
  }
  const stepRef = useRef(step);
  useEffect(() => { stepRef.current = step; });
  useEffect(() => {
    if (!activeId) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]") || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") { event.preventDefault(); void stepRef.current(-1); }
      if (event.key === "ArrowRight") { event.preventDefault(); void stepRef.current(1); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId]);

  // Xóa hàng loạt từng tệp; tệp đang được dùng (409) bị bỏ qua và báo lại.
  async function removeSelected() {
    const targets = visibleAssets.filter((asset) => selectedIds.includes(asset.id));
    if (!targets.length || busy || loading) return;
    if (!await confirm({ title: `Xóa ${targets.length} tệp đã chọn?`, message: "Tệp đang được dùng trong nội dung sẽ được giữ lại. Thao tác không thể hoàn tác.", confirmLabel: "Xóa", tone: "danger" })) return;
    setBusy(true);
    const deleted: string[] = [];
    const inUse: string[] = [];
    const failed: string[] = [];
    for (const asset of targets) {
      try {
        const response = await fetch(`/api/v1/admin/media/${asset.id}`, { method: "DELETE" });
        const result = await readAdminJson(response);
        if (response.ok && result.queuedId === asset.id) deleted.push(asset.id);
        else if (response.status === 409) inUse.push(asset.originalName);
        else failed.push(asset.originalName);
      } catch { failed.push(asset.originalName); }
    }
    setAssets((current) => current.filter((item) => !deleted.includes(item.id)));
    setTotal((current) => Math.max(0, current - deleted.length));
    clearSelection();
    setBusy(false);
    showToast(deleteSummary(deleted, inUse, failed), failed.length || inUse.length ? "warning" : "success");
  }

  async function closePanel() {
    if (activeId && !await mayLeaveEditor()) return;
    setActiveId(null);
  }

  // Tệp vừa tải lên khớp trang đang xem (trang 1, không tìm kiếm, đúng bộ lọc) thì hiện ngay đầu danh sách.
  function showUploaded(asset: MediaAsset) {
    const fits = matchesFilter(asset, filter);
    const shown = !query && page === 1 && fits;
    if (shown) setAssets((current) => [asset, ...current.filter(item => item.id !== asset.id)].slice(0, pageSize));
    if (!query && fits) setTotal((current) => current + 1);
    return shown;
  }

  // Tải lên từ nút chọn tệp hoặc kéo thả (một hay nhiều tệp, lần lượt từng tệp).
  // Một tệp: xong thì mở chi tiết để thêm mô tả ngay. Nhiều tệp: báo tổng kết.
  async function uploadFiles(files: File[]) {
    if (!files.length || uploading.current || listing.current) return;
    if (editing()) {
      showToast("Hãy lưu hoặc bỏ thay đổi thông tin tệp trước khi tải tệp mới lên.", "warning");
      return;
    }
    uploading.current = true;
    setBusy(true);
    const failures: string[] = [];
    let uploaded = 0;
    let lastShown: string | null = null;
    try {
      for (const [index, file] of files.entries()) {
        setProgress({ done: index, total: files.length });
        try {
          const asset = await uploadOne(file);
          uploaded += 1;
          if (showUploaded(asset)) lastShown = asset.id;
        } catch (error) {
          failures.push(uploadFailureText(file, error));
        }
      }
      if (files.length === 1 && lastShown) setActiveId(lastShown);
      if (failures.length) showToast([uploaded ? `Đã tải lên ${uploaded}/${files.length} tệp.` : "Không tải được tệp nào.", ...failures.slice(0, 3)].join(" "), uploaded ? "warning" : "error");
      else showToast(uploadSuccessText(query, files.length, uploaded), "success");
    } finally {
      uploading.current = false;
      setProgress(null);
      setBusy(false);
    }
  }

  const canUpload = can("media.create");
  const draggingFiles = (event: DragEvent<HTMLElement>) => canUpload && event.dataTransfer.types.includes("Files");
  const locked = loading || busy;

  function drop(event: DragEvent<HTMLElement>) {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    if (!busy && !loading) void uploadFiles(Array.from(event.dataTransfer.files ?? []));
  }

  function clearFilters() {
    setSearchDraft("");
    void loadPage(1, homeType, "");
  }

  const unfiltered = filter === homeType && !query;
  const empty = emptyListTexts(loading, unfiltered && total === 0, homeType);

  return <AdminListPage>
    <AdminCard className="admin-media-library" onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDragOver={(event) => { if (draggingFiles(event)) { event.preventDefault(); setDragging(true); } }} onDrop={drop}>
      <AdminListHeader actions={<AdminButton disabled={locked} hideWithoutPermission leadingIcon={<UploadCloud aria-hidden="true" size={16} />} onClick={() => fileInput.current?.click()} permission="media.create" title={uploadHint}>{progress ? `Đang tải ${progress.done + 1}/${progress.total}…` : "Tải tệp lên"}</AdminButton>} description={`${total} tệp`} title="Thư viện hình ảnh & tệp" />
      {/* Chọn xong là tải lên ngay; ô chọn tệp gốc của trình duyệt hiện chữ tiếng Anh nên giấu đi. */}
      <input accept={anyMediaAccept} aria-label="Chọn ảnh hoặc tài liệu" className="sr-only" multiple onChange={(event) => { const picked = Array.from(event.target.files ?? []); event.target.value = ""; void uploadFiles(picked); }} ref={fileInput} tabIndex={-1} type="file" />
      {dragging ? <div aria-hidden="true" className="admin-media-library__drop">Thả tệp để tải lên</div> : null}
      <MediaFilterBar filter={filter} homeType={homeType} loadPage={loadPage} locked={locked} order={order} query={query} searchDraft={searchDraft} setSearchDraft={setSearchDraft} view={view} />
      <AdminBulkBar count={selectedIds.length} onClear={clearSelection}>
        <AdminBulkMenu busy={locked} actions={[{ key: "delete", label: "Xóa tệp đã chọn", icon: <Trash2 aria-hidden="true" />, count: selectedIds.length, disabledReason: can("media.delete") ? undefined : "Cần quyền xóa media.", tone: "danger", onSelect: () => void removeSelected() }]} />
      </AdminBulkBar>
      {listError ? <div className="admin-list-toolbar"><AdminNotice tone="error">{listError}</AdminNotice><AdminButton disabled={loading} onClick={() => void loadPage(page)} size="sm" variant="secondary">Thử lại</AdminButton></div> : null}
      <fieldset className="min-w-0" disabled={locked}>
        <MediaListBody activeId={activeId} allSelected={allSelected} assets={visibleAssets} canUpload={canUpload} empty={empty} listError={listError} loadSorted={(nextOrder) => void loadPage(1, filter, query, nextOrder)} locked={locked} onClearFilters={clearFilters} onOpen={setActiveId} onToggle={toggleSelected} order={order} selectedIds={selectedIds} setSelectedIds={setSelectedIds} unfiltered={unfiltered} view={view} />
      </fieldset>
      {page > totalPages ? <div className="admin-list-toolbar"><AdminButton disabled={locked} onClick={() => void loadPage(totalPages)} size="sm" variant="secondary">Về trang cuối có dữ liệu</AdminButton></div> : null}
      <AdminPagination unit="tệp" disabled={locked} onChange={(next) => void loadPage(next)} onPageSizeChange={(size) => void loadPage(1, filter, query, order, size)} page={page} pageSize={pageSize} total={total} totalPages={totalPages} />
    </AdminCard>
    <AdminSidePanel isOpen={Boolean(activeAsset)} label="Chi tiết tệp" onClose={() => void closePanel()}>
      {activeAsset ? <MediaDetail asset={activeAsset} key={activeAsset.id} navigation={{ index: activeIndex, total: visibleAssets.length, onStep: (delta) => void step(delta) }} onDeleted={handleDeleted} onSaved={(saved) => setAssets((current) => current.map((item) => item.id === saved.id ? saved : item))} onStateChange={reportEditorState} /> : null}
    </AdminSidePanel>
  </AdminListPage>;
}

function Thumb({ asset, size }: { asset: MediaAsset; size: number }) {
  return <span className="admin-media-thumb" style={size <= 48 ? { width: size, height: size } : undefined}>
    {/* contain: logo và ảnh tách nền hiện trọn vẹn, không bị xén như cover. */}
    {isImage(asset) ? <Image alt="" className="object-contain p-1" fill sizes={`${size}px`} src={asset.url} /> : <AdminFileIcon kind={fileKindOf(asset.mimeType)} size={size <= 48 ? "md" : "lg"} />}
  </span>;
}

type DetailNavigation = { index: number; total: number; onStep: (delta: number) => void };
type UsageState = { items: MediaUsage[]; error?: string } | null;

function DetailNav({ navigation }: { navigation: DetailNavigation }) {
  if (navigation.total <= 1 || navigation.index < 0) return null;
  return <nav aria-label="Chuyển tệp" className="admin-media-detail__nav">
    <AdminButton disabled={navigation.index <= 0} onClick={() => navigation.onStep(-1)} size="sm" title="Tệp trước (phím ←)" variant="ghost"><ChevronLeft aria-hidden="true" size={16} />Trước</AdminButton>
    <span className="admin-field__hint">{navigation.index + 1}/{navigation.total}</span>
    <AdminButton disabled={navigation.index >= navigation.total - 1} onClick={() => navigation.onStep(1)} size="sm" title="Tệp sau (phím →)" variant="ghost">Sau<ChevronRight aria-hidden="true" size={16} /></AdminButton>
  </nav>;
}

function UsageList({ usage }: { usage: UsageState }) {
  if (!usage) return <p className="admin-help" role="status">Đang kiểm tra nơi sử dụng…</p>;
  if (usage.error) return <p className="admin-help admin-text-warning" role="status">{usage.error}</p>;
  if (!usage.items.length) return <p className="admin-help">Chưa được dùng ở đâu.</p>;
  return <>
    <strong>Đang dùng tại {usage.items.length} nơi</strong>
    <ul>{usage.items.slice(0, 6).map((item) => <li key={`${item.entityType}-${item.entityId}`}>{item.location}: {item.href ? <Link href={item.href} title="Mở nơi đang dùng tệp này">{item.label}</Link> : item.label}</li>)}</ul>
    {usage.items.length > 6 ? <p className="admin-help">và {usage.items.length - 6} nơi khác.</p> : null}
  </>;
}

function deleteButtonTitle(inUse: boolean, isDirty: boolean) {
  if (inUse) return "Tệp đang được dùng — gỡ khỏi các nơi trên trước khi xóa";
  return isDirty ? "Lưu thông tin trước khi xóa tệp" : "Xóa tệp";
}

function fileFacts(asset: MediaAsset, dimensions: { width: number; height: number } | null) {
  return [fileTypeLabel(asset), formatFileSize(asset.fileSize), dimensions ? `${dimensions.width} × ${dimensions.height} px` : null].filter(Boolean).join(" · ");
}

// Chi tiết một tệp trong khung bên: xem lớn, nơi đang dùng, sửa mô tả/chú thích, xóa (chặn khi đang dùng).
function MediaDetail({ asset, navigation, onDeleted, onSaved, onStateChange }: { asset: MediaAsset; navigation: DetailNavigation; onDeleted: (id: string) => void; onSaved: (asset: MediaAsset) => void; onStateChange: (id: string, state: { dirty: boolean; pending: boolean } | null) => void }) {
  const { confirm } = useAdminConfirm();
  const { show: showToast } = useAdminToast();
  const [busy, setBusy] = useState(false);
  const mutating = useRef(false);
  const [metadata, setMetadata] = useState(() => ({ altText: asset.altText ?? "", caption: asset.caption ?? "" }));
  const { isDirty, markSaved } = useUnsavedChanges(metadata);
  const savedMetadata = useRef(metadata);
  const [usage, setUsage] = useState<UsageState>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    onStateChange(asset.id, { dirty: isDirty, pending: busy });
    return () => onStateChange(asset.id, null);
  }, [asset.id, isDirty, busy, onStateChange]);
  useNavigationGuard(busy, () => showToast("Đang xử lý thông tin tệp. Vui lòng chờ trước khi rời trang.", "info"));
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/v1/admin/media/${asset.id}/usage`, { signal: controller.signal }).then(async (response) => {
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không kiểm tra được nơi sử dụng tệp.");
      const parsed = mediaUsageSchema.safeParse(payload);
      if (!parsed.success) throw new Error("Dữ liệu nơi sử dụng tệp không hợp lệ.");
      if (!controller.signal.aborted) setUsage({ items: parsed.data.items });
    }).catch((error) => {
      if (!controller.signal.aborted) setUsage({ items: [], error: error instanceof Error ? error.message : "Không kiểm tra được nơi sử dụng tệp." });
    });
    return () => controller.abort();
  }, [asset.id]);
  const inUse = Boolean(usage?.items.length);
  const websiteUrl = useWebsiteUrl();
  const publicUrl = websiteUrl(asset.url);
  const image = isImage(asset);

  // Khóa thao tác trong lúc gửi; lỗi báo bằng thông báo nổi.
  async function mutate(work: () => Promise<void>) {
    mutating.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutating.current || !isDirty) return;
    await mutate(async () => {
      const response = await fetch(`/api/v1/admin/media/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ altText: metadata.altText.trim() || null, caption: metadata.caption.trim() || null, expectedVersion: asset.version }),
      });
      const result = await readAdminJson(response);
      if (!response.ok || result.asset?.id !== asset.id) throw adminApiError(result, "Không thể lưu thông tin tệp.");
      const parsed = mediaAssetSchema.safeParse(result.asset);
      if (!parsed.success) throw new Error("Phản hồi lưu thông tin tệp không hợp lệ. Hãy kiểm tra lại trước khi thử lưu lần nữa.");
      onSaved(parsed.data);
      savedMetadata.current = metadata;
      markSaved();
      showToast("Đã lưu thông tin tệp.", "success");
    });
  }

  async function remove() {
    if (mutating.current) return;
    if (isDirty) { showToast("Hãy lưu thông tin tệp trước khi xóa để không mất bản nhập.", "warning"); return; }
    if (!await confirm({ title: "Xác nhận xóa tệp", message: `Xóa tệp ${asset.originalName} khỏi thư viện? Thao tác không thể hoàn tác.`, confirmLabel: "Xóa", tone: "danger" })) return;
    await mutate(async () => {
      const response = await fetch(`/api/v1/admin/media/${asset.id}`, { method: "DELETE" });
      const result = await readAdminJson(response);
      if (!response.ok) throw adminApiError(result, "Không thể xóa tệp.");
      if (result.queuedId !== asset.id) throw new Error("Phản hồi xóa tệp không hợp lệ. Hãy tải lại thư viện để kiểm tra.");
      onDeleted(asset.id);
      showToast("Đã đưa tệp vào hàng đợi dọn dẹp.", "success");
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      showToast("Đã sao chép đường dẫn tệp.", "success");
    } catch {
      showToast("Trình duyệt không cho sao chép. Hãy mở tệp và sao chép địa chỉ.", "warning");
    }
  }

  return <form className="admin-media-detail" onSubmit={save}>
    <DetailNav navigation={navigation} />
    <div className="admin-media-detail__preview">
      {image ? <Image alt={asset.altText || asset.originalName} className="object-contain" fill onLoad={(event) => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} sizes="440px" src={asset.url} unoptimized /> : <AdminFileIcon kind={fileKindOf(asset.mimeType)} size="lg" />}
    </div>
    <header className="admin-media-detail__head">
      <h2 title={asset.originalName}>{asset.originalName}</h2>
      <p className="admin-field__hint">{fileFacts(asset, dimensions)}</p>
      {dimensions && dimensions.width < 800 ? <p className="admin-help admin-text-warning">Ảnh nhỏ (rộng dưới 800px) có thể bị mờ khi làm ảnh bìa hoặc ảnh chia sẻ.</p> : null}
      <p className="admin-media-detail__links"><a href={asset.url} rel="noreferrer" target="_blank"><ExternalLink aria-hidden="true" size={14} />Mở tệp</a><button onClick={() => void copyLink()} type="button"><Copy aria-hidden="true" size={14} />Sao chép đường dẫn</button></p>
    </header>
    <section className="admin-media-detail__usage" aria-label="Nơi đang dùng tệp">
      <UsageList usage={usage} />
    </section>
    <fieldset className="grid min-w-0 gap-3" disabled={busy}>
      {image ? <label className="admin-field">Mô tả thay thế ảnh<input value={metadata.altText} onChange={(event) => setMetadata((current) => ({ ...current, altText: event.target.value }))} maxLength={500} name="altText" placeholder="Mô tả nội dung ảnh cho Google và người khiếm thị" /></label> : null}
      <label className="admin-field">Chú thích<textarea value={metadata.caption} onChange={(event) => setMetadata((current) => ({ ...current, caption: event.target.value }))} maxLength={10000} name="caption" rows={3} /></label>
      {isDirty ? <p className="admin-help admin-text-warning" role="status">Có thay đổi chưa lưu.</p> : null}
    </fieldset>
    <div className="admin-media-detail__actions">
      <AdminButton disabled={busy || !isDirty} permission="media.update" size="sm" type="submit">{busy ? "Đang lưu…" : "Lưu thông tin"}</AdminButton>
      {isDirty ? <AdminButton disabled={busy} onClick={() => { if (!mutating.current) setMetadata(savedMetadata.current); }} size="sm" variant="ghost">Bỏ thay đổi</AdminButton> : null}
      <AdminButton className="ml-auto" disabled={busy || isDirty || inUse || !usage} hideWithoutPermission onClick={remove} permission="media.delete" size="sm" title={deleteButtonTitle(inUse, isDirty)} variant="danger">Xóa tệp</AdminButton>
    </div>
    {inUse ? <p className="admin-help">Không xóa được tệp đang dùng. Gỡ tệp khỏi các nơi trên trước.</p> : null}
  </form>;
}

function isImage(asset: MediaAsset) { return asset.mimeType.startsWith("image/"); }
// "Ảnh PNG", "Tệp ZIP" thay cho mã kỹ thuật kiểu "image/png".
function fileTypeLabel(asset: MediaAsset) {
  const extension = /\.([a-z0-9]{1,5})$/i.exec(asset.originalName)?.[1] ?? /\/([a-z0-9]{1,5})/.exec(asset.mimeType)?.[1] ?? "";
  return `${isImage(asset) ? "Ảnh" : "Tệp"} ${extension.toUpperCase()}`.trim();
}
function formatFileSize(bytes: number) { return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`; }
