"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { ChevronDown, FileSpreadsheet, GitMerge, Repeat, StickyNote, Trash2, UserCheck, UserMinus, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import type { LeadAssignee, LeadListQuery } from "@iorder/shared/server/leads/leads.contract";
import { equipmentAvailabilityLabels } from "@iorder/shared/server/equipment/equipment-availability";
import type { AdminListPage as ListResult } from "@iorder/shared/server/shared/admin-list.contract";
import { leadMergeResponseSchema, leadUpdateResponseSchema } from "@iorder/shared/server/leads/leads.contract";
import { formatPhoneDisplay } from "@iorder/shared/server/leads/leads.phone";

import { LeadDetailFooter, LeadDetailPanel } from "./lead-detail-panel";
import { focusLabels, LeadAge, LeadAssigneeSelect, LeadPhoneActions, LeadStatusSelect, phoneLinks, priceFormatter, sourceLabels, statusIcons, statusLabel, statuses, type Lead, type LeadFocus, type LeadPatch, type LeadSource, type LeadStatus } from "./leads-parts";
import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { AdminBulkMenu, type AdminBulkMenuAction } from "./ui/admin-bulk-menu";
import { AdminCard } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminFileIcon } from "./ui/admin-file-icon";
import { AdminPopover } from "./ui/admin-popover";
import { AdminDataTable, type AdminDataTableColumn, type AdminTableSort } from "./ui/admin-data-table";
import { AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminPeriodFilter, periodChipLabel } from "./ui/admin-period-filter";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { AdminPagination } from "./ui/admin-pagination";
import { useRowSelection } from "./ui/content-bulk-bar";
import { useBulkAction } from "./ui/use-bulk-action";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useAdminPermissions } from "./ui/admin-permissions";

// Đóng menu <details> sau khi chọn một mục.
const closeMenu = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest("details")?.removeAttribute("open");

type LeadsPageData = ListResult<Lead> & { counts: Record<"all" | LeadStatus, number>; assignees: LeadAssignee[] };

// Xóa và gộp xóa cả thông tin cá nhân của khách (Backend: scrubbedLead): nói rõ trước khi xác nhận.
const deleteMessage = "Liên hệ biến khỏi danh sách, thông báo và thống kê, và thông tin cá nhân của khách (tên, số điện thoại, email, lời nhắn, ghi chú) bị xóa vĩnh viễn. Hệ thống chỉ giữ lại số điện thoại, loại thiết bị và địa chỉ mạng (đã mã hóa) để chặn gửi rác lặp lại. Không hoàn tác được.";

type NavigatePatch = Partial<Pick<LeadListQuery, "from" | "to" | "sort" | "dir" | "pageSize" | "source" | "assignee" | "focus">>;
type Navigate = (status: LeadListQuery["status"], page?: number, query?: string, patch?: NavigatePatch) => void;
type UpdateLead = (id: string, patch: LeadPatch) => Promise<boolean>;

/** Liên hệ theo id: trong trang đang xem, hoặc liên hệ mở sẵn từ thông báo. */
function findLead(leads: Lead[], initialOpen: Lead | null, id: string | null) {
  return leads.find((lead) => lead.id === id) ?? (initialOpen?.id === id ? initialOpen : undefined);
}

/** Đổi riêng trạng thái hay người phụ trách sang đúng giá trị đang có thì không cần gửi. */
function isNoopPatch(patch: LeadPatch, current: Lead | undefined) {
  const only = (key: keyof LeadPatch) => Object.keys(patch).every((field) => field === key);
  if (only("status") && current?.status === patch.status) return true;
  return only("assignedTo") && current?.assignedToId === patch.assignedTo;
}

/** Máy chủ trả về đúng liên hệ và đúng các giá trị vừa gửi. */
type LeadUpdateResult = NonNullable<ReturnType<typeof leadUpdateResponseSchema.safeParse>["data"]>;

function leadResponseMatches(result: LeadUpdateResult, id: string, patch: LeadPatch) {
  return [
    result.id === id,
    patch.status === undefined || result.status === patch.status,
    patch.assignedTo === undefined || result.assignedToId === patch.assignedTo,
    patch.internalNote === undefined || (result.internalNote ?? "") === patch.internalNote.trim(),
    patch.name === undefined || result.name === patch.name,
    patch.phone === undefined || result.phone === patch.phone,
    patch.email === undefined || result.email === (patch.email?.trim() || null),
  ].every(Boolean);
}

