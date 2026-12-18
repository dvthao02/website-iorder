"use client";

import { Check, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import type { KeywordCandidate, KeywordSuggestionRow, TargetKeywordCoverage } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import { keywordKey, type KeywordSuggestionBasis, type TargetKeywordGroup } from "@iorder/shared/server/seo-keywords/seo-keywords";

import { requestAdminJson } from "../../lib/admin-api";
import { SeoKeywordCoverage, type CoverageChange } from "./seo-keyword-coverage";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminPagination } from "./ui/admin-pagination";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSearchField } from "./ui/admin-search-field";
import { useRowSelection } from "./ui/content-bulk-bar";
import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { useClientPagination } from "./ui/use-client-pagination";
import { useNavigationGuard } from "./ui/use-navigation-guard";

type Kind = KeywordSuggestionRow["kind"];
type StatusTab = "published" | "draft" | "archived" | "all";

const kindLabels: Record<Kind, string> = { equipment: "Thiết bị", software: "Phần mềm", solution: "Giải pháp" };
const editHref = (row: KeywordSuggestionRow) => row.kind === "equipment" ? `/admin/equipment/${row.id}` : `/admin/${row.kind === "software" ? "products" : "solutions"}/${row.id}`;
const statusLabel = (status: string) => status === "published" ? "Đang hiện" : status === "archived" ? "Lưu trữ" : "Chưa đăng";
const statusTabOf = (status: string): Exclude<StatusTab, "all"> => status === "published" ? "published" : status === "archived" ? "archived" : "draft";
const basisLabels: Record<KeywordSuggestionBasis, { label: string; tone: "success" | "info" | "neutral" }> = {
  target: { label: "Cụm mục tiêu", tone: "success" },
  model: { label: "Tên + model", tone: "info" },
  name: { label: "Theo tên", tone: "neutral" },
};

type ApplyResult = { id: string; ok: boolean; message?: string };

/**
 * Từ khóa SEO: đề xuất từ khóa chính cho phần mềm, giải pháp, thiết bị chưa có. Người vận hành sửa ô đề xuất nếu cần, chọn dòng rồi bấm Duyệt;
 * chỉ khi đó mới ghi vào SEO của từng mục (có lịch sử). Không đổi trạng thái xuất bản, không đụng nội dung khách thấy.
 * Mặc định chỉ hiện mục đang hiện trên website (việc cần làm trước); mục nháp/lưu trữ ở tab riêng. Cuối màn là độ phủ của từng cụm mục tiêu.
 */
