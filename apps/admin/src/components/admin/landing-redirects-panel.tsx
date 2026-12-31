"use client";

import { Plus, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ZodIssue } from "zod";

import { landingRuleProblem, landingSettingsSchema, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminCardTitle } from "./ui/admin-card";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminIconButton } from "./ui/admin-icon-button";
import { AdminInput } from "./ui/admin-input";
import { AdminSelect } from "./ui/admin-select";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { LandingSection } from "./landing-section";
import { landingApi, landingSettingsOf, useLandingAction } from "./use-landing-action";
import { usePublicSiteUrl } from "./website-origin-context";

/** Hai chiều: đường dẫn trên iorder.vn mở sang landing, và đường dẫn trên landing chuyển về iorder.vn hoặc nơi khác. */
export function LandingRedirectsPanel({ site }: { site: LandingSiteDetail }) {
  const { can } = useAdminPermissions();
  const { show } = useAdminToast();
  const { busy, run } = useLandingAction();
  const publicUrl = usePublicSiteUrl();
  const [form, setForm] = useState({ entryPaths: site.entryPaths, redirectRules: site.redirectRules });
  const [issues, setIssues] = useState<readonly ZodIssue[]>([]);
  const { isDirty, markSaved } = useUnsavedChanges(form, { entryPaths: site.entryPaths, redirectRules: site.redirectRules });
  const disabled = Boolean(busy) || !can("settings.update");
  const iorder = publicUrl("/").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const landing = site.domain ?? "landing page";
  const change = (next: Partial<typeof form>) => { setForm((current) => ({ ...current, ...next })); setIssues([]); };
  const setRule = (index: number, value: Partial<(typeof form.redirectRules)[number]>) => change({ redirectRules: form.redirectRules.map((rule, at) => at === index ? { ...rule, ...value } : rule) });
  const errorOf = (...path: Array<string | number>) => issues.find((issue) => issue.path.join(".") === path.join("."))?.message;
  const field = (...path: Array<string | number>) => ({ "aria-invalid": errorOf(...path) ? true : undefined, "aria-describedby": errorOf(...path) ? `landing-${path.join("-")}` : undefined, disabled });
  const errorText = (...path: Array<string | number>) => errorOf(...path) ? <span className="admin-form-error" id={`landing-${path.join("-")}`}>{errorOf(...path)}</span> : null;

  async function save() {
    const parsed = landingSettingsSchema.safeParse({ ...landingSettingsOf(site), ...form });
    if (!parsed.success) { setIssues(parsed.error.issues); show("Có dòng chuyển hướng chưa đúng. Xem ghi chú đỏ bên dưới từng ô.", "error"); return; }
    const problem = landingRuleProblem(parsed.data.redirectRules, parsed.data.entryPaths, parsed.data.domain);
    if (problem) { show(problem, "error"); return; }
    await run("save", async () => { await requestAdminJson(landingApi(site.id), "PUT", { expectedVersion: site.version, values: parsed.data }, "Không lưu được chuyển hướng."); markSaved(); return "Đã lưu chuyển hướng."; });
  }

  const isRunning = site.domainVerified && site.isEnabled && site.liveReleaseNumber !== null;
  return <LandingSection description={site.entryPaths.length ? `${iorder}${site.entryPaths.join(`, ${iorder}`)} mở sang ${landing}` : `Đưa khách qua lại giữa ${iorder} và ${landing}`} id="landing-redirects" title={`Chuyển hướng với ${iorder}`}>
    <section className="admin-landing-block">
      <header><div><AdminCardTitle as="h3" hint="Phần sau đường dẫn được giữ lại: /proevc/bang-gia mở /bang-gia trên landing.">{`Từ ${iorder} sang ${landing}`}</AdminCardTitle><p>{isRunning ? "Khách mở các đường dẫn này trên website iOrder sẽ được đưa sang landing page." : `Bắt đầu chạy khi ${landing} mở được.`}</p></div>
        <AdminButton disabled={disabled || form.entryPaths.length >= 10} leadingIcon={<Plus aria-hidden="true" size={14} />} onClick={() => change({ entryPaths: [...form.entryPaths, ""] })} size="sm" variant="secondary">Thêm đường dẫn</AdminButton></header>
      {form.entryPaths.length ? <ul className="admin-landing-rows">{form.entryPaths.map((path, index) => <li className="admin-landing-row" key={index}>
        <span className="admin-landing-row__prefix">{iorder}</span>
        <div><AdminInput {...field("entryPaths", index)} aria-label={`Đường dẫn vào ${index + 1}`} onChange={(event) => change({ entryPaths: form.entryPaths.map((item, at) => at === index ? event.target.value : item) })} placeholder="/proevc" value={path} />{errorText("entryPaths", index)}</div>
        <AdminIconButton aria-label={`Xóa đường dẫn ${path || index + 1}`} disabled={disabled} onClick={() => change({ entryPaths: form.entryPaths.filter((_, at) => at !== index) })}><Trash2 aria-hidden="true" size={16} /></AdminIconButton>
      </li>)}</ul> : <p>Chưa có đường dẫn nào.</p>}
    </section>
    <section className="admin-landing-block">
      <header><div><AdminCardTitle as="h3" hint="Đích /contact là trang trên website iOrder; ghi https://… để tới nơi khác. Thêm /* ở cuối để chuyển cả nhánh, ví dụ /tin-tuc/*.">{`Từ ${landing} về ${iorder}`}</AdminCardTitle><p>Chuyển hướng thắng tệp cùng đường dẫn trong mã nguồn.</p></div>
        <AdminButton disabled={disabled || form.redirectRules.length >= 200} leadingIcon={<Plus aria-hidden="true" size={14} />} onClick={() => change({ redirectRules: [...form.redirectRules, { from: "", to: "", statusCode: 302 }] })} size="sm" variant="secondary">Thêm chuyển hướng</AdminButton></header>
      {form.redirectRules.length ? <ul className="admin-landing-rows">{form.redirectRules.map((rule, index) => <li className="admin-landing-row admin-landing-row--rule" key={index}>
        <div><AdminInput {...field("redirectRules", index, "from")} aria-label={`Đường dẫn trên landing, dòng ${index + 1}`} onChange={(event) => setRule(index, { from: event.target.value })} placeholder="/iorder" value={rule.from} />{errorText("redirectRules", index, "from")}</div>
        <div><AdminInput {...field("redirectRules", index, "to")} aria-label={`Đích, dòng ${index + 1}`} onChange={(event) => setRule(index, { to: event.target.value })} placeholder="/contact hoặc https://…" value={rule.to} />{errorText("redirectRules", index, "to")}</div>
        <AdminSelect aria-label={`Kiểu chuyển hướng, dòng ${index + 1}`} disabled={disabled} onChange={(event) => setRule(index, { statusCode: event.target.value === "301" ? 301 : 302 })} value={rule.statusCode}><option value={302}>Tạm thời (302)</option><option value={301}>Vĩnh viễn (301)</option></AdminSelect>
        <AdminIconButton aria-label={`Xóa chuyển hướng ${rule.from || index + 1}`} disabled={disabled} onClick={() => change({ redirectRules: form.redirectRules.filter((_, at) => at !== index) })}><Trash2 aria-hidden="true" size={16} /></AdminIconButton>
      </li>)}</ul> : <p>Chưa có chuyển hướng nào.</p>}
    </section>
    <div className="admin-landing-actions"><AdminButton disabled={disabled || !isDirty} leadingIcon={<Save aria-hidden="true" size={16} />} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu chuyển hướng"}</AdminButton></div>
  </LandingSection>;
}