function updateToastText(patch: LeadPatch, assignees: LeadAssignee[]) {
  if (patch.status !== undefined) return `Đã chuyển liên hệ sang “${statusLabel[patch.status]}”.`;
  if (patch.assignedTo !== undefined) {
    const assigneeName = patch.assignedTo ? assignees.find((person) => person.id === patch.assignedTo)?.name ?? "người phụ trách" : null;
    return assigneeName ? `Đã giao liên hệ cho ${assigneeName}.` : "Đã bỏ giao liên hệ.";
  }
  return patch.internalNote !== undefined ? "Đã lưu ghi chú." : "Đã cập nhật thông tin liên hệ.";
}

const defaultFilterKeys = new Set(["status", "source", "assignee", "focus"]);

/** Tham số địa chỉ danh sách: bỏ bộ lọc ở giá trị mặc định ("all", trang 1) cho gọn. */
function leadListParams(next: Record<string, string | number | undefined>) {
  return new URLSearchParams(Object.entries(next).filter(([key, value]) => value && !(defaultFilterKeys.has(key) && value === "all") && !(key === "page" && value === "1")).map(([key, value]) => [key, String(value)]));
}

function allToEmpty(value: string) {
  return value === "all" ? "" : value;
}

function leadExportParams(format: "xlsx" | "csv", query: LeadListQuery) {
  return new URLSearchParams(Object.entries({ format, status: query.status, source: allToEmpty(query.source), assignee: allToEmpty(query.assignee), focus: allToEmpty(query.focus), query: query.query, from: query.from, to: query.to, sort: query.sort, dir: query.dir }).filter(([, value]) => value) as [string, string][]);
}

function isFilteredQuery(query: LeadListQuery) {
  return Boolean(query.query || query.from || query.to || query.source !== "all" || query.assignee !== "all" || query.focus !== "all");
}

function assigneeFilterText(assigneeFilter: string, assignees: LeadAssignee[]) {
  if (assigneeFilter === "me") return "Của tôi";
  if (assigneeFilter === "unassigned") return "Chưa giao";
  return assignees.find((person) => person.id === assigneeFilter)?.name ?? "Người khác";
}

/** Người phụ trách trong bộ lọc không còn trong danh sách (đã nghỉ): vẫn hiện một lựa chọn để ô chọn không trống. */
function isFormerAssignee(assigneeFilter: string, assignees: LeadAssignee[]) {
  return !["all", "me", "unassigned"].includes(assigneeFilter) && !assignees.some((person) => person.id === assigneeFilter);
}

function tableSort(query: LeadListQuery): AdminTableSort {
  return query.sort ? { key: query.sort, dir: query.dir ?? "desc" } : null;
}

function leadsDescription(loading: boolean, page: LeadsPageData, filtered: boolean) {
  if (loading) return "Đang tải danh sách liên hệ…";
  return `${page.total} liên hệ${filtered ? " khớp bộ lọc" : ""} · ${page.counts.new} mới cần xử lý`;
}

function emptyLeadsMessage(filter: LeadListQuery["status"], filtered: boolean) {
  return filter === "all" && !filtered ? "Chưa có liên hệ nào. Liên hệ gửi từ biểu mẫu website sẽ xuất hiện tại đây." : "Không có liên hệ khớp bộ lọc. Thử đổi trạng thái, nguồn, người phụ trách, từ khóa hoặc khoảng thời gian.";
}

function statusFilterItems(counts: LeadsPageData["counts"]): Array<{ label: string; value: "all" | LeadStatus }> {
  return [
    { label: `Tất cả (${counts.all})`, value: "all" },
    ...statuses.map((status) => ({ label: `${statusLabel[status]} (${counts[status]})`, value: status })),
  ];
}

function mergeDisabledReason(deleteDenied: string | undefined, selectedCount: number) {
  return deleteDenied ?? (selectedCount < 2 ? "Chọn từ 2 liên hệ cùng số điện thoại trở lên." : undefined);
}

