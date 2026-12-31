"use client";

import { Copy, Pencil, RefreshCw, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";

import { landingDomainCheckSchema, landingDomainSchema, landingTunnelService, usesCloudflareDns, type LandingDomainCheck, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime } from "@/lib/local-date-time";
import { AdminButton } from "./ui/admin-button";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminIconButton } from "./ui/admin-icon-button";
import { AdminInput } from "./ui/admin-input";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { landingApi, landingSettingsOf, useLandingAction } from "./use-landing-action";

const checkDomain = async (id: string) => z.object({ check: landingDomainCheckSchema }).parse(await requestAdminJson(landingApi(id, "/domain-check"), "POST", undefined, "Chưa kiểm tra được tên miền.")).check;

type StepState = "done" | "todo" | "unknown";
function StepBadge({ done, state, todo }: { done: string; state: StepState; todo: string }) {
  if (state === "unknown") return <AdminStatusBadge>Chưa kiểm tra</AdminStatusBadge>;
  return state === "done" ? <AdminStatusBadge tone="success">{done}</AdminStatusBadge> : <AdminStatusBadge tone="warning">{todo}</AdminStatusBadge>;
}

/** Ba việc để tên miền chạy qua Cloudflare Tunnel của máy chủ, kèm tình trạng đo được. Làm một lần, sau đó chỉ quản lý nội dung trong CMS. */
function TunnelGuide({ check, domain }: { check: LandingDomainCheck | null; domain: string }) {
  const { show } = useAdminToast();
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); show(`Đã sao chép ${value}.`, "success"); }
    catch { show("Trình duyệt không cho sao chép. Hãy bôi đen rồi sao chép.", "error"); }
  }
  const stateOf = (done: boolean): StepState => !check ? "unknown" : done ? "done" : "todo";
  const onCloudflare = usesCloudflareDns(check?.nameservers ?? []);
  // Chưa về Cloudflare thì bản ghi đang thấy là của nơi quản lý cũ, không phải route của Tunnel.
  const missing = [domain, `www.${domain}`].filter((host) => !onCloudflare || !check?.records.some((record) => record.host === host && record.addresses.length));
  return <>
    <p>Tên miền chạy qua Cloudflare Tunnel có sẵn của máy chủ. Chỉ làm một lần:</p>
    <div className="admin-landing-scroll"><table className="admin-landing-table"><thead><tr><th>Việc cần làm</th><th>Tình trạng</th></tr></thead><tbody>
      <tr>
        <td><strong>1. Chuyển tên miền về Cloudflare</strong><br />Cloudflare (tài khoản đang quản lý tên miền của CMS) → Add a domain → <code>{domain}</code>, gói Free. Xóa bản ghi A, AAAA, CNAME cũ của tên gốc và www. Rồi vào nơi đăng ký tên miền, đổi nameserver sang hai tên Cloudflare đưa.{check?.nameservers.length && !onCloudflare ? <><br />Nameserver hiện tại: <code>{check.nameservers.join(", ")}</code></> : null}</td>
        <td><StepBadge done="Đã chuyển" state={stateOf(onCloudflare)} todo="Chưa chuyển" /></td>
      </tr>
      <tr>
        <td><strong>2. Thêm hai route vào Tunnel</strong><br />Networking → Tunnels → tunnel đang chạy CMS → Routes → Add route → Published application. Domain chọn <code>{domain}</code>; Subdomain một route để trống, một route điền <code>www</code>; Path để trống.<br /><span className="admin-landing-file">Service URL: <code>{landingTunnelService}</code><AdminIconButton aria-label={`Sao chép ${landingTunnelService}`} onClick={() => void copy(landingTunnelService)}><Copy aria-hidden="true" size={14} /></AdminIconButton></span></td>
        <td><StepBadge done="Đã có bản ghi" state={stateOf(!missing.length)} todo={onCloudflare ? `Thiếu ${missing.join(", ")}` : "Chờ bước 1"} /></td>
      </tr>
      <tr>
        <td><strong>3. Chờ chứng chỉ SSL</strong><br />Cloudflare tự cấp. Khi SSL/TLS → Edge Certificates hiện Active, bật Always Use HTTPS ở cùng trang.</td>
        <td><StepBadge done="Đang chạy" state={stateOf(Boolean(check?.ok))} todo="Chưa chạy" /></td>
      </tr>
    </tbody></table></div>
    <p className="admin-landing-note">{check && onCloudflare ? check.https.message : "Đổi nameserver có hiệu lực sau vài phút đến 24 giờ. Tên miền có dùng email thì tạo lại bản ghi MX, TXT ở Cloudflare trước khi đổi."}</p>
  </>;
}

