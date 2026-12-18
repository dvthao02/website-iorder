"use client";

import { FilePlus2, KeyRound, Plus, Target, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";

import type { KeywordCandidate, KeywordTargetKind, KeywordUsage, TargetKeywordCoverage } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import { isLandingKind, keywordKey, landingScore, type TargetKeywordGroup } from "@iorder/shared/server/seo-keywords/seo-keywords";
import { addTargetKeywordRequestSchema, targetGroupLabelMaxLength, targetKeywordMaxLength } from "@iorder/shared/server/seo-keywords/seo-target-keywords.contract";

import { requestAdminJson } from "../../lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminIconButton } from "./ui/admin-icon-button";
import { AdminPagination } from "./ui/admin-pagination";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSelect } from "./ui/admin-select";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { useClientPagination } from "./ui/use-client-pagination";
import { useNavigationGuard } from "./ui/use-navigation-guard";

export const usageKindLabels: Record<KeywordTargetKind, string> = { news: "Tin tức", guide: "Hướng dẫn", page: "Trang", software: "Phần mềm", solution: "Giải pháp", equipment: "Thiết bị" };
export const usageHref = (usage: { kind: KeywordTargetKind; id: string }) => ({ news: "/admin/news/", guide: "/admin/guides/", page: "/admin/pages/", software: "/admin/products/", solution: "/admin/solutions/", equipment: "/admin/equipment/" })[usage.kind] + usage.id;
const updatePermission = (kind: KeywordTargetKind) => kind === "equipment" ? "equipment.update" as const : kind === "page" ? "pages.update" as const : kind === "news" || kind === "guide" ? "posts.update" as const : "offerings.update" as const;
const keyOf = (item: { kind: string; id: string }) => `${item.kind}:${item.id}`;

type ApplyResult = { id: string; ok: boolean; message?: string };
type TargetsResponse = { targets?: TargetKeywordGroup[]; targetsVersion?: number; coverage?: TargetKeywordCoverage[] };
/** Sau khi gán/bỏ trang: báo cho màn cha để cập nhật danh sách đề xuất (mục vừa có từ khóa thì rời danh sách). null = chỉ đổi danh sách cụm. */
export type CoverageChange = { kind: KeywordTargetKind; id: string; keyword: string | null };

/** Tình trạng của một cụm: chưa có trang đích, nhiều trang tranh nhau, hoặc đã có đúng một trang. */
type CoverageStatus = "missing" | "conflict" | "done";
type StatusFilter = "todo" | CoverageStatus | "all";
const statusOf = (pages: number): CoverageStatus => pages === 0 ? "missing" : pages > 1 ? "conflict" : "done";
const statusFilterLabels: Record<StatusFilter, string> = { todo: "Cần xử lý", missing: "Chưa có trang đích", conflict: "Nhiều trang tranh nhau", done: "Đã có trang đích", all: "Tất cả tình trạng" };
type KeywordRow = { keyword: string; group: string; groupLabel: string; pages: KeywordUsage[]; status: CoverageStatus };

const newGroup = "__new";
type AddForm = { keyword: string; group: string; newGroupLabel: string };

// Gợi ý khi trang có ít nhất nửa số từ riêng của cụm; chọn sẵn khi cả cụm đứng liền nhau trong tên/đường dẫn (xem landingScore).
const suggestFrom = 0.5;
const preselectFrom = 0.9;

/** Trang chọn được, xếp theo độ phù hợp với cụm: nhóm "gợi ý" trước, phần còn lại theo loại rồi tên. */
function rankCandidates(keyword: string, candidates: KeywordCandidate[]) {
  const scored = candidates.map(item => ({ item, score: landingScore(keyword, item) })).sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, "vi"));
  const suggested = scored.filter(entry => entry.score >= suggestFrom).map(entry => entry.item);
  const rest = scored.filter(entry => entry.score < suggestFrom).map(entry => entry.item).sort((a, b) => usageKindLabels[a.kind].localeCompare(usageKindLabels[b.kind], "vi") || a.name.localeCompare(b.name, "vi"));
  return { suggested, rest };
}