function leadBulkActions({ selectedLeads, assignees, userId, myName, canUpdate, canDelete, onStatus, onAssign, onMerge, onDelete }: {
  selectedLeads: Lead[];
  assignees: LeadAssignee[];
  userId: string | null;
  myName: string | null;
  canUpdate: boolean;
  canDelete: boolean;
  onStatus: (status: LeadStatus) => void;
  onAssign: (assignedTo: string | null) => void;
  onMerge: () => void;
  onDelete: () => void;
}): AdminBulkMenuAction[] {
  const updateDenied = canUpdate ? undefined : "Cần quyền cập nhật liên hệ.";
  const deleteDenied = canDelete ? undefined : "Cần quyền xóa liên hệ.";
  return [
    ...statuses.map((status) => ({ key: status, group: "Trạng thái", label: `Chuyển sang “${statusLabel[status]}”`, icon: statusIcons[status], count: selectedLeads.filter((lead) => lead.status !== status).length, disabledReason: updateDenied, onSelect: () => onStatus(status) })),
    ...(userId && myName ? [{ key: "assign-me", group: "Giao việc", label: "Giao cho tôi", icon: <UserCheck aria-hidden="true" />, count: selectedLeads.filter((lead) => lead.assignedToId !== userId).length, disabledReason: updateDenied, onSelect: () => onAssign(userId) }] : []),
    ...assignees.filter((person) => person.id !== userId).map((person) => ({ key: `assign-${person.id}`, group: "Giao việc", label: `Giao cho ${person.name}`, icon: <UserPlus aria-hidden="true" />, count: selectedLeads.filter((lead) => lead.assignedToId !== person.id).length, disabledReason: updateDenied, onSelect: () => onAssign(person.id) })),
    { key: "unassign", group: "Giao việc", label: "Bỏ giao", icon: <UserMinus aria-hidden="true" />, count: selectedLeads.filter((lead) => lead.assignedToId).length, disabledReason: updateDenied, onSelect: () => onAssign(null) },
    { key: "merge", group: "Dọn dẹp", label: "Gộp các liên hệ cùng số", icon: <GitMerge aria-hidden="true" />, count: selectedLeads.length, disabledReason: mergeDisabledReason(deleteDenied, selectedLeads.length), onSelect: onMerge },
    { key: "delete", group: "Dọn dẹp", label: "Xóa liên hệ rác", icon: <Trash2 aria-hidden="true" />, count: selectedLeads.length, tone: "danger", disabledReason: deleteDenied, onSelect: onDelete },
  ];
}

function LeadExportMenu({ query }: { query: LeadListQuery }) {
  return <AdminPopover className="admin-create-menu" label="Xuất danh sách liên hệ" trigger={<span className="admin-button admin-button--export admin-file-tone--excel"><FileSpreadsheet aria-hidden="true" size={16} /><span className="admin-button__label">Xuất file</span><ChevronDown aria-hidden="true" size={14} /></span>}>
    <div className="admin-header-popover admin-header-popover--menu admin-transfer-menu">
      <span className="admin-transfer-menu__group">Theo bộ lọc đang xem</span>
      <a className="admin-transfer-menu__item" download href={`/api/v1/admin/leads/export?${leadExportParams("xlsx", query)}`} onClick={closeMenu}><AdminFileIcon action="export" kind="excel" size="sm" /><span><strong>Excel (.xlsx)</strong></span></a>
      <a className="admin-transfer-menu__item" download href={`/api/v1/admin/leads/export?${leadExportParams("csv", query)}`} onClick={closeMenu}><AdminFileIcon action="export" kind="csv" size="sm" /><span><strong>CSV</strong></span></a>
    </div>
  </AdminPopover>;
}