export function SeoKeywordsManager({ candidates = [], coverage, initialRows, targets, targetsVersion = 0 }: { candidates?: KeywordCandidate[]; coverage?: TargetKeywordCoverage[]; initialRows: KeywordSuggestionRow[]; targets: readonly TargetKeywordGroup[]; targetsVersion?: number }) {
  const { can } = useAdminPermissions();
  const { show: showToast } = useAdminToast();
  const [rows, setRows] = useState(initialRows);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Object.fromEntries(initialRows.map(row => [row.id, row.suggestion])));
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<StatusTab>(() => initialRows.some(row => row.status === "published") ? "published" : "all");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [query, setQuery] = useState("");
  const selection = useRowSelection(`seo-keywords|${tab}|${kind}|${query.trim()}`);
  useNavigationGuard(busy);
  const canWrite = (row: KeywordSuggestionRow) => can(row.kind === "equipment" ? "equipment.update" : "offerings.update");

  const counts = useMemo(() => {
    const result: Record<StatusTab, number> = { published: 0, draft: 0, archived: 0, all: 0 };
    for (const row of rows) if (kind === "all" || row.kind === kind) { result[statusTabOf(row.status)] += 1; result.all += 1; }
    return result;
  }, [kind, rows]);
  const needle = query.trim().toLocaleLowerCase("vi");
  const visible = useMemo(() => rows.filter(row => (tab === "all" || statusTabOf(row.status) === tab) && (kind === "all" || row.kind === kind)
    && (!needle || `${row.name} ${row.path ?? ""} ${row.groupName ?? ""} ${drafts[row.id] ?? ""}`.toLocaleLowerCase("vi").includes(needle))), [drafts, kind, needle, rows, tab]);
  const paged = useClientPagination(visible, `${tab}|${kind}|${needle}`);
  // Hai dòng đang đề xuất cùng một cụm thì hai trang sẽ tự tranh nhau trên Google: báo ngay ở cả hai dòng.
  const sameDraft = useMemo(() => {
    const byKey = new Map<string, string[]>();
    for (const row of rows) { const key = keywordKey(drafts[row.id] ?? ""); if (key) byKey.set(key, [...byKey.get(key) ?? [], row.name]); }
    return byKey;
  }, [drafts, rows]);
  const chosen = visible.filter(row => selection.selectedIds.includes(row.id));
  const invalid = chosen.filter(row => { const value = (drafts[row.id] ?? "").trim(); return value.length < 2 || value.length > 80; });
  const denied = chosen.filter(row => !canWrite(row));
  const published = rows.filter(row => row.status === "published").length;
  const [missingTargets, setMissingTargets] = useState(() => coverage?.reduce((sum, group) => sum + group.keywords.filter(item => !item.pages.length).length, 0) ?? 0);
  const chips: AdminFilterChip[] = [
    ...(needle ? [{ key: "query", label: `Tìm: “${query.trim()}”`, onRemove: () => setQuery("") }] : []),
    ...(kind !== "all" ? [{ key: "kind", label: `Loại: ${kindLabels[kind]}`, onRemove: () => setKind("all") }] : []),
  ];

  async function approve() {
    if (busy || !chosen.length) return;
    if (invalid.length) { showToast(`Từ khóa phải dài 2–80 ký tự (${invalid.length} dòng chưa đạt).`, "warning"); return; }
    if (denied.length) { showToast("Bạn không có quyền sửa một số mục đã chọn.", "warning"); return; }
    setBusy(true);
    try {
      const body = await requestAdminJson("/api/v1/admin/seo-keywords", "POST", { items: chosen.map(row => ({ kind: row.kind, id: row.id, keyword: (drafts[row.id] ?? "").trim() })) }, "Không lưu được từ khóa.") as { results?: ApplyResult[] };
      const results = body.results ?? [];
      const saved = new Set(results.filter(result => result.ok).map(result => result.id));
      setRows(current => current.filter(row => !saved.has(row.id)));
      setFailures(Object.fromEntries(results.filter(result => !result.ok).map(result => [result.id, result.message ?? "Không lưu được."])));
      selection.clear();
      const failed = results.length - saved.size;
      showToast(failed ? `Đã lưu ${saved.size} từ khóa; ${failed} mục chưa lưu được (xem dòng báo đỏ).` : `Đã lưu ${saved.size} từ khóa chính.`, failed ? "warning" : "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(false); }
  }

  // Gán trang đích ở phần cuối màn: mục vừa có từ khóa chính thì rời danh sách đề xuất (bỏ từ khóa thì tải lại mới hiện lại).
  // change null: chỉ thêm/xóa cụm trong danh sách mục tiêu (đề xuất của các mục cập nhật khi tải lại trang).
  function coverageChanged(change: CoverageChange | null, missing: number) {
    setMissingTargets(missing);
    if (change?.keyword) setRows(current => current.filter(row => !(row.id === change.id && row.kind === change.kind)));
  }

  function keywordNote(row: KeywordSuggestionRow) {
    if (failures[row.id]) return <small className="admin-keyword-input__error" role="alert">{failures[row.id]}</small>;
    const twins = (sameDraft.get(keywordKey(drafts[row.id] ?? "")) ?? []).filter(name => name !== row.name);
    if (twins.length) return <small className="admin-keyword-input__warn">Trùng đề xuất với “{twins[0]}”{twins.length > 1 ? ` và ${twins.length - 1} mục khác` : ""}: nên đổi cho khác.</small>;
    if (row.conflictWith && keywordKey(drafts[row.id] ?? "") === keywordKey(row.suggestion)) return <small className="admin-keyword-input__warn">“{row.conflictWith}” đã nhắm cụm này: nên đổi cho khác.</small>;
    return null;
  }

  const columns: AdminDataTableColumn<KeywordSuggestionRow>[] = [
    { id: "name", label: "Mục", defaultWidth: 320, minWidth: 200, sortValue: row => row.name, cell: row => <span className="admin-keyword-row"><Link className="admin-link" href={editHref(row)} onClick={event => event.stopPropagation()}>{row.name}</Link><small>{kindLabels[row.kind]}{row.groupName && row.kind === "equipment" ? ` · ${row.groupName}` : ""}{row.path ? ` · ${row.path}` : ""}</small></span> },
    ...(tab === "all" ? [{ id: "status", label: "Trạng thái", defaultWidth: 120, minWidth: 110, sortValue: (row: KeywordSuggestionRow) => row.status === "published" ? 0 : 1, cell: (row: KeywordSuggestionRow) => <AdminStatusBadge tone={row.status === "published" ? "success" : "neutral"}>{statusLabel(row.status)}</AdminStatusBadge> }] : []),
    { id: "keyword", label: "Từ khóa chính đề xuất (sửa được)", defaultWidth: 380, minWidth: 240, cell: row => <span className="admin-keyword-input"><input aria-label={`Từ khóa chính cho ${row.name}`} className="admin-input" disabled={busy || !canWrite(row)} maxLength={80} onChange={event => setDrafts(current => ({ ...current, [row.id]: event.target.value }))} onClick={event => event.stopPropagation()} value={drafts[row.id] ?? ""} />{keywordNote(row)}</span> },
    { id: "basis", label: "Căn cứ", defaultWidth: 170, minWidth: 140, sortValue: row => row.basis, cell: row => <span className="admin-keyword-basis"><AdminStatusBadge tone={basisLabels[row.basis].tone}>{basisLabels[row.basis].label}</AdminStatusBadge><AdminHelpTip label={`Vì sao đề xuất từ khóa này cho ${row.name}`}>{row.reason}</AdminHelpTip></span> },
  ];

  const tabs = ([
    { value: "published", label: `Đang hiện (${counts.published})` },
    { value: "draft", label: `Chưa đăng (${counts.draft})` },
    { value: "archived", label: `Lưu trữ (${counts.archived})` },
    { value: "all", label: `Tất cả (${counts.all})` },
  ] as { value: StatusTab; label: string }[]).filter(item => item.value === "all" || item.value === tab || counts[item.value] > 0);

  const description = rows.length
    ? `${rows.length} mục chưa có từ khóa chính · ${published} đang hiện trên website${coverage ? ` · ${missingTargets ? `${missingTargets} cụm mục tiêu chưa có trang đích` : "mọi cụm mục tiêu đã có trang đích"}` : ""}`
    : "Mọi phần mềm, giải pháp và thiết bị đã có từ khóa chính";

  return <AdminListPage className="admin-list-manager" variant="dense">
    <AdminCard className="admin-list-manager__card">
      <AdminListHeader actions={<AdminButton disabled={busy} leadingIcon={<RefreshCw aria-hidden="true" size={16} />} onClick={() => window.location.reload()} variant="secondary">Tải lại</AdminButton>} description={description} headingLevel={1} title="Từ khóa SEO" />
      <AdminNotice tone="info">Sửa ô đề xuất nếu cần, chọn dòng rồi bấm <strong>Duyệt từ khóa</strong> mới lưu vào SEO của mục (có lịch sử sửa). Từ khóa chính chỉ để trợ lý SEO chấm điểm, không hiện trên website. Thiết bị nhắm tên + model; cụm chung như “máy in hóa đơn” để cho trang danh sách.</AdminNotice>
      <AdminFilterTabs ariaLabel="Lọc theo trạng thái xuất bản" disabled={busy} items={tabs} onValueChange={setTab} value={tab} />
      <AdminFilterBar chips={chips} onClearAll={() => { setQuery(""); setKind("all"); }} onSubmit={event => event.preventDefault()} search={<AdminSearchField id="seo-keyword-search" label="Tìm mục" onChange={event => setQuery(event.target.value)} placeholder="Tìm tên, đường dẫn, từ khóa" value={query} />}>
        <select aria-label="Lọc theo loại" onChange={event => setKind(event.target.value as Kind | "all")} value={kind}><option value="all">Mọi loại</option>{(Object.keys(kindLabels) as Kind[]).map(value => <option key={value} value={value}>{kindLabels[value]}</option>)}</select>
      </AdminFilterBar>
      <AdminBulkBar count={chosen.length} onClear={selection.clear}><AdminButton disabled={busy || !!invalid.length || !!denied.length} leadingIcon={<Check aria-hidden="true" size={16} />} onClick={() => void approve()}>{busy ? "Đang lưu…" : `Duyệt từ khóa (${chosen.length})`}</AdminButton></AdminBulkBar>
      <AdminDataTable columns={columns} emptyMessage={rows.length ? "Không có mục nào khớp bộ lọc." : "Không còn mục nào thiếu từ khóa chính."} getRowId={row => row.id} getRowLabel={row => row.name} onSelectionChange={selection.setSelectedIds} rows={paged.rows} selectedIds={selection.selectedIds} tableId="cms-seo-keywords" />
      <AdminPagination label="Phân trang từ khóa SEO" unit="mục" {...paged.pagination} />
    </AdminCard>
    {coverage ? <SeoKeywordCoverage initialCandidates={candidates} initialCoverage={coverage} initialTargetsVersion={targetsVersion} onChange={coverageChanged} /> : <AdminCard>
      <header><div><h2>Từ khóa mục tiêu</h2><p>Mỗi cụm nên có đúng một trang đích (trang đặt cụm đó làm từ khóa chính).</p></div></header>
      <dl className="admin-keyword-targets">{targets.map(group => <div key={group.id}><dt>{group.label}</dt><dd>{group.keywords.join(" · ")}</dd></div>)}</dl>
    </AdminCard>}
  </AdminListPage>;
}
