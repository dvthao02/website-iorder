"use client";

import { ChevronDown, ExternalLink, FileSpreadsheet, Link2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent, type MouseEvent } from "react";

import { backlinkDomain, backlinkInputSchema, backlinkRelLabels, backlinkRels, backlinkStatusLabels, backlinkStatuses, type Backlink, type BacklinkInput, type BacklinkStatus } from "@iorder/shared/server/backlinks/backlinks.contract";

import { adminApiError, readAdminJson, requestAdminJson } from "@/lib/admin-api";
import { saveResponseAsFile } from "@/lib/download-file";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminFileIcon } from "./ui/admin-file-icon";
import { AdminPopover } from "./ui/admin-popover";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminPagination } from "./ui/admin-pagination";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminRowEditIcon } from "./ui/admin-row-title";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSelect } from "./ui/admin-select";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useClientPagination } from "./ui/use-client-pagination";
import { useNavigationGuard } from "./ui/use-navigation-guard";

const statusTone: Record<BacklinkStatus, "success" | "warning" | "error" | "neutral"> = { active: "success", pending: "neutral", lost: "warning", broken: "error" };
const blank: BacklinkInput = { sourceUrl: "", targetUrl: "", anchorText: null, rel: "follow", status: "pending", checkedOn: null, note: null };
const valuesOf = (item: Backlink): BacklinkInput => ({ sourceUrl: item.sourceUrl, targetUrl: item.targetUrl, anchorText: item.anchorText, rel: item.rel, status: item.status, checkedOn: item.checkedOn, note: item.note });
const dateText = (value: string | null) => value ? value.split("-").reverse().join("/") : "—";
const pathOf = (url: string) => { try { const parsed = new URL(url); return `${parsed.pathname}${parsed.search}` || "/"; } catch { return url; } };

type ImportPreview = { total: number; create: number; update: number; unchanged: number; errors: Array<{ row: number; messages: string[] }>; domains: number };
type Importing = { file: File; preview: ImportPreview };
type BacklinkValidation = ReturnType<typeof useAdminFormValidation<keyof BacklinkInput>>;

const backlinkColumns: AdminDataTableColumn<Backlink>[] = [
  { id: "source", label: "Trang nguồn", defaultWidth: 280, minWidth: 200, sortValue: item => item.sourceUrl, cell: item => <span className="admin-backlink-url"><strong>{backlinkDomain(item.sourceUrl)}</strong><small>{pathOf(item.sourceUrl)}</small></span> },
  { id: "target", label: "Trang đích", defaultWidth: 220, minWidth: 160, sortValue: item => item.targetUrl, cell: item => <span>{pathOf(item.targetUrl)}</span> },
  { id: "anchor", label: "Anchor", defaultWidth: 180, minWidth: 120, sortValue: item => item.anchorText ?? "", cell: item => <span>{item.anchorText ?? "—"}</span> },
  { id: "rel", label: "Rel", defaultWidth: 100, minWidth: 90, sortValue: item => item.rel, cell: item => <span>{backlinkRelLabels[item.rel]}</span> },
  { id: "status", label: "Trạng thái", defaultWidth: 150, minWidth: 130, sortValue: item => item.status, cell: item => <AdminStatusBadge tone={statusTone[item.status]}>{backlinkStatusLabels[item.status]}</AdminStatusBadge> },
  { id: "checked", label: "Ngày kiểm tra", defaultWidth: 130, minWidth: 110, sortValue: item => item.checkedOn ?? "", sortFirst: "desc", cell: item => <span>{dateText(item.checkedOn)}</span> },
  { id: "actions", label: "Thao tác", defaultWidth: 100, minWidth: 90, align: "right", cell: () => <AdminRowEditIcon /> },
];

function backlinkChips(keyword: string, query: string, statusFilter: "all" | BacklinkStatus, clearQuery: () => void, clearStatus: () => void): AdminFilterChip[] {
  return [
    ...(keyword ? [{ key: "query", label: `Từ khóa: “${query.trim()}”`, onRemove: clearQuery }] : []),
    ...(statusFilter !== "all" ? [{ key: "status", label: `Trạng thái: ${backlinkStatusLabels[statusFilter]}`, onRemove: clearStatus }] : []),
  ];
}

