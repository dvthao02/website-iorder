"use client";

import { Copy, Pencil, RefreshCw, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";

import { landingDomainCheckSchema, landingDomainSchema, landingTargetSchema, type LandingDomainCheck, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime } from "@/lib/local-date-time";
import { AdminButton } from "./ui/admin-button";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminIconButton } from "./ui/admin-icon-button";
import { AdminInput } from "./ui/admin-input";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { landingApi, landingSettingsOf, useLandingAction } from "./use-landing-action";

type Target = LandingDomainCheck["target"];

/** Bản ghi cần tạo cho tên miền: tên gốc và www cùng trỏ về nơi website iOrder đang chạy. */
export function landingDnsRecords(domain: string, addresses: readonly string[]) {
  return ["@", "www"].flatMap((host) => addresses.map((address) => ({ host, name: host === "@" ? domain : `www.${domain}`, type: address.includes(":") ? "AAAA" : "A", value: address })));
}

const checkDomain = async (id: string) => z.object({ check: landingDomainCheckSchema }).parse(await requestAdminJson(landingApi(id, "/domain-check"), "POST", undefined, "Chưa kiểm tra được tên miền.")).check;

function DnsRecordBadge({ check, name }: { check: LandingDomainCheck | null; name: string }) {
  const record = check?.records.find((item) => item.host === name);
  if (!check || !record) return <AdminStatusBadge>Chưa kiểm tra</AdminStatusBadge>;
  if (!record.addresses.length) return <AdminStatusBadge tone="warning">Chưa có bản ghi</AdminStatusBadge>;
  if (record.matches) return <AdminStatusBadge tone="success">Trỏ đúng</AdminStatusBadge>;
  return check.ok ? <AdminStatusBadge tone="success">Đi qua proxy</AdminStatusBadge> : <AdminStatusBadge tone="warning">Đang trỏ {record.addresses.join(", ")}</AdminStatusBadge>;
}

/** Việc phải làm ở nơi quản lý tên miền, kèm tình trạng đo được của từng bản ghi. */
function DnsGuide({ check, domain, target, targetFailed }: { check: LandingDomainCheck | null; domain: string; target: Target | null; targetFailed: boolean }) {
  const { show } = useAdminToast();
  const records = target ? landingDnsRecords(domain, target.addresses) : [];
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); show(`Đã sao chép ${value}.`, "success"); }
    catch { show("Trình duyệt không cho sao chép. Hãy bôi đen rồi sao chép.", "error"); }
  }
  if (!records.length) return target || targetFailed ? <AdminNotice tone="warning">Chưa tra được địa chỉ máy chủ của website iOrder. Kiểm tra “Địa chỉ website” ở Tên miền &amp; SEO, hoặc hỏi người quản trị máy chủ.</AdminNotice> : <p>Đang tra địa chỉ máy chủ…</p>;
  const dnsReady = check?.records.every((record) => record.matches) ?? false;
  return <>
    <p>Tạo các bản ghi sau ở trang quản lý tên miền{check?.nameservers.length ? <> (<code>{check.nameservers.join(", ")}</code>)</> : null}:</p>
    <div className="admin-landing-scroll"><table className="admin-landing-table"><thead><tr><th>Loại</th><th>Tên</th><th>Giá trị</th><th>Tình trạng</th></tr></thead><tbody>{records.map((record) => <tr key={`${record.name}-${record.value}`}>
      <td>{record.type}</td><td><code>{record.host}</code></td>
      <td><span className="admin-landing-file"><code>{record.value}</code><AdminIconButton aria-label={`Sao chép ${record.value}`} onClick={() => void copy(record.value)}><Copy aria-hidden="true" size={14} /></AdminIconButton></span></td>
      <td><DnsRecordBadge check={check} name={record.name} /></td>
    </tr>)}</tbody></table></div>
    <p className="admin-landing-note">{dnsReady && check ? `${check.https.message} Nhờ người quản trị máy chủ thêm ${domain} và www.${domain} rồi cấp SSL.` : "Bản ghi mới có hiệu lực sau vài phút đến 24 giờ. Người quản trị máy chủ cũng cần thêm tên miền này và cấp SSL."}</p>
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
  const [target, setTarget] = useState<Target | null>(check?.target.addresses.length ? check.target : null);
  const [targetFailed, setTargetFailed] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    let active = true;
    requestAdminJson(landingApi(site.id, "/domain-check"), "GET", undefined, "Chưa tra được địa chỉ máy chủ.", { cache: "no-store" })
      .then((payload) => { if (active) setTarget(landingTargetSchema.parse(payload).target); })
      .catch(() => { if (active) setTargetFailed(true); });
    // Kiểm tra tự động hỏng (mất mạng, DNS không trả lời) thì giữ kết quả cũ; bấm Kiểm tra lại sẽ thấy lý do.
    if (canEdit) checkDomain(site.id).then(() => { if (active) router.refresh(); }).catch(() => undefined).finally(() => { if (active) setAutoChecking(false); });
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
    {!domain || editing ? <DomainForm onCancel={domain ? () => setEditing(false) : undefined} site={site} /> : waiting ? <DnsGuide check={check} domain={domain} target={target} targetFailed={targetFailed} /> : null}
  </AdminCard>;
}