function DomainForm({ onCancel, site }: { onCancel?: () => void; site: LandingSiteDetail }) {
  const { busy, run } = useLandingAction();
  const [domain, setDomain] = useState(site.domain ?? "");
  const { isDirty, markSaved } = useUnsavedChanges(domain, site.domain ?? "");
  const validation = useAdminFormValidation("landing-domain-form", { domain: { label: "Tên miền", message: "Tên miền chưa đúng, ví dụ proevc.vn." } });
  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = z.object({ domain: landingDomainSchema }).safeParse({ domain });
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    await run("save", async () => {
      await requestAdminJson(landingApi(site.id), "PUT", { expectedVersion: site.version, values: { ...landingSettingsOf(site), domain: parsed.data.domain } }, "Không lưu được tên miền.");
      markSaved();
      return parsed.data.domain ? `Đã lưu tên miền ${parsed.data.domain}.` : "Đã bỏ tên miền.";
    });
  }
  return <form className="admin-landing-publish" noValidate onSubmit={save}>
    <AdminFormField error={validation.message("domain")} id="landing-domain-form-domain" label="Tên miền"><AdminInput {...validation.props("domain")} autoCapitalize="off" disabled={Boolean(busy)} inputMode="url" onChange={(event) => setDomain(event.target.value)} placeholder="proevc.vn" value={domain} /></AdminFormField>
    {onCancel ? <AdminButton disabled={Boolean(busy)} onClick={onCancel} variant="secondary">Hủy</AdminButton> : null}
    <AdminButton disabled={Boolean(busy) || !isDirty} leadingIcon={<Save aria-hidden="true" size={16} />} permission="settings.update" type="submit">{busy ? "Đang lưu…" : "Lưu tên miền"}</AdminButton>
  </form>;
}

/** Tên miền của landing: chưa chạy thì tự kiểm tra mỗi lần mở màn và chỉ rõ việc còn thiếu; đã chạy thì chỉ còn một dòng. */
export function LandingDomainPanel({ site }: { site: LandingSiteDetail }) {
  const router = useRouter();
  const { can } = useAdminPermissions();
  const { show } = useAdminToast();
  const { busy, run } = useLandingAction();
  const canEdit = can("settings.update");
  const { domain, domainCheck: check, domainVerified } = site;
  const waiting = Boolean(domain) && !domainVerified;
  const [editing, setEditing] = useState(false);
  const [autoChecking, setAutoChecking] = useState(waiting && canEdit);

  useEffect(() => {
    if (!waiting || !canEdit) return;
    let active = true;
    // Kiểm tra tự động hỏng (mất mạng, DNS không trả lời) thì giữ kết quả cũ; bấm Kiểm tra lại sẽ thấy lý do.
    checkDomain(site.id).then(() => { if (active) router.refresh(); }).catch(() => undefined).finally(() => { if (active) setAutoChecking(false); });
    return () => { active = false; };
  }, [canEdit, router, site.id, waiting]);

  const verify = () => run("check", async () => {
    const result = await checkDomain(site.id);
    if (result.ok) return `${domain} đã chạy đúng landing page này.`;
    show(result.https.message, "warning");
  });
  const checking = autoChecking || busy === "check";
  const state = domainVerified ? "Đang chạy" : checking ? "Đang kiểm tra…" : check ? `Chưa chạy. Kiểm tra lúc ${formatDisplayDateTime(check.checkedAt)}.` : "Chưa kiểm tra lần nào.";

  return <AdminCard>
    <header>
      <div><AdminCardTitle hint="Khách mở tên miền này thấy landing page, không thấy website iOrder. www tự chuyển về tên miền gốc.">Tên miền</AdminCardTitle>{domain ? <p className="admin-landing-file"><strong>{domain}</strong><span>{state}</span></p> : <p>Chưa đặt tên miền.</p>}</div>
      {domain && canEdit && !editing ? <div className="admin-landing-buttons">
        <AdminButton leadingIcon={<Pencil aria-hidden="true" size={16} />} onClick={() => setEditing(true)} variant="secondary">Đổi</AdminButton>
        <AdminButton disabled={checking || Boolean(busy)} leadingIcon={<RefreshCw aria-hidden="true" size={16} />} onClick={() => void verify()} variant="secondary">Kiểm tra lại</AdminButton>
      </div> : null}
    </header>
    {!domain || editing ? <DomainForm onCancel={domain ? () => setEditing(false) : undefined} site={site} /> : waiting ? <TunnelGuide check={check} domain={domain} /> : null}
  </AdminCard>;
}