/**
 * Trang chọn sẵn cho từng cụm chưa có trang đích (khóa cụm → khóa trang). Chỉ chọn hộ khi chắc: trang loại trang/phần mềm/giải pháp
 * (không chọn hộ bài tin), chưa nhắm cụm nào khác (tránh bấm Gán là lấy mất trang của cụm khác), và mỗi trang chỉ chọn sẵn cho một cụm
 * (cụm khớp nhất; bằng điểm thì cụm đứng trước), vì một trang chỉ có một từ khóa chính.
 */
function pickPresets(rows: KeywordRow[], candidates: KeywordCandidate[], canAssign: (kind: KeywordTargetKind) => boolean) {
  const options: Array<{ keyword: string; key: string; score: number }> = [];
  for (const row of rows) {
    if (row.pages.length) continue;
    for (const candidate of candidates) {
      if (!isLandingKind(candidate.kind) || candidate.focusKeyword?.trim() || !canAssign(candidate.kind)) continue;
      const score = landingScore(row.keyword, candidate);
      if (score >= preselectFrom) options.push({ keyword: row.keyword, key: keyOf(candidate), score });
    }
  }
  options.sort((a, b) => b.score - a.score);
  const presets = new Map<string, string>();
  const used = new Set<string>();
  for (const option of options) {
    if (presets.has(option.keyword) || used.has(option.key)) continue;
    presets.set(option.keyword, option.key);
    used.add(option.key);
  }
  return presets;
}

const rowsOf = (coverage: TargetKeywordCoverage[]): KeywordRow[] => coverage.flatMap(group => group.keywords.map(item => ({ ...item, group: group.group, groupLabel: group.label, status: statusOf(item.pages.length) })));
const missingOf = (coverage: TargetKeywordCoverage[]) => coverage.reduce((sum, group) => sum + group.keywords.filter(item => !item.pages.length).length, 0);
const matchesStatus = (row: KeywordRow, filter: StatusFilter) => filter === "all" || (filter === "todo" ? row.status !== "done" : row.status === filter);

/**
 * Trang đích cho từ khóa mục tiêu (cuối màn Từ khóa SEO), dạng bảng có bộ lọc. Mỗi cụm nên có đúng một trang đích: trang đặt cụm đó làm từ khóa chính.
 * Người vận hành chọn trang đang hiện trên website rồi bấm Gán (CMS ghi từ khóa chính của trang đó, có lịch sử), hoặc bỏ trang thừa khi nhiều trang tranh nhau.
 * Trang đang nhắm cụm khác thì hỏi lại trước khi đổi. Không có trang phù hợp thì dẫn tới tạo bài/trang mới.
 * Người có quyền settings.update thêm cụm mới (vào nhóm có sẵn hoặc nhóm mới) và xóa cụm khỏi danh sách mục tiêu.
 */
