"use client";

import { ArrowRight, DatabaseBackup, Ellipsis, Power, PowerOff, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type MouseEvent } from "react";

import { AdminApiError, requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime } from "@/lib/local-date-time";
import { useAdminClientReady } from "./ui/use-admin-client-ready";
import { branchSiteDeleteResultSchema, branchSiteStatusLabels, type BranchSiteStatus, type BranchSiteSummary } from "@iorder/shared/server/settings/branch-sites.contract";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { z } from "zod";
import { branchSiteNavigationList } from "./admin-navigation";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { useAdminToast } from "./ui/admin-feedback";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminPopover } from "./ui/admin-popover";
import { AdminTypedConfirmDialog } from "./ui/admin-typed-confirm-dialog";
import { WebsiteLinkButton } from "./website-link-button";

const statusResponseSchema = z.object({ version: expectedVersionSchema });
const deleteResponseSchema = z.object({ result: branchSiteDeleteResultSchema });
const statusTone: Record<BranchSiteStatus, string> = { active: "success", disabled: "warning", deleted: "neutral" };

/**
 * CMS › Website nhánh (nút “+” cạnh nhóm trên thanh bên): mỗi nhánh một thẻ có trạng thái, số liệu và thao tác.
 * - Bật/Tắt (settings.update): tắt thì khách không xem được nhánh, dữ liệu giữ nguyên.
 * - Xóa hẳn (chỉ Super Admin, nhánh phải đang tắt): gõ xác nhận; nội dung vào thùng rác, URL cũ chuyển 301 về trang chủ.
 * - Nhánh đã xóa: tạo lại thành nhánh trống, hoặc (Super Admin, nhánh tạo ở CMS) gỡ hẳn khỏi danh sách.
 */
