"use client";

import { Check, KeyRound, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { KeywordSuggestionRow } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import type { TargetKeywordGroup } from "@iorder/shared/server/seo-keywords/seo-keywords";

import { requestAdminJson } from "../../lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useRowSelection } from "./ui/content-bulk-bar";
import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { useNavigationGuard } from "./ui/use-navigation-guard";

const kindLabels: Record<KeywordSuggestionRow["kind"], string> = { equipment: "Thiết bị", software: "Phần mềm", solution: "Giải pháp" };
const editHref = (row: KeywordSuggestionRow) => row.kind === "equipment" ? `/admin/equipment/${row.id}` : `/admin/${row.kind === "software" ? "products" : "solutions"}/${row.id}`;
const statusLabel = (status: string) => status === "published" ? "Đang hiện" : status === "archived" ? "Lưu trữ" : "Chưa đăng";

type ApplyResult = { id: string; ok: boolean; message?: string };

/**
 * Từ khóa SEO: đề xuất từ khóa chính cho phần mềm, giải pháp, thiết bị chưa có. Người vận hành sửa ô đề xuất nếu cần, chọn dòng rồi bấm Duyệt;
 * chỉ khi đó mới ghi vào SEO của từng mục (có lịch sử). Không đổi trạng thái xuất bản, không đụng nội dung khách thấy.
 */
export function SeoKeywordsManager({ initialRows, targets }: { initialRows: KeywordSuggestionRow[]; targets: readonly TargetKeywordGroup[] }) {
  const { can } = useAdminPermissions();
  const { show: showToast } = useAdminToast();
  const [rows, setRows] = useState(initialRows);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Object.fromEntries(initialRows.map(row => [row.id, row.suggestion])));
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const selection = useRowSelection("seo-keywords");
  useNavigationGuard(busy);
  const canWrite = (row: KeywordSuggestionRow) => can(row.kind === "equipment" ? "equipment.update" : "offerings.update");
  const chosen = rows.filter(row => selection.selectedIds.includes(row.id));
  const invalid = chosen.filter(row => { const value = (drafts[row.id] ?? "").trim(); return value.length < 2 || value.length > 80; });
  const denied = chosen.filter(row => !canWrite(row));
  const published = rows.filter(row => row.status === "published").length;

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

  const columns: AdminDataTableColumn<KeywordSuggestionRow>[] = [
    { id: "name", label: "Mục", defaultWidth: 280, minWidth: 200, sortValue: row => row.name, cell: row => <span className="admin-keyword-row"><Link className="admin-link" href={editHref(row)} onClick={event => event.stopPropagation()}>{row.name}</Link><small>{kindLabels[row.kind]}{row.groupName && row.kind === "equipment" ? ` · ${row.groupName}` : ""}{row.path ? ` · ${row.path}` : ""}</small></span> },
    { id: "status", label: "Trạng thái", defaultWidth: 120, minWidth: 110, sortValue: row => row.status === "published" ? 0 : 1, cell: row => <AdminStatusBadge tone={row.status === "published" ? "success" : "neutral"}>{statusLabel(row.status)}</AdminStatusBadge> },
    { id: "keyword", label: "Từ khóa đề xuất (sửa được)", defaultWidth: 320, minWidth: 220, cell: row => <span className="admin-keyword-input"><input aria-label={`Từ khóa chính cho ${row.name}`} className="admin-input" disabled={busy || !canWrite(row)} maxLength={80} onChange={event => setDrafts(current => ({ ...current, [row.id]: event.target.value }))} onClick={event => event.stopPropagation()} value={drafts[row.id] ?? ""} />{failures[row.id] ? <small className="admin-keyword-input__error" role="alert">{failures[row.id]}</small> : row.conflictWith ? <small className="admin-keyword-input__warn">Trùng với “{row.conflictWith}”: nên đổi cho khác.</small> : null}</span> },
    { id: "reason", label: "Vì sao", defaultWidth: 300, minWidth: 200, cell: row => <span className="admin-keyword-reason">{row.reason}</span> },
  ];

  return <AdminListPage className="admin-list-manager" variant="dense">
    <AdminCard className="admin-list-manager__card">
      <AdminListHeader actions={<AdminButton disabled={busy} leadingIcon={<RefreshCw aria-hidden="true" size={16} />} onClick={() => window.location.reload()} variant="secondary">Tải lại</AdminButton>} description={rows.length ? `${rows.length} mục chưa có từ khóa chính · ${published} đang hiện trên website` : "Mọi phần mềm, giải pháp và thiết bị đã có từ khóa chính"} headingLevel={1} title="Từ khóa SEO" />
      <AdminNotice tone="info">Đề xuất lấy từ tên, nhóm và danh sách từ khóa mục tiêu bên dưới. Chỉ khi bạn chọn dòng và bấm <strong>Duyệt từ khóa</strong> thì mới lưu vào SEO của mục (có lịch sử sửa). Từ khóa chính chỉ để trợ lý SEO chấm điểm, không hiện trên website và không đổi trạng thái xuất bản.</AdminNotice>
      <AdminBulkBar count={chosen.length} onClear={selection.clear}><AdminButton disabled={busy || !!invalid.length || !!denied.length} leadingIcon={<Check aria-hidden="true" size={16} />} onClick={() => void approve()}>{busy ? "Đang lưu…" : `Duyệt từ khóa (${chosen.length})`}</AdminButton></AdminBulkBar>
      <AdminDataTable columns={columns} emptyMessage="Không còn mục nào thiếu từ khóa chính." getRowId={row => row.id} getRowLabel={row => row.name} onSelectionChange={selection.setSelectedIds} rows={rows} selectedIds={selection.selectedIds} tableId="cms-seo-keywords" />
    </AdminCard>
    <AdminCard>
      <header><div><h2><KeyRound aria-hidden="true" size={16} /> Từ khóa mục tiêu</h2><p>Mỗi cụm nên có đúng một trang đích. Cụm chung (ví dụ “máy in hóa đơn”) để cho trang danh sách hoặc bài viết; trang từng thiết bị nhắm tên + model.</p></div></header>
      <dl className="admin-keyword-targets">{targets.map(group => <div key={group.id}><dt>{group.label}</dt><dd>{group.keywords.join(" · ")}</dd></div>)}</dl>
    </AdminCard>
  </AdminListPage>;
}