function BacklinkEditorFooter({ active, busy, canEdit, dirty, onDiscard, onRemove }: { active: Backlink | undefined; busy: boolean; canEdit: boolean; dirty: boolean; onDiscard: () => void; onRemove: () => void }) {
  return <>
    <span className="admin-list-manager__footer-start">{active && canEdit ? <AdminButton disabled={busy} onClick={onRemove} variant="danger"><Trash2 aria-hidden="true" size={16} />Xóa</AdminButton> : null}</span>
    <span className="flex gap-2">{dirty ? <AdminButton disabled={busy} onClick={onDiscard} variant="secondary"><RotateCcw aria-hidden="true" size={16} />Bỏ thay đổi</AdminButton> : null}<AdminButton disabled={busy || !dirty} form="backlink-editor" permission="settings.update" type="submit"><Save aria-hidden="true" size={16} />{busy ? "Đang lưu…" : "Lưu"}</AdminButton></span>
  </>;
}

function BacklinkTransferMenu({ busy, canEdit, total, onExport, onImport }: { busy: boolean; canEdit: boolean; total: number; onExport: (event: MouseEvent<HTMLElement>) => void; onImport: () => void }) {
  return <AdminPopover className="admin-create-menu" label="Nhập hoặc xuất backlink" trigger={<span className="admin-button admin-button--export admin-file-tone--excel"><FileSpreadsheet aria-hidden="true" size={16} /><span className="admin-button__label">Nhập / Xuất</span><ChevronDown aria-hidden="true" size={14} /></span>}>
    <div className="admin-header-popover admin-header-popover--menu admin-transfer-menu">
      <span className="admin-transfer-menu__group">Xuất tất cả ({total})</span>
      <button className="admin-transfer-menu__item" disabled={busy || !total} onClick={onExport} title={total ? "Mở được bằng Excel" : "Chưa có backlink nào"} type="button"><AdminFileIcon action="export" kind="csv" size="sm" /><span><strong>CSV (.csv)</strong></span></button>
      {canEdit ? <><span className="admin-transfer-menu__group">Nhập file</span><button className="admin-transfer-menu__item" disabled={busy} onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); onImport(); }} title="File xuất từ Search Console › Liên kết, Ahrefs, Semrush hoặc tự lập; xem trước rồi mới ghi" type="button"><AdminFileIcon action="import" kind="excel" size="sm" /><span><strong>Từ Excel/CSV…</strong></span></button></> : null}
    </div>
  </AdminPopover>;
}

function BacklinkImportNotice({ busy, importing, onApply, onCancel }: { busy: boolean; importing: Importing | null; onApply: () => void; onCancel: () => void }) {
  if (!importing) return null;
  return <AdminNotice tone={importing.preview.errors.length ? "warning" : "info"}>
    <strong>{importing.file.name}</strong>: {importing.preview.total} dòng từ {importing.preview.domains} website — {importing.preview.create} mới, {importing.preview.update} cập nhật, {importing.preview.unchanged} không đổi{importing.preview.errors.length ? `, ${importing.preview.errors.length} dòng lỗi sẽ bỏ qua (${importing.preview.errors.slice(0, 3).map(error => `dòng ${error.row}: ${error.messages[0]}`).join("; ")}${importing.preview.errors.length > 3 ? "…" : ""})` : ""}.
    <span className="admin-backlink-import-actions"><AdminButton disabled={busy || !(importing.preview.create + importing.preview.update)} onClick={onApply}>{busy ? "Đang nhập…" : "Nhập vào danh sách"}</AdminButton><AdminButton disabled={busy} onClick={onCancel} variant="secondary">Hủy</AdminButton></span>
  </AdminNotice>;
}

function BacklinkPanelHeader({ active, dirty }: { active: Backlink | undefined; dirty: boolean }) {
  return <header className="admin-list-manager__panel-header"><span className="admin-list-manager__panel-icon"><Link2 aria-hidden="true" size={18} /></span><div><p>{active ? "Sửa backlink" : "Thêm backlink"}</p><h2>{active ? backlinkDomain(active.sourceUrl) : "Backlink mới"}</h2><small className={dirty ? "admin-list-manager__dirty" : undefined}>{dirty ? "Có thay đổi chưa lưu." : "Chỉ ghi liên kết bạn đã mở trang nguồn và thấy thật."}</small></div></header>;
}