export function SeoKeywordCoverage({ initialCoverage, initialCandidates, initialTargetsVersion, onChange }: { initialCoverage: TargetKeywordCoverage[]; initialCandidates: KeywordCandidate[]; initialTargetsVersion: number; onChange?: (change: CoverageChange | null, missingClusters: number) => void }) {
  const { can, canOpenPath } = useAdminPermissions();
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const [coverage, setCoverage] = useState(initialCoverage);
  const [candidates, setCandidates] = useState(initialCandidates);
  const [targetsVersion, setTargetsVersion] = useState(initialTargetsVersion);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("todo");
  const [form, setForm] = useState<AddForm | null>(null);
  useNavigationGuard(busy !== null);
  const canManage = can("settings.update");
  const canAssign = (kind: KeywordTargetKind) => can(updatePermission(kind));

  const rows = useMemo(() => rowsOf(coverage), [coverage]);
  const groups = coverage.map(group => ({ id: group.group, label: group.label }));
  const todo = rows.filter(row => row.status !== "done").length;
  const counts = { missing: rows.filter(row => row.status === "missing").length, conflict: rows.filter(row => row.status === "conflict").length, done: rows.filter(row => row.status === "done").length };
  const effectiveStatus: StatusFilter = statusFilter === "todo" && !todo ? "all" : statusFilter;
  const needle = keywordKey(query);
  const visible = rows.filter(row => matchesStatus(row, effectiveStatus) && (groupFilter === "all" || row.group === groupFilter)
    && (!needle || keywordKey(`${row.keyword} ${row.groupLabel} ${row.pages.map(page => page.name).join(" ")}`).includes(needle)));
  const paged = useClientPagination(visible, `${effectiveStatus}|${groupFilter}|${needle}`);
  const presets = pickPresets(rows, candidates, canAssign);
  const groupLabel = groups.find(group => group.id === groupFilter)?.label;
  const chips: AdminFilterChip[] = [
    ...(needle ? [{ key: "query", label: `Tìm: “${query.trim()}”`, onRemove: () => setQuery("") }] : []),
    ...(groupLabel ? [{ key: "group", label: `Nhóm: ${groupLabel}`, onRemove: () => setGroupFilter("all") }] : []),
    ...(statusFilter !== "todo" ? [{ key: "status", label: `Tình trạng: ${statusFilterLabels[statusFilter]}`, onRemove: () => setStatusFilter("todo") }] : []),
  ];

  function applyLocal(target: { kind: KeywordTargetKind; id: string; name: string; status: string }, keyword: string | null) {
    const key = keyword ? keywordKey(keyword) : null;
    const next = coverage.map(group => ({ ...group, keywords: group.keywords.map(item => {
      const others = item.pages.filter(page => keyOf(page) !== keyOf(target));
      return { ...item, pages: key && keywordKey(item.keyword) === key ? [...others, { kind: target.kind, id: target.id, name: target.name, status: target.status }] : others };
    }) }));
    setCoverage(next);
    setCandidates(current => current.map(item => keyOf(item) === keyOf(target) ? { ...item, focusKeyword: keyword } : item));
    onChange?.({ kind: target.kind, id: target.id, keyword }, missingOf(next));
  }

  async function save(target: { kind: KeywordTargetKind; id: string; name: string; status: string }, keyword: string | null, replace: boolean) {
    setBusy(`${keyword ?? "-"}|${keyOf(target)}`);
    try {
      const body = await requestAdminJson("/api/v1/admin/seo-keywords", "POST", { items: [{ kind: target.kind, id: target.id, keyword, replace }] }, "Không lưu được trang đích.") as { results?: ApplyResult[] };
      const result = body.results?.[0];
      if (!result?.ok) { showToast(result?.message ?? "Không lưu được trang đích.", "error"); return; }
      applyLocal(target, keyword);
      showToast(keyword ? `Đã đặt “${target.name}” làm trang đích cho “${keyword}”.` : `Đã bỏ “${target.name}” khỏi cụm.`, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(null); }
  }

  async function assign(keyword: string, candidate: KeywordCandidate) {
    const previous = candidate.focusKeyword?.trim();
    if (previous && keywordKey(previous) !== keywordKey(keyword)) {
      const ok = await confirm({ title: "Đổi từ khóa chính của trang?", message: `“${candidate.name}” đang nhắm “${previous}”. Đặt làm trang đích cho “${keyword}” sẽ thay từ khóa chính đó (cụm cũ có thể mất trang đích).`, confirmLabel: "Đổi từ khóa" });
      if (!ok) return;
    }
    await save(candidate, keyword, Boolean(previous));
  }

  async function release(keyword: string, usage: KeywordUsage) {
    const ok = await confirm({ title: "Bỏ trang khỏi cụm?", message: `Bỏ từ khóa chính “${keyword}” của “${usage.name}”. Trang vẫn hiện trên website như cũ; chỉ thôi nhắm cụm này.`, confirmLabel: "Bỏ khỏi cụm", tone: "danger" });
    if (ok) await save(usage, null, true);
  }

  /** Nhận danh sách cụm mới từ Backend (sau khi thêm/xóa cụm). */
  function applyTargets(body: TargetsResponse) {
    if (!body.coverage || body.targetsVersion === undefined) throw new Error("Máy chủ trả dữ liệu không đầy đủ. Tải lại trang để xem danh sách mới.");
    setCoverage(body.coverage);
    setTargetsVersion(body.targetsVersion);
    onChange?.(null, missingOf(body.coverage));
  }

  async function addKeyword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || busy) return;
    const request = { keyword: form.keyword, group: form.group === newGroup ? null : form.group, ...(form.group === newGroup ? { newGroupLabel: form.newGroupLabel } : {}), expectedVersion: targetsVersion };
    const parsed = addTargetKeywordRequestSchema.safeParse(request);
    if (!parsed.success) { showToast(parsed.error.issues[0]?.message ?? "Kiểm tra cụm từ khóa và nhóm.", "warning"); return; }
    setBusy("add");
    try {
      applyTargets(await requestAdminJson("/api/v1/admin/seo-keywords/targets", "POST", parsed.data, "Không thêm được cụm từ khóa.") as TargetsResponse);
      showToast(`Đã thêm cụm “${parsed.data.keyword.trim()}”. Chọn trang đích cho cụm ở bảng.`, "success");
      setForm(null);
      setStatusFilter("todo");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(null); }
  }

  async function removeKeyword(row: KeywordRow) {
    const ok = await confirm({ title: "Xóa cụm khỏi danh sách mục tiêu?", message: `Xóa “${row.keyword}” khỏi nhóm ${row.groupLabel}. ${row.pages.length ? `Từ khóa chính đã đặt ở ${row.pages.length} trang vẫn giữ nguyên.` : "Không trang nào bị đổi."}`, confirmLabel: "Xóa cụm", tone: "danger" });
    if (!ok) return;
    setBusy(`remove|${row.keyword}`);
    try {
      applyTargets(await requestAdminJson(`/api/v1/admin/seo-keywords/targets?keyword=${encodeURIComponent(row.keyword)}&expectedVersion=${targetsVersion}`, "DELETE", undefined, "Không xóa được cụm từ khóa.") as TargetsResponse);
      showToast(`Đã xóa cụm “${row.keyword}”.`, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(null); }
  }

  const columns: AdminDataTableColumn<KeywordRow>[] = [
    { id: "keyword", label: "Cụm từ khóa", defaultWidth: 260, minWidth: 180, sortValue: row => row.keyword, cell: row => <strong className="admin-keyword-coverage__keyword">{row.keyword}</strong> },
    { id: "group", label: "Nhóm", defaultWidth: 130, minWidth: 110, sortValue: row => row.groupLabel, cell: row => <span>{row.groupLabel}</span> },
    { id: "status", label: "Tình trạng", defaultWidth: 190, minWidth: 150, sortValue: row => ({ missing: 0, conflict: 1, done: 2 })[row.status], cell: row => <CoverageState pages={row.pages.length} /> },
    { id: "pages", label: "Trang đích", defaultWidth: 560, minWidth: 320, cell: row => <TargetCell busy={busy} candidates={candidates} canAssign={canAssign} canOpenPath={canOpenPath} key={row.keyword} onAssign={assign} onRelease={release} presetKey={presets.get(row.keyword) ?? null} row={row} /> },
    ...(canManage ? [{ id: "actions", label: "Thao tác", defaultWidth: 90, minWidth: 80, align: "right" as const, cell: (row: KeywordRow) => <AdminIconButton aria-label={`Xóa cụm ${row.keyword}`} className="admin-keyword-coverage__delete" disabled={busy !== null} onClick={() => void removeKeyword(row)} title="Xóa cụm khỏi danh sách mục tiêu"><Trash2 aria-hidden="true" size={16} /></AdminIconButton> }] : []),
  ];

  const footer = form ? <>
    <span />
    <span className="flex gap-2"><AdminButton disabled={busy !== null} onClick={() => setForm(null)} variant="secondary">Hủy</AdminButton><AdminButton disabled={busy !== null || !form.keyword.trim()} form="seo-target-keyword" permission="settings.update" type="submit"><Plus aria-hidden="true" size={16} />{busy === "add" ? "Đang thêm…" : "Thêm cụm"}</AdminButton></span>
  </> : null;

  return <AdminCard className="admin-list-manager__card admin-keyword-coverage-card">
    <header>
      <div>
        <h2 id="trang-dich"><KeyRound aria-hidden="true" size={16} /> Trang đích cho từ khóa mục tiêu</h2>
        <p>Mỗi cụm nên có đúng một trang đích: trang Google nên đưa ra khi khách gõ cụm đó. Chọn trang ở cột Trang đích rồi bấm <strong>Gán</strong>; CMS đặt cụm làm từ khóa chính của trang (có lịch sử sửa, nội dung trên website không đổi).</p>
      </div>
      <span className="admin-keyword-coverage-card__actions">
        <span className="admin-keyword-coverage-card__score"><strong>{rows.length - todo}</strong>/{rows.length} cụm đã ổn</span>
        <AdminButton disabled={busy !== null} hideWithoutPermission leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={() => setForm({ keyword: "", group: groupFilter !== "all" ? groupFilter : groups[0]?.id ?? newGroup, newGroupLabel: "" })} permission="settings.update" size="sm">Thêm từ khóa</AdminButton>
      </span>
    </header>
    <AdminFilterBar chips={chips} onClearAll={() => { setQuery(""); setGroupFilter("all"); setStatusFilter("todo"); }} onSubmit={event => event.preventDefault()} search={<AdminSearchField id="seo-target-search" label="Tìm cụm từ khóa" onChange={event => setQuery(event.target.value)} placeholder="Tìm cụm, nhóm hoặc tên trang" value={query} />}>
      <select aria-label="Lọc theo tình trạng" onChange={event => setStatusFilter(event.target.value as StatusFilter)} value={statusFilter}>
        <option value="todo">{statusFilterLabels.todo} ({todo})</option>
        <option value="missing">{statusFilterLabels.missing} ({counts.missing})</option>
        <option value="conflict">{statusFilterLabels.conflict} ({counts.conflict})</option>
        <option value="done">{statusFilterLabels.done} ({counts.done})</option>
        <option value="all">{statusFilterLabels.all} ({rows.length})</option>
      </select>
      <select aria-label="Lọc theo nhóm" onChange={event => setGroupFilter(event.target.value)} value={groupFilter}><option value="all">Mọi nhóm</option>{coverage.map(group => <option key={group.group} value={group.group}>{group.label} ({group.keywords.length})</option>)}</select>
    </AdminFilterBar>
    <AdminDataTable columns={columns} emptyMessage={rows.length ? effectiveStatus === "todo" ? "Mọi cụm đã có đúng một trang đích." : "Không có cụm nào khớp bộ lọc." : "Chưa có cụm từ khóa mục tiêu nào. Bấm Thêm từ khóa để bắt đầu."} getRowId={row => row.keyword} getRowLabel={row => row.keyword} rows={paged.rows} tableId="cms-seo-keyword-targets" />
    <AdminPagination label="Phân trang cụm từ khóa" unit="cụm" {...paged.pagination} />
    <AdminSidePanel footer={footer} isOpen={form !== null} label="Thêm cụm từ khóa mục tiêu" onClose={() => { if (!busy) setForm(null); }}>
      <header className="admin-list-manager__panel-header"><span className="admin-list-manager__panel-icon"><KeyRound aria-hidden="true" size={18} /></span><div><p>Thêm từ khóa</p><h2>Cụm từ khóa mục tiêu mới</h2><small>Cụm khách hay gõ trên Google mà website muốn lên top. Sau khi thêm, chọn trang đích cho cụm ở bảng.</small></div></header>
      {form ? <form className="admin-list-manager__form" id="seo-target-keyword" noValidate onSubmit={event => void addKeyword(event)}>
        <fieldset disabled={busy !== null || !canManage}>
          <AdminFormField hint="Viết thường, có dấu, đúng như khách gõ. Ví dụ: phần mềm quản lý tiệm bánh." id="seo-target-keyword-input" label="Cụm từ khóa"><input autoFocus className="admin-input" id="seo-target-keyword-input" maxLength={targetKeywordMaxLength} onChange={event => setForm({ ...form, keyword: event.target.value })} placeholder="phần mềm quản lý …" value={form.keyword} /></AdminFormField>
          <AdminFormField id="seo-target-keyword-group" label="Nhóm"><AdminSelect id="seo-target-keyword-group" onChange={event => setForm({ ...form, group: event.target.value })} value={form.group}>{groups.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}<option value={newGroup}>Nhóm mới…</option></AdminSelect></AdminFormField>
          {form.group === newGroup ? <AdminFormField hint="Ví dụ: Bán lẻ, Spa & làm đẹp." id="seo-target-keyword-new-group" label="Tên nhóm mới"><input className="admin-input" id="seo-target-keyword-new-group" maxLength={targetGroupLabelMaxLength} onChange={event => setForm({ ...form, newGroupLabel: event.target.value })} value={form.newGroupLabel} /></AdminFormField> : null}
        </fieldset>
      </form> : null}
    </AdminSidePanel>
  </AdminCard>;
}

