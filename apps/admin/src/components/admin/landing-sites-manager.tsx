"use client";

import { Rocket } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { landingCreateSchema, landingSiteDetailSchema, type LandingSiteSummary } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime } from "@/lib/local-date-time";
import { landingAdminHref } from "./admin-navigation";
import { AdminButton } from "./ui/admin-button";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminStatusBadge } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useLandingAction } from "./use-landing-action";

/** Trạng thái khách thấy của một landing page. */
export function LandingStatusBadge({ site }: { site: Pick<LandingSiteSummary, "isEnabled" | "domainVerified" | "liveReleaseNumber"> }) {
  if (site.liveReleaseNumber === null) return <AdminStatusBadge>Chưa đưa lên mạng</AdminStatusBadge>;
  if (!site.isEnabled) return <AdminStatusBadge>Đang tắt</AdminStatusBadge>;
  return site.domainVerified ? <AdminStatusBadge tone="success">Đang chạy</AdminStatusBadge> : <AdminStatusBadge tone="warning">Chờ trỏ tên miền</AdminStatusBadge>;
}

const slugOf = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const columns: AdminDataTableColumn<LandingSiteSummary>[] = [
  { id: "name", label: "Landing page", defaultWidth: 240, minWidth: 180, sortValue: (site) => site.name, cell: (site) => <strong>{site.name}</strong> },
  { id: "domain", label: "Tên miền", defaultWidth: 220, minWidth: 160, sortValue: (site) => site.domain, cell: (site) => site.domain ?? "Chưa đặt" },
  { id: "status", label: "Trạng thái", defaultWidth: 170, minWidth: 140, cell: (site) => <LandingStatusBadge site={site} /> },
  { id: "release", label: "Phiên bản đang chạy", defaultWidth: 180, minWidth: 140, cell: (site) => site.liveReleaseNumber === null ? "—" : `Bản ${site.liveReleaseNumber}${site.hasDraftChanges ? " (bản nháp đã đổi)" : ""}` },
  { id: "updated", label: "Cập nhật", defaultWidth: 170, minWidth: 140, sortFirst: "desc", sortValue: (site) => site.updatedAt, cell: (site) => formatDisplayDateTime(site.updatedAt) },
];

export function LandingSitesManager({ canCreate, sites }: { canCreate: boolean; sites: LandingSiteSummary[] }) {
  const router = useRouter();
  const { busy, run } = useLandingAction();
  const [form, setForm] = useState({ name: "", domain: "" });
  const validation = useAdminFormValidation("landing", {
    name: { label: "Tên landing page", message: "Nhập tên landing page, tối đa 120 ký tự." },
    code: { label: "Tên landing page", message: "Tên cần có ít nhất 2 chữ cái hoặc chữ số." },
    domain: { label: "Tên miền riêng", message: "Tên miền chưa đúng, ví dụ proevc.vn." },
  });

  async function create(event: FormEvent) {
    event.preventDefault();
    // Mã trong địa chỉ CMS sinh từ tên; trùng với landing khác thì máy chủ báo.
    const values = { ...form, code: slugOf(form.name) };
    const parsed = landingCreateSchema.safeParse(values);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    await run("create", async () => {
      const payload = await requestAdminJson("/api/v1/admin/landing-sites", "POST", values, "Không tạo được landing page.");
      const site = landingSiteDetailSchema.parse((payload as { site?: unknown }).site);
      router.push(landingAdminHref(site.code));
      return `Đã tạo landing page ${site.name}. Tải gói .zip lên để bắt đầu.`;
    });
  }

  return <>
    <AdminCard>
      <header><div><AdminCardTitle hint="Mỗi landing page là một website tĩnh riêng (HTML, CSS, JS) chạy trên tên miền của nó.">Các landing page</AdminCardTitle></div></header>
      <AdminDataTable columns={columns} emptyMessage="Chưa có landing page nào." getRowId={(site) => site.id} getRowLabel={(site) => site.name} onRowClick={(site) => router.push(landingAdminHref(site.code))} rows={sites} tableId="landing-sites" />
    </AdminCard>
    {canCreate ? <AdminCard>
      <header><AdminCardTitle>Thêm landing page</AdminCardTitle></header>
      <form noValidate onSubmit={create}>
        {validation.summary}
        <div className="admin-form-grid">
          <AdminFormField error={validation.message("name") ?? validation.message("code")} id="landing-name" label="Tên landing page"><AdminInput {...validation.props("name")} maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="ProEVC" value={form.name} /></AdminFormField>
          <AdminFormField error={validation.message("domain")} hint="Có thể để trống rồi đặt sau." id="landing-domain" label="Tên miền riêng"><AdminInput {...validation.props("domain")} inputMode="url" onChange={(event) => setForm({ ...form, domain: event.target.value })} placeholder="proevc.vn" value={form.domain} /></AdminFormField>
        </div>
        <div className="admin-landing-actions"><AdminButton disabled={Boolean(busy)} leadingIcon={<Rocket aria-hidden="true" size={16} />} permission="settings.update" type="submit">{busy ? "Đang tạo…" : "Tạo landing page"}</AdminButton></div>
      </form>
    </AdminCard> : null}
  </>;
}