function LeadsFilterBar({ query, assignees, userId, locked, loading, search, setSearch, navigate }: {
  query: LeadListQuery;
  assignees: LeadAssignee[];
  userId: string | null;
  locked: boolean;
  loading: boolean;
  search: string;
  setSearch: (value: string) => void;
  navigate: Navigate;
}) {
  const filter = query.status;
  const hasPeriod = Boolean(query.from || query.to);
  const keep = (patch: NavigatePatch) => navigate(filter, 1, query.query, patch);
  const chips: AdminFilterChip[] = [
    ...(query.query ? [{ key: "query", label: `Từ khóa: “${query.query}”`, onRemove: () => { setSearch(""); navigate(filter, 1, ""); } }] : []),
    ...(query.source !== "all" ? [{ key: "source", label: `Nguồn: ${sourceLabels[query.source]}`, onRemove: () => keep({ source: "all" }) }] : []),
    ...(query.assignee !== "all" ? [{ key: "assignee", label: `Phụ trách: ${assigneeFilterText(query.assignee, assignees)}`, onRemove: () => keep({ assignee: "all" }) }] : []),
    ...(query.focus !== "all" ? [{ key: "focus", label: `Chỉ hiện: ${focusLabels[query.focus]}`, onRemove: () => keep({ focus: "all" }) }] : []),
    ...(hasPeriod ? [{ key: "period", label: `Thời gian: ${periodChipLabel(query.from, query.to)}`, onRemove: () => keep({ from: undefined, to: undefined }) }] : []),
  ];
  return <AdminFilterBar chips={chips} more={<>
    <select aria-label="Nguồn liên hệ" disabled={locked} onChange={(event) => keep({ source: event.target.value as LeadSource })} value={query.source}>
      {(Object.keys(sourceLabels) as LeadSource[]).map((value) => <option key={value} value={value}>{sourceLabels[value]}</option>)}
    </select>
    <AdminPeriodFilter disabled={loading} from={query.from} label="Khoảng thời gian gửi" onChange={({ from, to }) => keep({ from, to })} to={query.to} />
  </>} moreActiveCount={[query.source !== "all", hasPeriod].filter(Boolean).length} onClearAll={() => { setSearch(""); navigate(filter, 1, "", { from: undefined, to: undefined, source: "all", assignee: "all", focus: "all" }); }} onSubmit={(event) => { event.preventDefault(); navigate(filter, 1, search.trim()); }} search={<AdminSearchField disabled={locked} label="Tìm liên hệ" onChange={event => setSearch(event.target.value)} placeholder="Tên, điện thoại, email hoặc nhu cầu" value={search} />}>
    <select aria-label="Người phụ trách" disabled={locked} onChange={(event) => keep({ assignee: event.target.value })} value={query.assignee}>
      <option value="all">Mọi người phụ trách</option>
      {userId ? <option value="me">Của tôi</option> : null}
      <option value="unassigned">Chưa giao</option>
      {assignees.filter((person) => person.id !== userId).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      {isFormerAssignee(query.assignee, assignees) ? <option value={query.assignee}>Người đã nghỉ</option> : null}
    </select>
    <select aria-label="Chỉ hiện" disabled={locked} onChange={(event) => keep({ focus: event.target.value as LeadFocus })} value={query.focus}>
      {(Object.keys(focusLabels) as LeadFocus[]).map((value) => <option key={value} value={value}>{value === "all" ? "Chỉ hiện: tất cả" : focusLabels[value]}</option>)}
    </select>
  </AdminFilterBar>;
}

function LeadIdentityCell({ lead, onOpen }: { lead: Lead; onOpen: (id: string) => void }) {
  const phone = phoneLinks(lead.phone);
  return <span className="grid justify-items-start gap-0.5">
    <button className="admin-list-manager__identity" onClick={(event) => { event.stopPropagation(); onOpen(lead.id); }} type="button"><strong>{lead.name}</strong></button>
    <span className="inline-flex flex-wrap items-center gap-1 font-normal"><a href={phone.tel} onClick={(event) => event.stopPropagation()}>{phone.text}</a><LeadPhoneActions raw={lead.phone} />{phone.valid ? null : <AdminStatusBadge tone="warning">Số chưa chuẩn</AdminStatusBadge>}</span>
    {lead.sameCustomerCount > 1 ? <span className="admin-text-muted inline-flex items-center gap-1 text-xs font-normal" title={`Số điện thoại này đã gửi ${lead.sameCustomerCount} liên hệ`}><Repeat aria-hidden="true" size={12} />Gửi {lead.sameCustomerCount} lần</span> : null}
  </span>;
}

// Dòng đầu: thiết bị hỏi mua (kèm tình trạng, giá lúc hỏi) hoặc nhu cầu. Dòng sau: ghi chú mới nhất của nhân viên, chưa có thì lời khách nhắn.
function LeadNeedCell({ lead }: { lead: Lead }) {
  const noteLine = lead.internalNote?.trim().split("\n").at(-1);
  return <span className="grid min-w-0 gap-0.5">
    {lead.context ? <span className="flex min-w-0 flex-wrap items-center gap-x-2">
      <a className="admin-link" href={`/admin/equipment/${lead.context.equipmentId}`} onClick={(event) => event.stopPropagation()}>{lead.context.name}</a>
      <span className="admin-text-muted text-xs">{equipmentAvailabilityLabels[lead.context.availability]} · {priceFormatter.format(lead.context.priceVnd)}</span>
    </span> : <span className="truncate" title={[lead.need, lead.businessModel].filter(Boolean).join(" · ")}>{lead.need ?? "—"}{lead.businessModel ? <span className="admin-text-muted"> · {lead.businessModel}</span> : null}</span>}
    {noteLine ? <span className="admin-text-muted flex min-w-0 items-center gap-1 text-xs" title={lead.internalNote ?? undefined}><StickyNote aria-hidden="true" className="shrink-0" size={12} /><span className="truncate">{noteLine}</span></span>
      : lead.message ? <span className="admin-text-muted truncate text-xs" title={lead.message}>“{lead.message}”</span> : null}
  </span>;
}

function LeadsTable({ leads, assignees, userId, isLocked, onOpen, onUpdate, emptyMessage, query, navigate, selectedIds, setSelectedIds }: {
  leads: Lead[];
  assignees: LeadAssignee[];
  userId: string | null;
  isLocked: (lead: Lead) => boolean;
  onOpen: (id: string) => void;
  onUpdate: UpdateLead;
  emptyMessage: string;
  query: LeadListQuery;
  navigate: Navigate;
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
}) {
  const columns: AdminDataTableColumn<Lead>[] = [
    { id: "name", label: "Khách hàng", defaultWidth: 220, minWidth: 200, sortKey: "name", cell: (lead) => <LeadIdentityCell lead={lead} onOpen={onOpen} /> },
    { id: "email", label: "Email", defaultWidth: 180, minWidth: 130, defaultHidden: true, cell: (lead) => lead.email ? <a className="admin-text-muted" href={`mailto:${lead.email}`}>{lead.email}</a> : <span className="admin-text-muted">—</span> },
    { id: "need", label: "Nhu cầu", defaultWidth: 300, minWidth: 200, cell: (lead) => <LeadNeedCell lead={lead} /> },
    { id: "assignee", label: "Phụ trách", defaultWidth: 185, minWidth: 150, cell: (lead) => <span onClick={(event) => event.stopPropagation()}><LeadAssigneeSelect assignees={assignees} disabled={isLocked(lead)} label={`Người phụ trách của ${lead.name}`} lead={lead} onChange={(assignedTo) => onUpdate(lead.id, { assignedTo })} userId={userId} /></span> },
    { id: "createdAt", label: "Gửi lúc", defaultWidth: 135, minWidth: 120, sortKey: "createdAt", sortFirst: "desc", cell: (lead) => <LeadAge lead={lead} /> },
    { id: "status", label: "Trạng thái", defaultWidth: 140, minWidth: 130, cell: (lead) => <LeadStatusSelect disabled={isLocked(lead)} label={`Trạng thái của ${lead.name}`} lead={lead} onChange={(status) => onUpdate(lead.id, { status })} /> },
  ];
  return <AdminDataTable columns={columns} emptyMessage={emptyMessage} getRowId={(lead) => lead.id} getRowLabel={(lead) => lead.name} onRowClick={(lead) => onOpen(lead.id)} onSelectionChange={setSelectedIds} onSortChange={(next) => navigate(query.status, 1, query.query, { sort: next?.key, dir: next?.dir })} rows={leads} selectedIds={selectedIds} sort={tableSort(query)} tableId="leads-list" />;
}

function LeadSidePanel({ lead, openIndex, total, busy, canDelete, canUpdate, assignees, myName, userId, noteDraft, onClose, onDelete, onGoTo, onUpdate, onNoteDraft, onShowSamePhone }: {
  lead: Lead | null;
  openIndex: number;
  total: number;
  busy: boolean;
  canDelete: boolean;
  canUpdate: boolean;
  assignees: LeadAssignee[];
  myName: string | null;
  userId: string | null;
  noteDraft: string | undefined;
  onClose: () => void;
  onDelete: (lead: Lead) => void;
  onGoTo: (offset: number) => void;
  onUpdate: (lead: Lead, patch: LeadPatch) => Promise<boolean>;
  onNoteDraft: (lead: Lead, value: string) => void;
  onShowSamePhone: (lead: Lead) => void;
}) {
  return <AdminSidePanel
    footer={lead ? <LeadDetailFooter
      busy={busy} canDelete={canDelete} canUpdate={canUpdate} lead={lead} onDelete={() => onDelete(lead)} onNext={() => onGoTo(1)} onPrevious={() => onGoTo(-1)}
      onStatus={(status) => void onUpdate(lead, { status })} position={openIndex >= 0 ? { index: openIndex, total } : null}
    /> : undefined}
    isOpen={lead !== null} label="Chi tiết liên hệ" onClose={onClose}
  >
    {lead ? <LeadDetailPanel
      assignees={assignees} busy={busy} canUpdate={canUpdate} key={lead.id} lead={lead} myName={myName}
      noteDraft={noteDraft} onNoteDraft={(value) => onNoteDraft(lead, value)}
      onShowSamePhone={() => onShowSamePhone(lead)} onUpdate={(patch) => onUpdate(lead, patch)} userId={userId}
    /> : null}
  </AdminSidePanel>;
}

export function LeadsManager({ initialPage, initialQuery, initialOpen = null }: { initialPage: LeadsPageData; initialQuery: LeadListQuery; /** Liên hệ mở sẵn khung chi tiết (từ thông báo), kể cả khi không nằm ở trang danh sách đang xem. */ initialOpen?: Lead | null }) {
  const { can, userId } = useAdminPermissions();
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const leads = initialPage.items;
  const assignees = initialPage.assignees;
  const filter = initialQuery.status;
  const [search, setSearch] = useState(initialQuery.query);
  const pending = useRef(new Set<string>());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialOpen?.id ?? null);
  // Ghi chú đang gõ theo từng liên hệ. `base` là ghi chú đã lưu lúc gõ: dữ liệu mới về (đã lưu xong) thì bản nháp tự hết hiệu lực.
  const [noteDrafts, setNoteDrafts] = useState<Record<string, { base: string; value: string; sent?: boolean }>>({});
  const { selectedIds, setSelectedIds, clear } = useRowSelection(JSON.stringify(initialQuery));
  const { busy: bulkBusy, run } = useBulkAction();
  const canUpdate = can("leads.update");
  const canDelete = can("leads.delete");
  useNavigationGuard(busy.size > 0 || bulkBusy || merging, () => showToast("Đang cập nhật liên hệ. Vui lòng chờ trước khi rời trang.", "info"));
  const openLead = findLead(leads, initialOpen, openId) ?? null;
  const myName = assignees.find((person) => person.id === userId)?.name ?? null;
  const openIndex = leads.findIndex((lead) => lead.id === openId);
  const draftOf = (lead: Lead) => {
    const draft = noteDrafts[lead.id];
    return draft && draft.base === (lead.internalNote ?? "") ? draft.value : undefined;
  };
  const unsavedNote = (lead: Lead) => {
    if (noteDrafts[lead.id]?.sent) return undefined;
    const note = draftOf(lead)?.trim();
    return note !== undefined && note !== (lead.internalNote ?? "") ? note : undefined;
  };
  // Đã gửi lên máy chủ thì không gửi lại, nhưng vẫn giữ chữ trong ô tới khi dữ liệu mới về.
  const markNoteSent = (id: string) => setNoteDrafts((drafts) => drafts[id] ? { ...drafts, [id]: { ...drafts[id], sent: true } } : drafts);
  const openNoteUnsaved = openLead !== null && unsavedNote(openLead) !== undefined;
  useNavigationGuard(openNoteUnsaved && !loading && busy.size === 0);

  // Phím tắt khi khung chi tiết đang mở: ↓ hoặc J sang liên hệ sau, ↑ hoặc K về liên hệ trước. Không áp dụng khi đang gõ vào ô nhập,
  // giữ phím bổ trợ hoặc focus nằm ngoài khung (ví dụ hộp xác nhận đang mở).
  useEffect(() => {
    if (openIndex < 0) return;
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && target !== document.body && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || !target.closest(".admin-side-panel"))) return;
      const step = event.key === "ArrowDown" || event.key === "j" ? 1 : event.key === "ArrowUp" || event.key === "k" ? -1 : 0;
      const neighbour = step ? leads[openIndex + step] : undefined;
      if (!neighbour) return;
      event.preventDefault();
      setOpenId(neighbour.id);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [leads, openIndex]);

  // Giữ bộ lọc khác khi đổi trạng thái/trang; patch ghi đè từng phần.
  function navigate(status: LeadListQuery["status"], page = 1, query = initialQuery.query, patch: NavigatePatch = {}) {
    if (pending.current.size || loading) return;
    const params = leadListParams({ status, page: String(page), pageSize: String(initialQuery.pageSize), query, source: initialQuery.source, assignee: initialQuery.assignee, focus: initialQuery.focus, from: initialQuery.from, to: initialQuery.to, sort: initialQuery.sort, dir: initialQuery.dir, ...patch });
    startTransition(() => router.push(`/admin/leads${params.size ? `?${params}` : ""}`, { scroll: false }));
  }

  // Đóng khung chi tiết; nếu mở từ thông báo (?open=…) thì gỡ tham số đó khỏi địa chỉ để làm mới trang không mở lại.
  function closePanel() {
    setOpenId(null);
    if (initialOpen && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("open")) {
        url.searchParams.delete("open");
        window.history.replaceState(null, "", `${url.pathname}${url.search}`);
      }
    }
  }

  function markBusy(id: string, on: boolean) {
    if (on) pending.current.add(id);
    else pending.current.delete(id);
    setBusy(new Set(pending.current));
  }

  // Kể cả response lỗi, DB có thể đã ghi; chỉ đọc lại khi cả nhóm request đã kết thúc.
  function finishRequest(id: string) {
    markBusy(id, false);
    if (pending.current.size === 0) startTransition(() => router.refresh());
  }

  function showError(error: unknown) {
    showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
  }

  /** Cập nhật một liên hệ (trạng thái, ghi chú, người phụ trách, thông tin khách); trả về true khi lưu được. */
  async function update(id: string, patch: LeadPatch): Promise<boolean> {
    // Lưu riêng ghi chú vẫn được khi danh sách đang tải lại: nếu chặn, ghi chú tự lưu lúc rời khung sẽ bị bỏ qua.
    const noteOnly = Object.keys(patch).every((field) => field === "internalNote");
    if ((loading && !noteOnly) || pending.current.has(id)) return false;
    if (isNoopPatch(patch, findLead(leads, initialOpen, id))) return false;
    markBusy(id, true);
    let saved = false;
    try {
      const response = await fetch(`/api/v1/admin/leads/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể cập nhật liên hệ.", response.status);
      const parsed = leadUpdateResponseSchema.safeParse(payload.lead);
      if (!parsed.success) throw new Error("Phản hồi cập nhật liên hệ không hợp lệ. Tải lại danh sách để kiểm tra.");
      if (!leadResponseMatches(parsed.data, id, patch)) throw new Error("Phản hồi cập nhật liên hệ không khớp. Tải lại danh sách để kiểm tra trước khi thử lại.");
      showToast(updateToastText(patch, assignees), "success");
      saved = true;
    } catch (error) {
      showError(error);
    } finally {
      finishRequest(id);
    }
    return saved;
  }

  /**
   * Cập nhật liên hệ đang mở. Đổi trạng thái ở một tab lọc làm liên hệ rời khỏi danh sách thì khung chuyển sang liên hệ kế tiếp (đóng nếu hết),
   * để xử lý liền tay không bị đóng đột ngột.
   */
  async function updateOpen(lead: Lead, patch: LeadPatch) {
    const index = leads.findIndex((item) => item.id === lead.id);
    // Đổi trạng thái hay sửa gì khác thì lưu luôn ghi chú đang gõ.
    const note = unsavedNote(lead);
    const saved = await update(lead.id, note !== undefined && patch.internalNote === undefined ? { ...patch, internalNote: note } : patch);
    if (saved && (note !== undefined || patch.internalNote !== undefined)) markNoteSent(lead.id);
    if (saved && index >= 0 && patch.status !== undefined && filter !== "all" && patch.status !== filter) {
      const neighbour = leads[index + 1] ?? leads[index - 1];
      if (neighbour) setOpenId(neighbour.id); else closePanel();
    }
    return saved;
  }

  function goTo(offset: number) {
    const neighbour = leads[openIndex + offset];
    if (neighbour) setOpenId(neighbour.id);
  }

  // Đóng khung hoặc chuyển sang khách khác (nút, phím J/K, bấm dòng khác) khi còn ghi chú chưa lưu thì tự lưu.
  const saveNoteOnLeave = useRef<(id: string) => void>(() => {});
  useEffect(() => {
    saveNoteOnLeave.current = (id) => {
      const lead = findLead(leads, initialOpen, id);
      const note = lead ? unsavedNote(lead) : undefined;
      if (note !== undefined) void update(id, { internalNote: note }).then((saved) => { if (saved) markNoteSent(id); });
    };
  });
  const previousOpenId = useRef(openId);
  useEffect(() => {
    const left = previousOpenId.current;
    previousOpenId.current = openId;
    if (left && left !== openId) saveNoteOnLeave.current(left);
  }, [openId]);

  // Xem mọi liên hệ cùng số điện thoại: tìm theo số (tìm kiếm khớp mọi cách viết) và bỏ lọc trạng thái, nguồn, người phụ trách.
  function showSamePhone(lead: Lead) {
    const digits = formatPhoneDisplay(lead.phone).digits;
    closePanel();
    setSearch(digits);
    navigate("all", 1, digits, { source: "all", assignee: "all", focus: "all" });
  }

  // Xóa một liên hệ rác từ khung chi tiết.
  async function deleteOpenLead(lead: Lead) {
    if (pending.current.has(lead.id) || !(await confirm({ title: `Xóa liên hệ của ${lead.name}?`, message: deleteMessage, confirmLabel: "Xóa liên hệ", tone: "danger" }))) return;
    markBusy(lead.id, true);
    try {
      const response = await fetch(`/api/v1/admin/leads/${lead.id}`, { method: "DELETE" });
      if (!response.ok) throw adminApiError(await readAdminJson(response), "Không thể xóa liên hệ.", response.status);
      showToast("Đã xóa liên hệ.", "success");
      setNoteDrafts((drafts) => Object.fromEntries(Object.entries(drafts).filter(([id]) => id !== lead.id)));
      closePanel();
    } catch (error) {
      showError(error);
    } finally {
      finishRequest(lead.id);
    }
  }

  const selectedLeads = leads.filter((lead) => selectedIds.includes(lead.id));

  // Gộp các liên hệ đã chọn (cùng số điện thoại) thành liên hệ mới nhất; nội dung liên hệ cũ được ghi vào ghi chú của nó.
  async function mergeSelected() {
    if (merging || selectedLeads.length < 2) return;
    if (new Set(selectedLeads.map((lead) => formatPhoneDisplay(lead.phone).digits)).size > 1) { showToast("Chỉ gộp được các liên hệ cùng một số điện thoại.", "error"); return; }
    const newest = [...selectedLeads].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
    if (!(await confirm({ title: `Gộp ${selectedLeads.length} liên hệ của ${newest.name}?`, message: "Giữ lại liên hệ mới nhất; thiết bị, lời nhắn và trạng thái của các liên hệ cũ được ghi vào ghi chú nội bộ của nó, rồi các liên hệ cũ bị xóa khỏi danh sách và thông tin cá nhân trong đó bị xóa. Không hoàn tác được.", confirmLabel: "Gộp liên hệ", tone: "danger" }))) return;
    setMerging(true);
    try {
      const response = await fetch("/api/v1/admin/leads/merge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: selectedLeads.map((lead) => lead.id) }) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể gộp liên hệ.", response.status);
      const parsed = leadMergeResponseSchema.safeParse(payload.merge);
      if (!parsed.success) throw new Error("Phản hồi gộp liên hệ không hợp lệ. Tải lại danh sách để kiểm tra.");
      showToast(`Đã gộp ${parsed.data.mergedCount + 1} liên hệ thành một. Nội dung liên hệ cũ nằm trong ghi chú nội bộ.`, "success");
      clear();
    } catch (error) {
      showError(error);
    } finally {
      setMerging(false);
      startTransition(() => router.refresh());
    }
  }

  const counts = initialPage.counts;
  const filtered = isFilteredQuery(initialQuery);
  const listLocked = loading || busy.size > 0;

  function bulkStatus(status: LeadStatus) {
    const items = selectedLeads.filter((lead) => lead.status !== status);
    if (!items.length) { showToast(`Các liên hệ đã chọn đều đang ở “${statusLabel[status]}”.`, "info"); return; }
    void run({ items, request: (lead) => ({ method: "PATCH", url: `/api/v1/admin/leads/${lead.id}`, body: { status } }), verb: "Cập nhật", noun: "liên hệ", onDone: clear });
  }

  function bulkAssign(assignedTo: string | null) {
    const items = selectedLeads.filter((lead) => lead.assignedToId !== assignedTo);
    if (!items.length) { showToast("Các liên hệ đã chọn đều đang ở đúng người phụ trách này.", "info"); return; }
    void run({ items, request: (lead) => ({ method: "PATCH", url: `/api/v1/admin/leads/${lead.id}`, body: { assignedTo } }), verb: assignedTo ? "Giao" : "Bỏ giao", noun: "liên hệ", onDone: clear });
  }

  function bulkDelete() {
    void run({ items: selectedLeads, request: (lead) => ({ method: "DELETE", url: `/api/v1/admin/leads/${lead.id}` }), verb: "Xóa", noun: "liên hệ", confirmMessage: deleteMessage, tone: "danger", onDone: clear });
  }

  const bulkActions = leadBulkActions({ selectedLeads, assignees, userId, myName, canUpdate, canDelete, onStatus: bulkStatus, onAssign: bulkAssign, onMerge: () => void mergeSelected(), onDelete: bulkDelete });

  return <AdminListPage variant="dense">
    <AdminCard>
      <AdminListHeader actions={counts.all ? <LeadExportMenu query={initialQuery} /> : undefined} description={leadsDescription(loading, initialPage, filtered)} title="Khách hàng tiềm năng" />
      <AdminFilterTabs ariaLabel="Lọc liên hệ" disabled={listLocked} items={statusFilterItems(counts)} onValueChange={value => navigate(value)} value={filter} />
      <LeadsFilterBar assignees={assignees} loading={loading} locked={listLocked} navigate={navigate} query={initialQuery} search={search} setSearch={setSearch} userId={userId} />
      <AdminBulkBar count={selectedLeads.length} onClear={clear}>
        <AdminBulkMenu busy={bulkBusy || merging} actions={bulkActions} />
      </AdminBulkBar>
      <LeadsTable assignees={assignees} emptyMessage={emptyLeadsMessage(filter, filtered)} isLocked={(lead) => loading || busy.has(lead.id) || !canUpdate} leads={leads} navigate={navigate} onOpen={setOpenId} onUpdate={update} query={initialQuery} selectedIds={selectedIds} setSelectedIds={setSelectedIds} userId={userId} />
      <AdminPagination unit="liên hệ" disabled={listLocked} label="Phân trang liên hệ" onChange={(page) => navigate(filter, page)} onPageSizeChange={(pageSize) => navigate(filter, 1, initialQuery.query, { pageSize })} page={initialPage.page} pageSize={initialPage.pageSize} total={initialPage.total} totalPages={initialPage.totalPages} />
    </AdminCard>

    <LeadSidePanel
      assignees={assignees} busy={openLead ? busy.has(openLead.id) : false} canDelete={canDelete} canUpdate={canUpdate} lead={openLead} myName={myName}
      noteDraft={openLead ? draftOf(openLead) : undefined} onClose={closePanel} onDelete={(lead) => void deleteOpenLead(lead)} onGoTo={goTo}
      onNoteDraft={(lead, value) => setNoteDrafts((drafts) => ({ ...drafts, [lead.id]: { base: lead.internalNote ?? "", value } }))}
      onShowSamePhone={showSamePhone} onUpdate={updateOpen} openIndex={openIndex} total={leads.length} userId={userId}
    />
  </AdminListPage>;
}