/** Tình trạng cụm: chưa có trang đích, nhiều trang tranh nhau, hoặc đã có trang đích. */
function CoverageState({ pages }: { pages: number }) {
  if (pages === 0) return <AdminStatusBadge tone="warning">Chưa có trang đích</AdminStatusBadge>;
  return pages > 1 ? <AdminStatusBadge tone="warning">{pages} trang tranh nhau: giữ một</AdminStatusBadge> : <AdminStatusBadge tone="success">Đã có trang đích</AdminStatusBadge>;
}

type TargetCellProps = {
  row: KeywordRow; candidates: KeywordCandidate[]; busy: string | null; presetKey: string | null;
  canAssign: (kind: KeywordTargetKind) => boolean; canOpenPath: (href: string) => boolean;
  onAssign: (keyword: string, candidate: KeywordCandidate) => Promise<void>; onRelease: (keyword: string, usage: KeywordUsage) => Promise<void>;
};

/** Ô "Trang đích" của một cụm: trang đang nhắm (bỏ được khi tranh nhau), đổi trang, hoặc ô chọn trang + Gán khi chưa có. */
function TargetCell({ row, candidates, busy, presetKey, canAssign, canOpenPath, onAssign, onRelease }: TargetCellProps) {
  const current = new Set(row.pages.map(keyOf));
  const { suggested, rest } = rankCandidates(row.keyword, candidates.filter(candidate => !current.has(keyOf(candidate)) && canAssign(candidate.kind)));
  const [choice, setChoice] = useState<string>("");
  const [changing, setChanging] = useState(false);
  const { picked, preset } = pickedCandidate([...suggested, ...rest], choice, changing ? null : presetKey);
  const rowBusy = busy !== null && busy.startsWith(`${row.keyword}|`);
  const showPicker = row.pages.length === 0 || changing;
  const optionLabel = (candidate: KeywordCandidate) => `${candidate.name} · ${usageKindLabels[candidate.kind]}${candidate.focusKeyword ? ` (đang nhắm “${candidate.focusKeyword}”)` : ""}`;

  return <span className="admin-keyword-coverage__pages">
    {row.pages.map(usage => <span className="admin-keyword-coverage__page" key={keyOf(usage)}>
      <Target aria-hidden="true" size={14} />
      {canOpenPath(usageHref(usage)) ? <Link className="admin-link" href={usageHref(usage)}>{usage.name}</Link> : <span>{usage.name}</span>}
      <small>{usageKindLabels[usage.kind]}{usage.status === "published" ? "" : " · chưa hiện trên website"}</small>
      {row.pages.length > 1 && canAssign(usage.kind) ? <button aria-label={`Bỏ ${usage.name} khỏi cụm ${row.keyword}`} className="admin-keyword-coverage__release" disabled={busy !== null} onClick={() => void onRelease(row.keyword, usage)} type="button"><X aria-hidden="true" size={14} />Bỏ</button> : null}
    </span>)}
    {row.pages.length === 1 && !changing && suggested.length + rest.length > 0 ? <button className="admin-keyword-coverage__change" disabled={busy !== null} onClick={() => setChanging(true)} type="button">Đổi trang</button> : null}
    {showPicker && suggested.length + rest.length > 0 ? <span className="admin-keyword-coverage__picker">
      <select aria-label={`Chọn trang đích cho ${row.keyword}`} className="admin-input" disabled={busy !== null} onChange={event => setChoice(event.target.value)} value={picked ? keyOf(picked) : ""}>
        {preset ? null : <option value="">Chọn trang…</option>}
        {suggested.length ? <optgroup label="Phù hợp nhất">{suggested.map(candidate => <option key={keyOf(candidate)} value={keyOf(candidate)}>{optionLabel(candidate)}</option>)}</optgroup> : null}
        {rest.length ? <optgroup label="Trang khác đang hiện">{rest.map(candidate => <option key={keyOf(candidate)} value={keyOf(candidate)}>{optionLabel(candidate)}</option>)}</optgroup> : null}
      </select>
      <AdminButton disabled={!picked || busy !== null} onClick={() => { if (picked) void onAssign(row.keyword, picked).then(() => setChanging(false)); }} size="sm">{rowBusy ? "Đang gán…" : "Gán"}</AdminButton>
      {changing ? <AdminButton disabled={busy !== null} onClick={() => setChanging(false)} size="sm" variant="ghost">Hủy</AdminButton> : null}
    </span> : null}
    {row.pages.length === 0 && !suggested.length ? <NewContentHint canOpenPath={canOpenPath} /> : null}
  </span>;
}

/** Trang đang chọn ở ô: lựa chọn của người dùng, nếu chưa chọn thì trang chọn sẵn. `preset`: trang chọn sẵn (còn trong danh sách), khi đó ô không có dòng "Chọn trang…". */
function pickedCandidate(list: KeywordCandidate[], choice: string, presetKey: string | null) {
  const preset = presetKey ? list.find(candidate => keyOf(candidate) === presetKey) : undefined;
  return { preset, picked: choice ? list.find(candidate => keyOf(candidate) === choice) : preset };
}

/** Không trang nào có từ chung với cụm: gợi ý viết bài/tạo trang mới (chỉ hiện lối người dùng mở được). */
function NewContentHint({ canOpenPath }: { canOpenPath: (href: string) => boolean }) {
  const links = [{ href: "/admin/news/new", label: "Viết bài mới" }, { href: "/admin/pages/new", label: "Tạo trang mới" }].filter(link => canOpenPath(link.href));
  return <small className="admin-keyword-coverage__hint">Chưa có trang nào nói về cụm này.{links.map(link => <Link className="admin-link" href={link.href} key={link.href}><FilePlus2 aria-hidden="true" size={13} />{link.label}</Link>)}</small>;
}
