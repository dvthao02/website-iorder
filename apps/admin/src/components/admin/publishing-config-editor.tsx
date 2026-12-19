"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { useCallback, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { z } from "zod";
import { extractGoogleSiteVerification, publishingConfigSchema, type PublishingConfig } from "@iorder/shared/server/settings/publishing.contract";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { MediaPicker } from "./media-picker";
import { AdminEditPanel, AdminSettingsSheet, useAdminEditPanel, type AdminSettingsGroup } from "./ui/admin-edit-panel";
import { AdminMediaSummary } from "./ui/admin-media-summary";
import { AdminCard } from "./ui/admin-card";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminFormField } from "./ui/admin-form-field";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";

const saveResponseSchema = z.object({ config: publishingConfigSchema, version: expectedVersionSchema });

type PublishingValidation = ReturnType<typeof useAdminFormValidation<keyof PublishingConfig>>;

// Bảng tóm tắt cấu hình đang dùng (đã lưu), chia nhóm; bấm Sửa ở nhóm nào thì khung sửa đặt con trỏ vào ô tương ứng.
function publishingGroups(saved: PublishingConfig, validation: PublishingValidation): AdminSettingsGroup[] {
  const row = (key: keyof PublishingConfig, label: string, value: AdminSettingsGroup["rows"][number]["value"], empty?: string) => ({ field: validation.props(key).id, label, value, empty });
  return [
    { title: "Tên miền", description: "Google và liên kết chia sẻ dùng địa chỉ này.", rows: [
      row("siteUrl", "Địa chỉ website chính thức", saved.siteUrl ? <a className="admin-link" href={saved.siteUrl} rel="noreferrer" target="_blank">{saved.siteUrl}</a> : null, "Chưa nhập tên miền"),
      row("allowSearchIndexing", "Hiển thị trên Google", <AdminStatusBadge tone={saved.allowSearchIndexing ? "success" : "warning"}>{saved.allowSearchIndexing ? "Đang cho phép" : "Đang chặn"}</AdminStatusBadge>),
      row("googleSiteVerification", "Xác minh Search Console", saved.googleSiteVerification ? <AdminStatusBadge tone="success">Đã gắn thẻ xác minh</AdminStatusBadge> : null, "Chưa gắn (không cần nếu đã xác minh bằng DNS)"),
    ] },
    { title: "Trợ lý AI", description: "ChatGPT, Perplexity, Claude, Gemini… đọc website theo robots.txt. Không ảnh hưởng Google Tìm kiếm.", rows: [
      row("aiSearchAccess", "Trả lời và trích dẫn website", <AdminStatusBadge tone={saved.aiSearchAccess ? "success" : "warning"}>{saved.aiSearchAccess ? "Đang cho phép" : "Đang chặn"}</AdminStatusBadge>),
      row("aiTrainingAccess", "Dùng nội dung để huấn luyện", <AdminStatusBadge tone={saved.aiTrainingAccess ? "success" : "neutral"}>{saved.aiTrainingAccess ? "Đang cho phép" : "Đang chặn"}</AdminStatusBadge>),
    ] },
    { title: "Mặc định khi chia sẻ", description: "Chỉ dùng cho trang chưa có tiêu đề, mô tả hoặc ảnh riêng.", rows: [
      row("defaultTitle", "Tiêu đề", saved.defaultTitle),
      row("defaultDescription", "Mô tả", saved.defaultDescription),
      row("defaultOgMediaId", "Ảnh chia sẻ", saved.defaultOgMediaId ? <AdminMediaSummary label="Đã chọn ảnh" mediaId={saved.defaultOgMediaId} /> : null, "Chưa chọn ảnh"),
    ] },
  ];
}