export function BranchSitesManager({ initialVersion, lastBackupAt, sites }: { initialVersion: number; lastBackupAt: string | null; sites: BranchSiteSummary[] }) {
  const router = useRouter();
  const { show } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const { can, canOpenPath, isSuperAdmin } = useAdminPermissions();
  const [version, setVersion] = useState(initialVersion);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<BranchSiteSummary | null>(null);
  const canUpdate = can("settings.update");

  function report(error: unknown, fallback: string) {
    show(error instanceof AdminApiError ? error.message : fallback, "error");
    // Người khác vừa đổi trạng thái (409): tải lại để thấy trạng thái và phiên bản mới.
    if (error instanceof AdminApiError && error.status === 409) router.refresh();
  }

  async function changeStatus(site: BranchSiteSummary, status: "active" | "disabled") {
    if (status === "disabled") {
      const accepted = await confirm({
        title: `Tắt ${site.name}?`,
        message: `Khách mở ${site.path} và các trang con sẽ được đưa về trang chủ iOrder.vn; trang và sản phẩm của nhánh bị bỏ khỏi sitemap. Nội dung giữ nguyên, bạn vẫn sửa được và bật lại bất cứ lúc nào.`,
        confirmLabel: "Tắt website",
      });
      if (!accepted) return;
    }
    setBusy(site.id);
    try {
      const saved = statusResponseSchema.parse(await requestAdminJson(`/api/v1/admin/branch-sites/${site.id}`, "PUT", { status, expectedVersion: version }, "Không thể đổi trạng thái website nhánh."));
      setVersion(saved.version);
      show(status === "disabled" ? `Đã tắt ${site.name}.` : site.status === "deleted" ? `Đã tạo lại ${site.name} (nhánh trống).` : `Đã bật ${site.name}.`, "success");
      router.refresh();
    } catch (error) {
      report(error, "Không thể đổi trạng thái website nhánh.");
    } finally {
      setBusy(null);
    }
  }

  async function removeSite(site: BranchSiteSummary) {
    const accepted = await confirm({
      title: `Gỡ ${site.name} khỏi danh sách?`,
      message: `Thẻ ${site.name} biến khỏi màn này và không tạo lại được nữa. Đường dẫn cũ ${site.path}… vẫn chuyển 301 về trang chủ (sửa hoặc xóa ở Chuyển hướng URL); mã ${site.id} không dùng lại được cho nhánh mới.`,
      confirmLabel: "Gỡ khỏi danh sách",
      tone: "danger",
    });
    if (!accepted) return;
    setBusy(site.id);
    try {
      statusResponseSchema.parse(await requestAdminJson(`/api/v1/admin/branch-sites/${site.id}`, "DELETE", { confirm: site.id, expectedVersion: version, mode: "list" }, "Không thể gỡ website nhánh khỏi danh sách."));
      show(`Đã gỡ ${site.name} khỏi danh sách.`, "success");
      router.refresh();
    } catch (error) {
      report(error, "Không thể gỡ website nhánh khỏi danh sách.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteSite(site: BranchSiteSummary) {
    setBusy(site.id);
    try {
      const { result } = deleteResponseSchema.parse(await requestAdminJson(`/api/v1/admin/branch-sites/${site.id}`, "DELETE", { confirm: site.id, expectedVersion: version }, "Không thể xóa website nhánh."));
      setDeleting(null);
      show(`Đã xóa ${site.name}: ${result.pages} trang, ${result.products} sản phẩm, ${result.menuItems} mục menu; ${result.redirects} đường dẫn chuyển về trang chủ${result.links ? `, đổi ${result.links} liên kết nội bộ` : ""}.`, "success");
      router.refresh();
    } catch (error) {
      report(error, "Không thể xóa website nhánh.");
    } finally {
      setBusy(null);
    }
  }

  return <>
    {sites.map((site) => <BranchSiteCard canOpenPath={canOpenPath} canUpdate={canUpdate} isSuperAdmin={isSuperAdmin} key={site.id} onDelete={() => setDeleting(site)} onRemove={() => void removeSite(site)} onStatus={(status) => void changeStatus(site, status)} pending={busy === site.id} site={site} />)}
    {deleting ? <AdminTypedConfirmDialog busy={busy === deleting.id} confirmLabel="Xóa hẳn" onClose={() => setDeleting(null)} onConfirm={() => void deleteSite(deleting)} title={`Xóa hẳn ${deleting.name}?`} word={`xóa ${deleting.id}`}>
      <p>Sẽ xóa {deleting.pages.total} trang, {deleting.products.total} sản phẩm, {deleting.groups} danh mục sản phẩm, {deleting.menuItems} mục menu và khung (logo, liên hệ) của {deleting.name}. Trang và sản phẩm vào thùng rác cho tới lần dọn thùng rác; ảnh trong Thư viện giữ nguyên.</p>
      <p>Mọi đường dẫn {deleting.path}… đã xuất bản sẽ chuyển 301 về trang chủ iOrder.vn để không mất khách từ Google.</p>
      <p className="admin-branch-card__backup"><DatabaseBackup aria-hidden="true" size={16} /><span>{lastBackupAt
        ? <>Bản sao lưu gần nhất: {formatDisplayDateTime(lastBackupAt)}. </>
        : <>Chưa có bản sao lưu nào. </>}
        <Link href="/admin/backup" target="_blank">Sao lưu ngay</Link> trước khi xóa để lấy lại được khi cần.</span></p>
    </AdminTypedConfirmDialog> : null}
  </>;
}

// Máy chủ chạy giờ UTC, trình duyệt theo giờ máy người dùng: ngày giờ chỉ hiện sau khi hydrate để không lệch chữ giữa hai bên.
function useDateText() {
  const ready = useAdminClientReady();
  return (value: string | null | undefined) => ready ? formatDisplayDateTime(value) : "…";
}

type CardProps = {
  site: BranchSiteSummary;
  pending: boolean;
  canUpdate: boolean;
  isSuperAdmin: boolean;
  canOpenPath: (href: string) => boolean;
  onStatus: (status: "active" | "disabled") => void;
  onDelete: () => void;
  onRemove: () => void;
};

// Thẻ một nhánh: tên, đường dẫn, trạng thái và nút mở. Bật/tắt, xóa hẳn là việc hiếm nên nằm trong menu “⋯”;
// các phần của nhánh (trang, sản phẩm, giao diện…) đã có trên thanh bên và trong màn Quản lý.
function BranchSiteCard({ canOpenPath, canUpdate, isSuperAdmin, onDelete, onRemove, onStatus, pending, site }: CardProps) {
  const dateText = useDateText();
  const meta = branchSiteNavigationList().find((candidate) => candidate.id === site.id);
  const Icon = meta?.icon;
  const deleted = site.status === "deleted";
  const summary = deleted
    ? `Đã xóa${site.changedAt ? ` lúc ${dateText(site.changedAt)}` : ""}. Các đường dẫn cũ đang chuyển 301 về trang chủ (xem ở Chuyển hướng URL).`
    : meta?.description;
  return <AdminCard aria-labelledby={`branch-${site.id}-title`} className={deleted ? "admin-branch-card admin-branch-card--deleted" : "admin-branch-card"}>
    <div className="admin-branch-card__head">
      <span aria-hidden="true" className="admin-branch-card__logo">{Icon ? <Icon size={22} /> : null}</span>
      <div className="admin-branch-card__title">
        <h2 id={`branch-${site.id}-title`}>{site.name}<code className="admin-hub-row__path">{site.path}</code><span className={`admin-status-badge admin-status-badge--${statusTone[site.status]}`}>{branchSiteStatusLabels[site.status]}</span></h2>
        <p>{summary}</p>
      </div>
      <div className="admin-branch-card__actions">
        {site.status === "active" ? <WebsiteLinkButton path={site.path}>Xem website</WebsiteLinkButton> : null}
        {!deleted && meta && canOpenPath(meta.href) ? <AdminButton href={meta.href} leadingIcon={<ArrowRight aria-hidden="true" size={16} />}>Quản lý</AdminButton> : null}
        {deleted ? <DeletedBranchActions canUpdate={canUpdate} isSuperAdmin={isSuperAdmin} onRemove={onRemove} onStatus={onStatus} pending={pending} site={site} /> : null}
        {!deleted && ((canUpdate && site.status === "active") || isSuperAdmin) ? <BranchSiteMenu canUpdate={canUpdate} isSuperAdmin={isSuperAdmin} onDelete={onDelete} onStatus={onStatus} pending={pending} site={site} /> : null}
      </div>
    </div>
    {site.status === "disabled" ? <div className="admin-branch-card__off">
      <p>Website nhánh đang tắt: khách mở {site.path} được đưa về trang chủ. Bạn vẫn sửa và xem trước được.</p>
      {canUpdate ? <AdminButton disabled={pending} leadingIcon={<Power aria-hidden="true" size={16} />} onClick={() => onStatus("active")} size="sm">Bật lại website</AdminButton> : null}
    </div> : null}
  </AdminCard>;
}

// Nhánh đã xóa: tạo lại thành nhánh trống, hoặc gỡ hẳn khỏi danh sách (Super Admin, chỉ nhánh tạo ở CMS).
function DeletedBranchActions({ canUpdate, isSuperAdmin, onRemove, onStatus, pending, site }: Pick<CardProps, "canUpdate" | "isSuperAdmin" | "onRemove" | "onStatus" | "pending" | "site">) {
  return <>
    {isSuperAdmin && !site.builtIn ? <AdminButton disabled={pending} leadingIcon={<Trash2 aria-hidden="true" size={16} />} onClick={onRemove} variant="secondary">Gỡ khỏi danh sách</AdminButton> : null}
    {canUpdate ? <AdminButton disabled={pending} leadingIcon={<RotateCcw aria-hidden="true" size={16} />} onClick={() => onStatus("active")}>Tạo lại nhánh trống</AdminButton> : null}
  </>;
}

function BranchSiteMenu({ canUpdate, isSuperAdmin, onDelete, onStatus, pending, site }: Pick<CardProps, "canUpdate" | "isSuperAdmin" | "onDelete" | "onStatus" | "pending" | "site">) {
  const active = site.status === "active";
  function run(event: MouseEvent<HTMLButtonElement>, action: () => void) {
    event.currentTarget.closest("details")?.removeAttribute("open");
    action();
  }
  return <AdminPopover className="admin-branch-menu" label={`Thao tác khác với ${site.name}`} trigger={<span className="admin-button admin-button--secondary"><Ellipsis aria-hidden="true" size={16} /></span>}>
    <div className="admin-header-popover admin-header-popover--menu">
      {canUpdate && active ? <button className="admin-bulk-menu__item" disabled={pending} onClick={(event) => run(event, () => onStatus("disabled"))} type="button">
        <span aria-hidden="true" className="admin-bulk-menu__icon"><PowerOff /></span>
        <span>Tắt website<small>Ẩn tạm, nội dung giữ nguyên</small></span>
      </button> : null}
      {isSuperAdmin ? <button className="admin-bulk-menu__item admin-bulk-menu__item--danger" disabled={active || pending} onClick={(event) => run(event, onDelete)} type="button">
        <span aria-hidden="true" className="admin-bulk-menu__icon"><Trash2 /></span>
        <span>Xóa hẳn…<small>{active ? "Tắt website trước mới xóa được" : "Không hoàn tác được trong CMS"}</small></span>
      </button> : null}
    </div>
  </AdminPopover>;
}
