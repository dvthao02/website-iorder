"use client";

import { BarChart3, Copy, Pencil, Plus, QrCode, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { smartQrPublicPath, type SmartQr } from "@iorder/shared/server/smart-qr/smart-qr.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDateTime, numberFormat } from "@/lib/analytics-format";

import { useCopySmartQrLink } from "./smart-qr-preview";
import { smartQrEditHref, smartQrListHref, smartQrStatsHref } from "./smart-qr-tabs";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminEmptyState } from "./ui/admin-empty-state";
import { AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterBar } from "./ui/admin-filter-bar";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminPagination } from "./ui/admin-pagination";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSearchField } from "./ui/admin-search-field";
import { useClientPagination } from "./ui/use-client-pagination";

type StatusFilter = "all" | "enabled" | "disabled";
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** Mỗi loại thiết bị đi đâu; loại chưa có link riêng thì nói rõ là dùng URL mặc định. */
function Destinations({ code }: { code: SmartQr }) {
  const line = (label: string, url: string | null) => <span title={url ?? code.defaultUrl}><b>{label}</b> {url ? hostOf(url) : "URL mặc định"}</span>;
  return <span className="admin-smart-qr__targets">{line("Android", code.androidUrl)}{line("iOS", code.iosUrl)}{line("Khác", code.defaultUrl)}</span>;
}

