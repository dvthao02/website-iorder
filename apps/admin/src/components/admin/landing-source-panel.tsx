"use client";

import { ExternalLink, FolderUp, PackageOpen, Power, Rocket } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { z } from "zod";

import type { LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { readLandingZip } from "@iorder/shared/server/landing-sites/landing-zip";
import { requestAdminJson } from "@/lib/admin-api";
import type { LandingUploadSource } from "@/lib/landing-upload";
import { formatDisplayDateTime } from "@/lib/local-date-time";
import { LandingFilesTable } from "./landing-files-table";
import { LandingReleasesTable } from "./landing-releases-table";
import { LandingSection } from "./landing-section";
import { LandingUploadPanel, type LandingSelection } from "./landing-upload-panel";
import { formatBytes } from "./system-status-panel";
import { AdminButton } from "./ui/admin-button";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { useAdminPermissions } from "./ui/admin-permissions";
import { landingApi, landingSettingsOf, publishLanding, publishedMessage, useLandingAction } from "./use-landing-action";
import { useWebsiteUrl } from "./website-origin-context";

const maxZipBytes = 250 * 1024 * 1024;
const tokenSchema = z.object({ token: z.string().min(1) });
const sourceOf = (file: File, name = file.name): LandingUploadSource => ({ name, size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()) });

/** Mở bản nháp ở website thật bằng liên kết tạm; mở tab trước khi gọi máy chủ để trình duyệt không chặn cửa sổ. */
function PreviewButton({ site }: { site: LandingSiteDetail }) {
  const websiteUrl = useWebsiteUrl();
  const { show } = useAdminToast();
  const [busy, setBusy] = useState(false);
  async function open() {
    const tab = window.open("", "_blank");
    if (!tab) { show("Trình duyệt đang chặn cửa sổ mới. Hãy cho phép rồi bấm lại.", "error"); return; }
    tab.opener = null;
    setBusy(true);
    try {
      const { token } = tokenSchema.parse(await requestAdminJson(landingApi(site.id, "/preview"), "POST", undefined, "Chưa mở được bản xem trước."));
      tab.location.href = websiteUrl(`/landing-preview/${encodeURIComponent(token)}/`);
    } catch (error) {
      tab.close();
      show(error instanceof Error ? error.message : "Chưa mở được bản xem trước.", "error");
    } finally { setBusy(false); }
  }
  return <AdminButton disabled={busy} leadingIcon={<ExternalLink aria-hidden="true" size={16} />} onClick={open} variant="secondary">{busy ? "Đang mở…" : "Xem trước"}</AdminButton>;
}

/** Dòng tóm tắt bản đang có, thay cho các bước hướng dẫn. */
function sourceSummary(site: LandingSiteDetail) {
  const files = `${site.files.length.toLocaleString("vi-VN")} tệp, ${formatBytes(site.files.reduce((sum, file) => sum + file.size, 0))}`;
  const live = site.releases.find((release) => release.number === site.liveReleaseNumber);
  return live ? `Bản ${live.number} đưa lên lúc ${formatDisplayDateTime(live.createdAt)}. ${files}.` : `${files}. Chưa đưa lên mạng.`;
}

