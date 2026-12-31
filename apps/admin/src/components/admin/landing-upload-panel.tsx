"use client";

import { Rocket } from "lucide-react";
import { useMemo, useState } from "react";

import { landingShaSchema, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { z } from "zod";
import { requestAdmin, requestAdminJson } from "@/lib/admin-api";
import { batchLandingFiles, landingUploadForm, planLandingUpload, type LandingUploadFile, type LandingUploadSource } from "@/lib/landing-upload";
import { formatBytes } from "./system-status-panel";
import { AdminButton } from "./ui/admin-button";
import { AdminNotice } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { landingApi, publishLanding, publishedMessage, useLandingAction } from "./use-landing-action";

const savedSchema = z.object({ site: z.object({ version: z.number().int() }) });
const blobsSchema = z.object({ blobs: z.array(z.object({ sha256: landingShaSchema })) });

/** Tải nội dung lên theo từng lượt rồi mới đổi danh sách tệp trong một lần ghi: đứt giữa chừng thì mã nguồn cũ còn nguyên. Trả về landing với phiên bản dữ liệu mới. */
export async function saveLandingFiles(site: Pick<LandingSiteDetail, "id" | "version">, files: readonly LandingUploadFile[], mode: "replace" | "merge", onProgress?: (done: number) => void) {
  const set: Array<{ path: string; sha256: string }> = [];
  for (const batch of batchLandingFiles(files)) {
    const { blobs } = blobsSchema.parse(await requestAdmin(landingApi(site.id, "/blobs"), { method: "POST", body: await landingUploadForm(batch) }, "Không tải được tệp lên."));
    if (blobs.length !== batch.length) throw new Error("Máy chủ nhận thiếu tệp. Vui lòng tải lại.");
    batch.forEach((file, index) => set.push({ path: file.path, sha256: blobs[index].sha256 }));
    onProgress?.(set.length);
  }
  const saved = savedSchema.parse(await requestAdminJson(landingApi(site.id, "/files"), "PATCH", { expectedVersion: site.version, mode, set }, "Không lưu được mã nguồn."));
  return { id: site.id, version: saved.site.version };
}

export type LandingSelection = { sources: LandingUploadSource[]; name: string; /** Cả gói (.zip, thư mục) thay toàn bộ mã nguồn; tệp lẻ chỉ thêm và ghi đè tệp trùng tên. */ isPackage: boolean };

export function LandingUploadPanel({ onClose, selection, site }: { onClose: () => void; selection: LandingSelection; site: LandingSiteDetail }) {
  const { busy, run } = useLandingAction();
  const mode = selection.isPackage ? "replace" : "merge";
  const [folder, setFolder] = useState("");
  const [uploaded, setUploaded] = useState(0);
  const plan = useMemo(() => planLandingUpload(selection.sources, { folder, stripRoot: selection.isPackage }), [folder, selection]);
  const existing = new Set(site.files.map((file) => file.path));
  const overwritten = plan.files.filter((file) => existing.has(file.path)).length;
  const missingIndex = !plan.files.some((file) => file.path === "index.html") && (mode === "replace" || !existing.has("index.html"));

  async function upload(goLive: boolean) {
    setUploaded(0);
    if (await run("upload", async () => {
      const saved = await saveLandingFiles(site, plan.files, mode, setUploaded);
      if (!goLive) return "Đã lưu bản nháp. Bấm Xem trước để xem.";
      await publishLanding(saved, selection.name);
      return publishedMessage(site);
    })) onClose();
  }

  return <AdminSidePanel closeLabel="Đóng" footer={<>
    <AdminButton disabled={Boolean(busy || plan.error)} onClick={() => void upload(false)} permission="settings.update" variant="secondary">Chỉ lưu nháp</AdminButton>
    <AdminButton disabled={Boolean(busy || plan.error) || missingIndex} leadingIcon={<Rocket aria-hidden="true" size={16} />} onClick={() => void upload(true)} permission="settings.update">{busy ? `Đang tải ${uploaded}/${plan.files.length}…` : "Đưa lên mạng"}</AdminButton>
  </>} isOpen label={selection.name} onClose={() => { if (!busy) onClose(); }}>
    <div className="admin-landing-panel">
      <h2>{selection.name}</h2>
      {plan.error ? <AdminNotice tone="error">{plan.error}</AdminNotice> : <p>{plan.files.length.toLocaleString("vi-VN")} tệp, {formatBytes(plan.totalBytes)}. {!site.files.length ? "" : selection.isPackage ? `Thay toàn bộ ${site.files.length.toLocaleString("vi-VN")} tệp đang có. ` : overwritten ? `Ghi đè ${overwritten} tệp trùng tên. ` : "Thêm vào các tệp đang có. "}Muốn xem trước khi khách thấy thì bấm Chỉ lưu nháp.</p>}
      {selection.isPackage ? null : <AdminFormField hint="Ví dụ images hoặc assets/css. Để trống là thư mục gốc." id="landing-folder" label="Đặt vào thư mục"><AdminInput disabled={Boolean(busy)} id="landing-folder" onChange={(event) => setFolder(event.target.value)} placeholder="Thư mục gốc" value={folder} /></AdminFormField>}
      {missingIndex && !plan.error ? <AdminNotice tone="warning">Chưa có index.html ở thư mục gốc nên chưa đưa lên mạng được. Hãy kiểm tra lại gói, hoặc lưu nháp rồi thêm tệp này.</AdminNotice> : null}
      {plan.skipped.length ? <details className="admin-form-help" open><summary>{plan.skipped.length} tệp không tải lên</summary><ul className="admin-landing-list">{plan.skipped.slice(0, 50).map((item) => <li key={item.name}><code>{item.name}</code>: {item.reason}</li>)}</ul></details> : null}
      {plan.files.length ? <details className="admin-form-help"><summary>Xem danh sách tệp</summary><ul className="admin-landing-list">{plan.files.slice(0, 200).map((file) => <li key={file.path}><code>{file.path}</code></li>)}{plan.files.length > 200 ? <li>… và {plan.files.length - 200} tệp nữa</li> : null}</ul></details> : null}
    </div>
  </AdminSidePanel>;
}