export function SmartQrManager({ codes }: { codes: SmartQr[] }) {
  const router = useRouter();
  const { can } = useAdminPermissions();
  const { confirm } = useAdminConfirm();
  const { show } = useAdminToast();
  const copy = useCopySmartQrLink();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const pending = useRef(false);

  const visible = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase("vi");
    return codes.filter((code) => (status === "all" || code.isEnabled === (status === "enabled"))
      && (!keyword || [code.name, smartQrPublicPath(code.slug), code.androidUrl, code.iosUrl, code.defaultUrl].join(" ").toLocaleLowerCase("vi").includes(keyword)));
  }, [codes, query, status]);
  const paged = useClientPagination(visible, `${query.trim()}|${status}`);
  const clearFilters = () => { setQuery(""); setStatus("all"); };
  const chips = [
    ...(query.trim() ? [{ key: "query", label: `Từ khóa: “${query.trim()}”`, onRemove: () => setQuery("") }] : []),
    ...(status !== "all" ? [{ key: "status", label: `Trạng thái: ${status === "enabled" ? "Đang bật" : "Đang tắt"}`, onRemove: () => setStatus("all") }] : []),
  ];

  async function remove(code: SmartQr) {
    if (pending.current) return;
    const advice = code.isEnabled ? " Nếu chỉ muốn ngừng dùng, hãy mở mã và tắt “Cho phép quét” để còn bật lại được." : "";
    if (!await confirm({ title: `Xóa mã QR “${code.name}”?`, message: `Mọi mã đã in mang địa chỉ ${smartQrPublicPath(code.slug)} sẽ không mở được nữa và ${numberFormat.format(code.scans)} lượt quét bị xóa theo. Thao tác không thể hoàn tác.${advice}`, confirmLabel: "Xóa mã QR", tone: "danger" })) return;
    pending.current = true;
    setDeleting(code.id);
    try {
      await requestAdminJson(`/api/v1/admin/smart-qr/${code.id}?expectedVersion=${code.version}`, "DELETE", undefined, "Không xóa được mã QR.");
      show("Đã xóa mã QR.", "success");
      router.refresh();
    } catch (error) { show(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error"); }
    finally { pending.current = false; setDeleting(null); }
  }

  const columns: AdminDataTableColumn<SmartQr>[] = [
    { id: "name", label: "Mã QR", defaultWidth: 260, minWidth: 180, sortValue: (code) => code.name, cell: (code) => <Link className="admin-list-manager__identity" href={smartQrEditHref(code.id)}><strong>{code.name}</strong><small>{smartQrPublicPath(code.slug)}</small></Link> },
    { id: "targets", label: "Link đích", defaultWidth: 270, minWidth: 200, cell: (code) => <Destinations code={code} /> },
    { id: "scans", label: "Lượt quét", defaultWidth: 120, minWidth: 100, align: "right", sortFirst: "desc", sortValue: (code) => code.scans, cell: (code) => <Link className="admin-smart-qr__scans" href={smartQrStatsHref(code.id)}>{numberFormat.format(code.scans)}</Link> },
    { id: "status", label: "Trạng thái", defaultWidth: 130, minWidth: 110, sortValue: (code) => (code.isEnabled ? 0 : 1), cell: (code) => <AdminStatusBadge tone={code.isEnabled ? "success" : "neutral"}>{code.isEnabled ? "Đang bật" : "Đang tắt"}</AdminStatusBadge> },
    { id: "updated", label: "Cập nhật", defaultWidth: 160, minWidth: 130, sortValue: (code) => code.updatedAt, cell: (code) => formatDateTime(code.updatedAt) },
    { id: "actions", label: "Thao tác", defaultWidth: 176, minWidth: 170, align: "right", cell: (code) => <span className="admin-content-actions">
      <button aria-label={`Sao chép link ${code.name}`} className="admin-content-actions__button" onClick={() => void copy(code.slug)} title="Sao chép link" type="button"><Copy aria-hidden="true" size={16} /></button>
      <Link aria-label={`Thống kê ${code.name}`} className="admin-content-actions__button" href={smartQrStatsHref(code.id)} title="Thống kê"><BarChart3 aria-hidden="true" size={16} /></Link>
      <Link aria-label={`Sửa ${code.name}`} className="admin-content-actions__button admin-content-actions__edit" href={smartQrEditHref(code.id)} title="Sửa"><Pencil aria-hidden="true" size={16} /></Link>
      {can("smart_qr.delete") ? <button aria-label={`Xóa ${code.name}`} className="admin-content-actions__button admin-content-actions__delete" disabled={deleting !== null} onClick={() => void remove(code)} title="Xóa" type="button"><Trash2 aria-hidden="true" size={16} /></button> : null}
    </span> },
  ];

  const createButton = <AdminButton hideWithoutPermission href={`${smartQrListHref}/new`} leadingIcon={<Plus aria-hidden="true" size={16} />} permission="smart_qr.create">Tạo mã QR</AdminButton>;
  return <AdminListPage className="admin-list-manager" variant="dense">
    <AdminCard className="admin-list-manager__card">
      <AdminListHeader actions={codes.length ? createButton : undefined} description={`${codes.length} mã QR · ${codes.filter((code) => code.isEnabled).length} đang bật`} title="Smart QR" />
      {codes.length ? <>
        <AdminFilterBar chips={chips} onClearAll={clearFilters} onSubmit={(event) => event.preventDefault()} search={<AdminSearchField id="smart-qr-search" label="Tìm mã QR" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tên, đường dẫn hoặc link đích" value={query} />}><select aria-label="Lọc trạng thái" onChange={(event) => setStatus(event.target.value as StatusFilter)} value={status}><option value="all">Tất cả trạng thái</option><option value="enabled">Đang bật</option><option value="disabled">Đang tắt</option></select></AdminFilterBar>
        <AdminDataTable columns={columns} emptyAction={<AdminButton onClick={clearFilters} variant="secondary">Xóa bộ lọc</AdminButton>} emptyMessage="Không có mã QR phù hợp với bộ lọc." getRowId={(code) => code.id} getRowLabel={(code) => code.name} onSettingsOpenChange={setSettingsOpen} rows={paged.rows} settingsOpen={settingsOpen} tableId="cms-smart-qr" />
        <AdminPagination label="Phân trang mã QR" unit="mã QR" {...paged.pagination} />
      </> : <AdminEmptyState action={createButton} description="Một mã QR mở đúng Google Play, App Store hoặc trang web theo thiết bị người quét. Đổi link lúc nào cũng được mà không phải in lại mã." icon={<QrCode aria-hidden="true" size={22} />} title="Chưa có mã QR nào" />}
    </AdminCard>
  </AdminListPage>;
}
