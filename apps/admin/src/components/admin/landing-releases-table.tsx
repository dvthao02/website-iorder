"use client";

import { History } from "lucide-react";

import type { LandingRelease, LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime } from "@/lib/local-date-time";
import { formatBytes } from "./system-status-panel";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminStatusBadge } from "./ui/admin-feedback";
import { landingApi, useLandingAction } from "./use-landing-action";

/** Các bản đã đưa lên mạng; quay lại bản nào thì khách thấy bản đó ngay và bản nháp cũng về bản đó. */
export function LandingReleasesTable({ site }: { site: LandingSiteDetail }) {
  const { confirm } = useAdminConfirm();
  const { busy, run } = useLandingAction();
  async function goBack(release: LandingRelease) {
    const lost = site.hasDraftChanges ? " Thay đổi chưa đưa lên mạng sẽ mất." : "";
    if (!await confirm({ title: `Quay lại bản ${release.number}?`, message: `Khách thấy bản này ngay. Các bản khác vẫn được giữ.${lost}`, confirmLabel: "Quay lại bản này", ...(lost ? { tone: "danger" as const } : {}) })) return;
    await run("activate", async () => { await requestAdminJson(landingApi(site.id, "/releases"), "POST", { action: "activate", expectedVersion: site.version, number: release.number }, "Không đổi được phiên bản."); return `Đang chạy bản ${release.number}.`; });
  }
  const columns: AdminDataTableColumn<LandingRelease>[] = [
    { id: "number", label: "Phiên bản", defaultWidth: 170, minWidth: 140, cell: (release) => <span className="admin-landing-file"><strong>Bản {release.number}</strong>{release.number === site.liveReleaseNumber ? <AdminStatusBadge tone="success">Đang chạy</AdminStatusBadge> : null}</span> },
    { id: "note", label: "Nguồn", defaultWidth: 240, minWidth: 140, cell: (release) => release.note || "—" },
    { id: "files", label: "Tệp", defaultWidth: 150, minWidth: 120, cell: (release) => `${release.fileCount.toLocaleString("vi-VN")} tệp, ${formatBytes(release.totalBytes)}` },
    { id: "created", label: "Đưa lên lúc", defaultWidth: 230, minWidth: 160, cell: (release) => `${formatDisplayDateTime(release.createdAt)}${release.createdByName ? `, ${release.createdByName}` : ""}` },
    { id: "restore", label: "Thao tác", defaultWidth: 180, minWidth: 170, cell: (release) => release.number === site.liveReleaseNumber ? null : <AdminButton disabled={Boolean(busy)} leadingIcon={<History aria-hidden="true" size={14} />} onClick={() => void goBack(release)} permission="settings.update" size="sm" variant="secondary">Quay lại bản này</AdminButton> },
  ];
  return <AdminDataTable columns={columns} emptyMessage="Chưa có phiên bản nào." getRowId={(release) => String(release.number)} getRowLabel={(release) => `Bản ${release.number}`} rows={site.releases} showSettingsButton={false} tableId="landing-releases" />;
}