function BacklinkEditorForm({ busy, canEdit, form, setForm, validation, onSubmit }: { busy: boolean; canEdit: boolean; form: BacklinkInput; setForm: (form: BacklinkInput) => void; validation: BacklinkValidation; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <form className="admin-list-manager__form" id="backlink-editor" noValidate onSubmit={onSubmit}>
    {validation.summary}
    <fieldset disabled={busy || !canEdit}>
      <AdminFormField hint="Trang ở website khác có chứa liên kết." id="backlink-sourceUrl" label="Trang nguồn"><input {...validation.props("sourceUrl")} className="admin-input" onChange={event => setForm({ ...form, sourceUrl: event.target.value })} placeholder="https://bao-vi-du.vn/bai-viet" type="url" value={form.sourceUrl} />{validation.message("sourceUrl")}</AdminFormField>
      {form.sourceUrl && /^https?:\/\//.test(form.sourceUrl) ? <a className="admin-link admin-backlink-open" href={form.sourceUrl} rel="noopener noreferrer nofollow" target="_blank">Mở trang nguồn để kiểm <ExternalLink aria-hidden="true" size={14} /></a> : null}
      <AdminFormField hint="Trang của iorder.vn được trỏ tới." id="backlink-targetUrl" label="Trang đích"><input {...validation.props("targetUrl")} className="admin-input" onChange={event => setForm({ ...form, targetUrl: event.target.value })} placeholder="https://iorder.vn/software/…" type="url" value={form.targetUrl} />{validation.message("targetUrl")}</AdminFormField>
      <AdminFormField id="backlink-anchorText" label="Anchor (chữ gắn liên kết)"><input {...validation.props("anchorText")} className="admin-input" maxLength={500} onChange={event => setForm({ ...form, anchorText: event.target.value || null })} value={form.anchorText ?? ""} />{validation.message("anchorText")}</AdminFormField>
      <div className="admin-list-manager__form-grid">
        <AdminFormField id="backlink-rel" label="Rel"><AdminSelect {...validation.props("rel")} onChange={event => setForm({ ...form, rel: event.target.value as BacklinkInput["rel"] })} value={form.rel}>{backlinkRels.map(rel => <option key={rel} value={rel}>{backlinkRelLabels[rel]}</option>)}</AdminSelect></AdminFormField>
        <AdminFormField id="backlink-status" label="Trạng thái"><AdminSelect {...validation.props("status")} onChange={event => setForm({ ...form, status: event.target.value as BacklinkStatus })} value={form.status}>{backlinkStatuses.map(status => <option key={status} value={status}>{backlinkStatusLabels[status]}</option>)}</AdminSelect></AdminFormField>
      </div>
      <AdminFormField id="backlink-checkedOn" label="Ngày kiểm tra"><input {...validation.props("checkedOn")} className="admin-input" onChange={event => setForm({ ...form, checkedOn: event.target.value || null })} type="date" value={form.checkedOn ?? ""} />{validation.message("checkedOn")}</AdminFormField>
      <AdminFormField hint="Ví dụ: bài PR tháng 12, đối tác, danh bạ doanh nghiệp." id="backlink-note" label="Ghi chú"><textarea {...validation.props("note")} className="admin-input" maxLength={2000} onChange={event => setForm({ ...form, note: event.target.value || null })} rows={3} value={form.note ?? ""} />{validation.message("note")}</AdminFormField>
    </fieldset>
  </form>;
}

/** Sổ theo dõi backlink: ghi tay liên kết đã kiểm hoặc nhập file xuất từ công cụ thật. Không tạo hay mua liên kết. */
export function BacklinksManager({ initialItems }: { initialItems: Backlink[] }) {
  const { can } = useAdminPermissions();
  const canEdit = can("settings.update");
  const { confirm } = useAdminConfirm();
  const { show: showToast } = useAdminToast();
  const [rows, setRows] = useState(initialItems);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [form, setForm] = useState<BacklinkInput | null>(null);
  const [initialValues, setInitialValues] = useState<BacklinkInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BacklinkStatus>("all");
  const [importing, setImporting] = useState<Importing | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const active = rows.find(item => item.id === activeId);
  const dirty = JSON.stringify(form) !== JSON.stringify(initialValues);
  useNavigationGuard(dirty || busy);
  const validation = useAdminFormValidation<keyof BacklinkInput>("backlink", {
    sourceUrl: { label: "Trang nguồn", message: "Nhập địa chỉ đầy đủ của trang chứa liên kết, bắt đầu bằng https://." },
    targetUrl: { label: "Trang đích", message: "Nhập địa chỉ trang iorder.vn được trỏ tới, khác trang nguồn." },
    anchorText: { label: "Anchor", message: "Tối đa 500 ký tự." },
    rel: { label: "Rel", message: "Chọn loại liên kết." },
    status: { label: "Trạng thái", message: "Chọn trạng thái." },
    checkedOn: { label: "Ngày kiểm tra", message: "Chọn ngày kiểm tra." },
    note: { label: "Ghi chú", message: "Tối đa 2.000 ký tự." },
  });

  const keyword = query.trim().toLocaleLowerCase("vi");
  const visible = useMemo(() => rows.filter(item => (statusFilter === "all" || item.status === statusFilter) && (!keyword || `${item.sourceUrl} ${item.targetUrl} ${item.anchorText ?? ""} ${item.note ?? ""}`.toLocaleLowerCase("vi").includes(keyword))), [keyword, rows, statusFilter]);
  const paged = useClientPagination(visible, `${keyword}|${statusFilter}`);
  const chips = backlinkChips(keyword, query, statusFilter, () => setQuery(""), () => setStatusFilter("all"));
  const domains = new Set(rows.filter(item => item.status === "active").map(item => backlinkDomain(item.sourceUrl))).size;
  const counts = Object.fromEntries(backlinkStatuses.map(status => [status, rows.filter(item => item.status === status).length])) as Record<BacklinkStatus, number>;

  function open(item?: Backlink) {
    if (busy) return;
    if (dirty && form) { showToast("Bạn có thay đổi chưa lưu. Hãy lưu hoặc bỏ thay đổi trước.", "warning"); return; }
    const values = item ? valuesOf(item) : { ...blank, checkedOn: new Date().toLocaleDateString("sv-SE") };
    setActiveId(item?.id ?? null); setForm(values); setInitialValues(values); validation.reset();
  }
  function close() {
    if (busy) return;
    if (dirty) { showToast("Bạn có thay đổi chưa lưu. Hãy lưu hoặc bỏ thay đổi trước khi đóng.", "warning"); return; }
    setActiveId(null); setForm(null); setInitialValues(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || !dirty || busy) return;
    const parsed = backlinkInputSchema.safeParse(form);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset(); setBusy(true);
    try {
      const body = await requestAdminJson("/api/v1/admin/backlinks", "POST", { id: activeId, values: parsed.data, ...(active ? { expectedVersion: active.version } : {}) }, "Không lưu được backlink.") as { item?: Backlink };
      const saved = body.item;
      if (!saved?.id) throw new Error("Phản hồi lưu backlink không hợp lệ. Hãy tải lại trang.");
      setRows(current => current.some(item => item.id === saved.id) ? current.map(item => item.id === saved.id ? saved : item) : [...current, saved]);
      setActiveId(saved.id); setForm(valuesOf(saved)); setInitialValues(valuesOf(saved));
      showToast(active ? "Đã lưu backlink." : "Đã thêm backlink.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!active || busy) return;
    if (!await confirm({ title: "Xóa backlink", message: `Xóa liên kết từ ${backlinkDomain(active.sourceUrl)} khỏi danh sách theo dõi? Thao tác không thể hoàn tác.`, confirmLabel: "Xóa", tone: "danger" })) return;
    setBusy(true);
    try {
      await requestAdminJson(`/api/v1/admin/backlinks?id=${active.id}&expectedVersion=${active.version}`, "DELETE", undefined, "Không xóa được backlink.");
      setRows(current => current.filter(item => item.id !== active.id));
      setActiveId(null); setForm(null); setInitialValues(null);
      showToast("Đã xóa backlink.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(false); }
  }

  async function sendImport(file: File, mode: "preview" | "apply") {
    const data = new FormData();
    data.set("file", file); data.set("mode", mode);
    const response = await fetch("/api/v1/admin/backlinks/import", { method: "POST", body: data });
    const body = await readAdminJson(response);
    if (!response.ok) throw adminApiError(body, "Không đọc được file.");
    return (body as { preview: ImportPreview }).preview;
  }

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    setBusy(true);
    try { setImporting({ file, preview: await sendImport(file, "preview") }); }
    catch (error) { showToast(error instanceof Error ? error.message : "Không đọc được file.", "error"); }
    finally { setBusy(false); }
  }

  async function applyImport() {
    if (!importing || busy) return;
    setBusy(true);
    try {
      const result = await sendImport(importing.file, "apply");
      const refreshed = await requestAdminJson("/api/v1/admin/backlinks", "GET", undefined, "Không tải lại được danh sách.") as { items?: Backlink[] };
      setRows(refreshed.items ?? rows);
      setImporting(null);
      showToast(`Đã nhập: ${result.create} mới, ${result.update} cập nhật${result.errors.length ? `, bỏ qua ${result.errors.length} dòng lỗi` : ""}.`, result.errors.length ? "warning" : "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không nhập được file.", "error");
    } finally { setBusy(false); }
  }

  async function exportCsv(event: MouseEvent<HTMLElement>) {
    event.currentTarget.closest("details")?.removeAttribute("open");
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/backlinks/export");
      if (!response.ok) throw adminApiError(await readAdminJson(response), "Không xuất được file.");
      await saveResponseAsFile(response, "backlink.csv");
      showToast(`Đã tải danh sách ${rows.length} backlink.`, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không xuất được file.", "error");
    } finally { setBusy(false); }
  }

  const footer = form ? <BacklinkEditorFooter active={active} busy={busy} canEdit={canEdit} dirty={dirty} onDiscard={() => { setForm(initialValues); validation.reset(); }} onRemove={() => void remove()} /> : null;

  return <AdminListPage className="admin-list-manager" variant="dense">
    <AdminCard className="admin-list-manager__card">
      <AdminListHeader actions={<>
        <BacklinkTransferMenu busy={busy} canEdit={canEdit} onExport={event => void exportCsv(event)} onImport={() => fileInput.current?.click()} total={rows.length} />
        {canEdit ? <input accept=".csv,.xlsx" className="sr-only" onChange={event => void pickFile(event)} ref={fileInput} tabIndex={-1} type="file" /> : null}
        <AdminButton hideWithoutPermission leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={() => open()} permission="settings.update">Thêm backlink</AdminButton>
      </>} description={`${rows.length} liên kết · ${counts.active} đang hoạt động từ ${domains} website · ${counts.lost + counts.broken} cần xem lại`} headingLevel={1} title="Backlink" />
      <BacklinkImportNotice busy={busy} importing={importing} onApply={() => void applyImport()} onCancel={() => setImporting(null)} />
      <AdminFilterBar chips={chips} onClearAll={() => { setQuery(""); setStatusFilter("all"); }} onSubmit={event => event.preventDefault()} search={<AdminSearchField id="backlink-search" label="Tìm backlink" onChange={event => setQuery(event.target.value)} placeholder="Tìm trang nguồn, trang đích, anchor" value={query} />}>
        <select aria-label="Lọc trạng thái" onChange={event => setStatusFilter(event.target.value as "all" | BacklinkStatus)} value={statusFilter}><option value="all">Tất cả trạng thái</option>{backlinkStatuses.map(status => <option key={status} value={status}>{backlinkStatusLabels[status]} ({counts[status]})</option>)}</select>
      </AdminFilterBar>
      <AdminDataTable columns={backlinkColumns} emptyMessage={rows.length ? "Không có backlink phù hợp với bộ lọc." : "Chưa có backlink. Thêm tay sau khi kiểm, hoặc nhập file xuất từ Search Console › Liên kết, Ahrefs, Semrush."} getRowId={item => item.id} getRowLabel={item => item.sourceUrl} onRowClick={item => open(item)} rows={paged.rows} tableId="cms-backlinks" />
      <AdminPagination label="Phân trang backlink" unit="backlink" {...paged.pagination} />
    </AdminCard>
    <AdminSidePanel footer={footer} isOpen={form !== null} label={active ? "Sửa backlink" : "Thêm backlink"} onClose={close}>
      <BacklinkPanelHeader active={active} dirty={dirty} />
      {form ? <BacklinkEditorForm busy={busy} canEdit={canEdit} form={form} onSubmit={event => void save(event)} setForm={setForm} validation={validation} /> : null}
    </AdminSidePanel>
  </AdminListPage>;
}