export function LandingSourcePanel({ site }: { site: LandingSiteDetail }) {
  const { can } = useAdminPermissions();
  const { show } = useAdminToast();
  const { busy, run } = useLandingAction();
  const zipInput = useRef<HTMLInputElement>(null), folderInput = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<LandingSelection | null>(null);
  const [dragging, setDragging] = useState(false);
  const canEdit = can("settings.update");
  const hasFiles = site.files.length > 0;
  const isOff = site.liveReleaseNumber !== null && !site.isEnabled;

  /** Một gói .zip thì mở ra ngay trong trình duyệt; còn lại là tệp lẻ hoặc cả thư mục. */
  async function choose(files: File[], isFolder = false) {
    if (!files.length) return;
    const zip = files.find((file) => /\.zip$/i.test(file.name));
    if (!zip) {
      setSelection({ isPackage: isFolder, name: isFolder ? files[0].webkitRelativePath.split("/")[0] : files.length === 1 ? files[0].name : `${files.length} tệp`, sources: files.map((file) => sourceOf(file, isFolder && file.webkitRelativePath ? file.webkitRelativePath : file.name)) });
      return;
    }
    if (files.length > 1) { show("Mỗi lần chỉ tải một gói .zip, không kèm tệp khác.", "error"); return; }
    if (zip.size > maxZipBytes) { show("Gói .zip tối đa 250 MB.", "error"); return; }
    try { setSelection({ isPackage: true, name: zip.name, sources: readLandingZip(await zip.arrayBuffer()) }); }
    catch (error) { show(error instanceof Error ? error.message : "Không mở được gói .zip.", "error"); }
  }
  const pick = (isFolder = false) => (event: ChangeEvent<HTMLInputElement>) => { const files = [...event.target.files ?? []]; event.target.value = ""; void choose(files, isFolder); };
  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    const entries = [...event.dataTransfer.items].map((item) => item.webkitGetAsEntry());
    if (entries.some((entry) => entry?.isDirectory)) { show("Để đưa cả thư mục lên, hãy dùng nút Chọn thư mục hoặc nén thành .zip.", "info"); return; }
    void choose([...event.dataTransfer.files]);
  }

  const publishDraft = () => run("publish", async () => { await publishLanding(site); return publishedMessage(site); });
  const turnOn = () => run("enable", async () => { await requestAdminJson(landingApi(site.id), "PUT", { expectedVersion: site.version, values: { ...landingSettingsOf(site), isEnabled: true } }, "Không bật được landing page."); return "Đã bật landing page."; });

  const pickers = <>
    <AdminButton leadingIcon={<PackageOpen aria-hidden="true" size={16} />} onClick={() => zipInput.current?.click()}>{hasFiles ? "Tải bản mới (.zip)" : "Chọn gói .zip"}</AdminButton>
    <AdminButton leadingIcon={<FolderUp aria-hidden="true" size={16} />} onClick={() => folderInput.current?.click()} variant="secondary">Chọn thư mục</AdminButton>
  </>;
  return <AdminCard className="admin-landing-files" onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDragOver={(event) => { if (!canEdit || !event.dataTransfer.types.includes("Files")) return; event.preventDefault(); setDragging(true); }} onDrop={canEdit ? drop : undefined}>
    <header>
      <div><AdminCardTitle hint="Mã nguồn tĩnh: HTML, CSS, JS, ảnh, phông chữ. Trang chủ là index.html ở thư mục gốc. Dự án dùng React, Vue… thì tải thư mục đã build.">Mã nguồn</AdminCardTitle>{hasFiles ? <p>{sourceSummary(site)}</p> : null}</div>
      {hasFiles ? <div className="admin-landing-buttons"><PreviewButton site={site} />{canEdit ? pickers : null}</div> : null}
    </header>
    <input accept=".zip" aria-label="Chọn gói .zip" hidden onChange={pick()} ref={zipInput} type="file" />
    <input aria-label="Chọn thư mục" hidden multiple onChange={pick(true)} ref={(element) => { folderInput.current = element; element?.setAttribute("webkitdirectory", ""); }} type="file" />
    {hasFiles ? null : <div className="admin-landing-empty">
      <strong>{canEdit ? "Kéo thả gói .zip của trang vào đây" : "Chưa có mã nguồn"}</strong>
      <p>Gồm index.html cùng CSS, JS, ảnh. Chọn xong, bấm Đưa lên mạng là chạy.</p>
      {canEdit ? <div className="admin-landing-buttons">{pickers}</div> : null}
    </div>}
    {isOff ? <AdminNotice tone="warning"><span className="admin-landing-alert"><span>Landing page đang tắt, khách chưa mở được.</span><AdminButton disabled={Boolean(busy)} leadingIcon={<Power aria-hidden="true" size={14} />} onClick={() => void turnOn()} permission="settings.update" size="sm">Bật lại</AdminButton></span></AdminNotice> : null}
    {site.hasDraftChanges ? <AdminNotice tone="info"><span className="admin-landing-alert"><span>{site.liveReleaseNumber === null ? "Bản nháp chưa đưa lên mạng, khách chưa thấy." : "Có thay đổi chưa đưa lên mạng. Khách vẫn thấy bản cũ."}</span><AdminButton disabled={Boolean(busy)} leadingIcon={<Rocket aria-hidden="true" size={14} />} onClick={() => void publishDraft()} permission="settings.update" size="sm">{busy === "publish" ? "Đang đưa lên…" : "Đưa lên mạng"}</AdminButton></span></AdminNotice> : null}
    {hasFiles ? <div className="admin-landing-sections">
      <LandingSection description="Sửa trực tiếp HTML, CSS, JS hoặc thêm, xóa tệp lẻ." id="landing-files" title={`Các tệp (${site.files.length.toLocaleString("vi-VN")})`}><LandingFilesTable onUpload={(files) => void choose(files)} site={site} /></LandingSection>
      {site.releases.length > 1 ? <LandingSection description="Quay lại một bản cũ khi bản mới có lỗi." id="landing-releases" title={`Các bản đã đưa lên (${site.releases.length})`}><LandingReleasesTable site={site} /></LandingSection> : null}
    </div> : null}
    {dragging ? <div aria-hidden="true" className="admin-media-library__drop">Thả để tải lên</div> : null}
    {selection ? <LandingUploadPanel onClose={() => setSelection(null)} selection={selection} site={site} /> : null}
  </AdminCard>;
}