// Xem trước kết quả trên Google và khi chia sẻ liên kết, theo cấu hình đã lưu.
function SharePreview({ saved }: { saved: PublishingConfig }) {
  const previewHost = saved.siteUrl?.replace(/^https?:\/\//, "") ?? "Chưa có tên miền";
  const previewTitle = saved.defaultTitle ?? "Chưa nhập tiêu đề mặc định";
  const previewDescription = saved.defaultDescription ?? "Chưa nhập mô tả mặc định";
  return <AdminCard>
    <header><div><h2>Xem trước</h2><p>Trang chưa có tiêu đề, mô tả và ảnh riêng sẽ hiện như sau.</p></div></header>
    <div className="admin-share-preview">
      <figure>
        <figcaption>Trên Google</figcaption>
        <div className="admin-seo__preview"><small>{previewHost}</small><strong>{previewTitle}</strong><p>{previewDescription}</p></div>
      </figure>
      <figure>
        <figcaption>Khi gửi liên kết qua Facebook, Zalo</figcaption>
        <div className="admin-share-preview__card">
          {saved.defaultOgMediaId ? <AdminMediaSummary label="Ảnh chia sẻ" mediaId={saved.defaultOgMediaId} /> : <span className="admin-share-preview__noimage">Chưa chọn ảnh chia sẻ</span>}
          <div><small>{previewHost}</small><strong>{previewTitle}</strong><p>{previewDescription}</p></div>
        </div>
      </figure>
    </div>
  </AdminCard>;
}

type PublishingFieldsProps = {
  busy: boolean;
  canUpdate: boolean;
  config: PublishingConfig;
  isUploading: boolean;
  onUploadingChange: (pending: boolean) => void;
  setConfig: Dispatch<SetStateAction<PublishingConfig>>;
  validation: PublishingValidation;
};

function PublishingFields({ busy, canUpdate, config, isUploading, onUploadingChange, setConfig, validation }: PublishingFieldsProps) {
  return <fieldset className="grid gap-4" disabled={busy || isUploading || !canUpdate}>
    <AdminFormField error={validation.message("siteUrl")} hint="Tên miền khách xem (ví dụ https://iorder.vn), không phải tên miền CMS. Canonical, sitemap, RSS, ảnh chia sẻ và JSON-LD đều dùng địa chỉ này. Để trống nếu chưa có tên miền chính thức." id="publishing-siteUrl" label="Địa chỉ website chính thức">
      <input {...validation.props("siteUrl")} className="block w-full" onChange={event => setConfig(current => ({ ...current, siteUrl: event.target.value || null }))} placeholder="https://www.ten-mien-cua-ban.vn" type="url" value={config.siteUrl ?? ""} />
    </AdminFormField>
    <AdminFormField error={validation.message("defaultTitle")} id="publishing-defaultTitle" label="Tiêu đề mặc định">
      <input {...validation.props("defaultTitle")} className="block w-full" maxLength={220} onChange={event => setConfig(current => ({ ...current, defaultTitle: event.target.value || null }))} placeholder="Tên thương hiệu – mô tả ngắn" value={config.defaultTitle ?? ""} />
    </AdminFormField>
    <AdminFormField error={validation.message("defaultDescription")} id="publishing-defaultDescription" label="Mô tả mặc định">
      <textarea {...validation.props("defaultDescription")} className="block w-full" maxLength={180} onChange={event => setConfig(current => ({ ...current, defaultDescription: event.target.value || null }))} placeholder="1–2 câu giới thiệu doanh nghiệp, dùng khi trang chưa có mô tả riêng." rows={3} value={config.defaultDescription ?? ""} />
    </AdminFormField>
    <AdminFormField error={validation.message("googleSiteVerification")} hint="Search Console › Thêm thuộc tính › Tiền tố URL https://iorder.vn › Thẻ HTML: dán mã hoặc cả thẻ meta. Website gắn thẻ vào trang chủ; giữ nguyên sau khi xác minh xong. Mã này công khai, không phải khóa API." id="publishing-googleSiteVerification" label="Mã xác minh Google Search Console">
      <input {...validation.props("googleSiteVerification")} className="block w-full" onChange={event => setConfig(current => ({ ...current, googleSiteVerification: extractGoogleSiteVerification(event.target.value) || null }))} placeholder='<meta name="google-site-verification" content="…" />' value={config.googleSiteVerification ?? ""} />
    </AdminFormField>
    <div><label className="admin-check" htmlFor="publishing-allowSearchIndexing"><input {...validation.props("allowSearchIndexing")} checked={config.allowSearchIndexing} onChange={event => setConfig(current => ({ ...current, allowSearchIndexing: event.target.checked }))} type="checkbox" />Cho phép Google và các công cụ tìm kiếm hiển thị website</label>{validation.message("allowSearchIndexing")}</div>
    <fieldset className="admin-ai-access">
      <legend>Trợ lý AI</legend>
      <div><label className="admin-check" htmlFor="publishing-aiSearchAccess"><input {...validation.props("aiSearchAccess")} checked={config.aiSearchAccess} disabled={!config.allowSearchIndexing} onChange={event => setConfig(current => ({ ...current, aiSearchAccess: event.target.checked }))} type="checkbox" />Cho trợ lý AI đọc website để trả lời và trích dẫn kèm liên kết</label><small>ChatGPT Search, Perplexity, Claude… Nên bật: đây là nguồn khách mới từ câu trả lời của AI. Tắt thì website gần như không được AI nhắc tới.</small></div>
      <div><label className="admin-check" htmlFor="publishing-aiTrainingAccess"><input {...validation.props("aiTrainingAccess")} checked={config.aiTrainingAccess} disabled={!config.allowSearchIndexing} onChange={event => setConfig(current => ({ ...current, aiTrainingAccess: event.target.checked }))} type="checkbox" />Cho AI dùng nội dung để huấn luyện mô hình</label><small>GPTBot, ClaudeBot, Google-Extended (Gemini)… Bật giúp mô hình AI biết đến iOrder lâu dài; tắt nếu không muốn nội dung bị sao chép vào dữ liệu huấn luyện. Không ảnh hưởng Google Tìm kiếm.</small></div>
      {!config.allowSearchIndexing ? <small>Đang chặn mọi công cụ tìm kiếm nên AI cũng bị chặn.</small> : null}
    </fieldset>
    <div {...validation.props("defaultOgMediaId")} tabIndex={-1}><MediaPicker disabled={busy} social hint="Hiện khi chia sẻ liên kết lên Facebook/Zalo nếu trang không có ảnh riêng. Nên dùng ảnh ngang 1200×630." label="Ảnh chia sẻ mặc định" value={config.defaultOgMediaId} onUploadingChange={onUploadingChange} onChange={defaultOgMediaId => setConfig(current => ({ ...current, defaultOgMediaId }))} />{validation.message("defaultOgMediaId")}</div>
  </fieldset>;
}

export function PublishingConfigEditor({ initial, initialVersion }: { initial: PublishingConfig; initialVersion: number }) {
  const version = useRef(initialVersion);
  const { can } = useAdminPermissions();
  const canUpdate = can("settings.update");
  const [config, setConfig] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [savedConfig, setSavedConfig] = useState(initial);
  const [isUploading, setIsUploading] = useState(false);
  const saving = useRef(false);
  const uploading = useRef(false);
  const dirty = JSON.stringify(config) !== JSON.stringify(savedConfig);
  const { show: showToast } = useAdminToast();
  const validation = useAdminFormValidation<keyof PublishingConfig>("publishing", {
    siteUrl: { label: "Địa chỉ website chính thức", message: "Nhập URL HTTP hoặc HTTPS hợp lệ, tối đa 1.000 ký tự, hoặc để trống." },
    defaultTitle: { label: "Tiêu đề mặc định", message: "Nhập tiêu đề từ 1 đến 220 ký tự hoặc để trống." },
    defaultDescription: { label: "Mô tả mặc định", message: "Nhập mô tả từ 1 đến 180 ký tự hoặc để trống." },
    defaultOgMediaId: { label: "Ảnh chia sẻ mặc định", message: "Chọn ảnh hợp lệ từ thư viện." },
    allowSearchIndexing: { label: "Hiển thị trên công cụ tìm kiếm", message: "Chọn trạng thái cho phép công cụ tìm kiếm hiển thị website." },
    googleSiteVerification: { label: "Mã xác minh Google Search Console", message: "Dán mã (hoặc cả thẻ meta) Google đưa ở bước xác minh bằng thẻ HTML." },
    aiSearchAccess: { label: "Trợ lý AI trích dẫn website", message: "Chọn có cho trợ lý AI đọc và trích dẫn website hay không." },
    aiTrainingAccess: { label: "AI dùng nội dung để huấn luyện", message: "Chọn có cho AI dùng nội dung để huấn luyện hay không." },
  });
  useNavigationGuard(dirty);
  useNavigationGuard(busy || isUploading, () => showToast("Đang xử lý cấu hình. Vui lòng chờ trước khi rời trang.", "info"));
  const discard = () => { setConfig(savedConfig); setMessage(""); validation.reset(); };
  const panel = useAdminEditPanel({ busy: busy || isUploading, dirty, discard });
  const handleUploadingChange = useCallback((pending: boolean) => { uploading.current = pending; setIsUploading(pending); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || uploading.current || !canUpdate || !dirty) return;
    setMessage("");
    const parsed = publishingConfigSchema.safeParse({ ...config, siteUrl: config.siteUrl?.trim() || null });
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    saving.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/publishing-config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ values: parsed.data, expectedVersion: version.current }) });
      const body: unknown = await readAdminJson(response);
      if (!response.ok) throw adminApiError(body, "Không thể lưu cấu hình.");
      const result = saveResponseSchema.safeParse(body);
      if (!result.success) throw new Error("Phản hồi lưu cấu hình không hợp lệ. Hãy tải lại để kiểm tra trước khi lưu tiếp.");
      setConfig(result.data.config); setSavedConfig(result.data.config);
      version.current = result.data.version;
      showToast("Đã cập nhật cấu hình xuất bản.", "success");
      panel.finish();
    } catch (error) {
      const notice = error instanceof Error ? error.message : "Không kết nối được máy chủ.";
      setMessage(notice); showToast(notice, "error");
    } finally { saving.current = false; setBusy(false); }
  }

  const groups = publishingGroups(savedConfig, validation);


  return <div className="grid gap-4">
    {!canUpdate ? <AdminNotice tone="info">Bạn chỉ có quyền xem cấu hình. Cần quyền sửa cài đặt để thay đổi.</AdminNotice> : null}
    <AdminSettingsSheet canEdit={canUpdate} groups={groups} id="publishing" onEdit={panel.open} />
    <SharePreview saved={savedConfig} />
    <AdminEditPanel busy={busy} canUpdate={canUpdate} dirty={dirty} id="publishing-editor" isOpen={panel.isOpen} note="Chưa đăng lên website cho tới khi bấm “Lưu thay đổi”." onCancel={() => void panel.cancel()} onSubmit={save} pending={isUploading} saveLabel="Lưu thay đổi" title="Tên miền & SEO">
      {validation.summary}
      {message ? <AdminNotice tone="error">{message}</AdminNotice> : null}
      <PublishingFields busy={busy} canUpdate={canUpdate} config={config} isUploading={isUploading} onUploadingChange={handleUploadingChange} setConfig={setConfig} validation={validation} />
    </AdminEditPanel>
  </div>;
}
