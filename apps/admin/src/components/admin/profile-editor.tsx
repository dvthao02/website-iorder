"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { z } from "zod";
import { bankAccountSchema, maxBankAccounts, profileInputSchema, type BankAccount, type ProfileInput } from "@iorder/shared/server/settings/profile.contract";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminEditPanel, AdminSettingsSheet, useAdminEditPanel, type AdminSettingsGroup } from "./ui/admin-edit-panel";
import { AdminButton } from "./ui/admin-button";
import { AdminMediaSummary } from "./ui/admin-media-summary";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminFormField } from "./ui/admin-form-field";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { MediaPicker } from "./media-picker";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminRowEditIcon } from "./ui/admin-row-title";
import { AdminSidePanel } from "./ui/admin-side-panel";

const fields = [
  ["companyName", "Tên doanh nghiệp"], ["legalName", "Tên pháp lý"], ["taxCode", "Mã số thuế"], ["hotline", "Hotline"],
  ["salesEmail", "Email kinh doanh"], ["supportEmail", "Email hỗ trợ"], ["workingHours", "Giờ làm việc"], ["address", "Địa chỉ"],
] as const;
type BankRow = BankAccount & { id: string; index: number };
const bankColumns: AdminDataTableColumn<BankRow>[] = [
  { id: "bank", label: "Ngân hàng", defaultWidth: 270, minWidth: 140, cell: (row) => <strong>{row.bankName}</strong> },
  { id: "number", label: "Số tài khoản", defaultWidth: 150, minWidth: 140, cell: (row) => <span className="tabular-nums">{row.accountNumber}</span> },
  { id: "holder", label: "Chủ tài khoản", defaultWidth: 190, minWidth: 160, cell: (row) => <span className="admin-text-muted">{row.accountName}</span> },
  { id: "branch", label: "Chi nhánh", defaultWidth: 170, minWidth: 120, cell: (row) => <span className="admin-text-muted">{row.branch ?? "—"}</span> },
  { id: "images", label: "Logo, mã QR", defaultWidth: 120, minWidth: 110, cell: (row) => { const parts = [row.logoMediaId ? "Logo" : null, row.qrMediaId ? "Mã QR" : null].filter(Boolean); return parts.length ? <span>{parts.join(", ")}</span> : <span className="admin-text-muted">Chưa có</span>; } },
  { id: "actions", label: "Thao tác", defaultWidth: 104, minWidth: 104, align: "right", cell: () => <AdminRowEditIcon /> },
];
const emptyBankAccount: BankAccount = { bankName: "", accountNumber: "", accountName: "", branch: null, logoMediaId: null, qrMediaId: null };
const saveResponseSchema = z.object({ profile: profileInputSchema, version: expectedVersionSchema });

export function ProfileEditor({ initial, initialVersion }: { initial: ProfileInput | null; initialVersion: number }) {
  const version = useRef(initialVersion);
  const { can } = useAdminPermissions();
  const canUpdate = can("settings.update");
  // `profile` là bản đã lưu trên máy chủ; `form` là bản nháp đang sửa trong khung "Chỉnh sửa thông tin" (không chứa thay đổi tài khoản ngân hàng, mục này có khung riêng và lưu ngay).
  const [profile, setProfile] = useState<ProfileInput>(() => initial ?? {
    companyName: "", legalName: null, taxCode: null, hotline: null, supportEmail: null,
    salesEmail: null, address: null, workingHours: null, bankAccounts: [], logoMediaId: null,
  });
  const [form, setForm] = useState<ProfileInput>(profile);
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(form);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const uploading = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const validation = useAdminFormValidation<keyof ProfileInput>("profile", {
    companyName: { label: "Tên doanh nghiệp", message: "Nhập tên doanh nghiệp từ 1 đến 220 ký tự." },
    legalName: { label: "Tên pháp lý", message: "Tên pháp lý không vượt quá 220 ký tự." },
    taxCode: { label: "Mã số thuế", message: "Mã số thuế gồm 10 chữ số (chi nhánh thêm -3 số, ví dụ 0312345678-001) hoặc để trống." },
    hotline: { label: "Hotline", message: "Hotline không vượt quá 60 ký tự." },
    supportEmail: { label: "Email hỗ trợ", message: "Nhập email hợp lệ (tối đa 320 ký tự) hoặc để trống." },
    salesEmail: { label: "Email kinh doanh", message: "Nhập email hợp lệ (tối đa 320 ký tự) hoặc để trống." },
    address: { label: "Địa chỉ", message: "Địa chỉ không vượt quá 5.000 ký tự." },
    workingHours: { label: "Giờ làm việc", message: "Giờ làm việc không vượt quá 255 ký tự." },
    bankAccounts: { label: "Tài khoản ngân hàng", message: "Mỗi tài khoản cần đủ ngân hàng, số tài khoản và chủ tài khoản (tối đa 6 tài khoản)." },
    logoMediaId: { label: "Logo", message: "Chọn logo hợp lệ từ thư viện." },
  });
  const discard = useCallback(() => { setForm(getSavedValue()); validation.reset(); }, [getSavedValue, validation]);
  const panel = useAdminEditPanel({ busy: busy || isUploading, dirty: isDirty, discard });
  const handleUploadingChange = useCallback((pending: boolean) => { uploading.current = pending; setIsUploading(pending); }, []);
  useNavigationGuard(busy || isUploading, () => showToast("Đang xử lý thông tin doanh nghiệp. Vui lòng chờ trước khi rời trang.", "info"));

  /** Gửi cả hồ sơ lên máy chủ (khóa phiên bản, HTTP 409 báo qua toast). Trả về true khi lưu được. */
  async function persist(values: ProfileInput, success: string) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ values, expectedVersion: version.current }) });
      const payload: unknown = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể lưu thông tin doanh nghiệp.");
      const saved = saveResponseSchema.safeParse(payload);
      if (!saved.success) throw new Error("Phản hồi lưu thông tin không hợp lệ. Hãy tải lại để kiểm tra trước khi lưu tiếp.");
      version.current = saved.data.version;
      setProfile(saved.data.profile); setForm(saved.data.profile); markSaved(saved.data.profile);
      showToast(success, "success");
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
      return false;
    } finally { saving.current = false; setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || uploading.current || !canUpdate || !isDirty) return;
    const values = { ...form, bankAccounts: profile.bankAccounts, ...Object.fromEntries(fields.map(([key]) => [key, key === "companyName" ? form.companyName.trim() : form[key]?.trim() || null])) };
    const parsed = profileInputSchema.safeParse(values);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    if (await persist(parsed.data, "Đã cập nhật thông tin doanh nghiệp trên website.")) panel.finish();
  }

  // Tài khoản ngân hàng: mỗi dòng có bút chì mở khung trượt riêng (bản nháp một tài khoản), "Lưu" đăng lên website ngay.
  const [editing, setEditing] = useState<{ index: number | null; draft: BankAccount } | null>(null);
  const bankValidation = useAdminFormValidation<keyof BankAccount>("bank-account", {
    bankName: { label: "Ngân hàng", message: "Nhập tên ngân hàng (tối đa 160 ký tự)." },
    accountNumber: { label: "Số tài khoản", message: "Nhập số tài khoản (tối đa 40 ký tự)." },
    accountName: { label: "Chủ tài khoản", message: "Nhập tên chủ tài khoản (tối đa 220 ký tự)." },
    branch: { label: "Chi nhánh", message: "Chi nhánh không vượt quá 220 ký tự." },
    logoMediaId: { label: "Logo ngân hàng", message: "Chọn ảnh hợp lệ từ thư viện." },
    qrMediaId: { label: "Mã QR nhận tiền", message: "Chọn ảnh hợp lệ từ thư viện." },
  });
  const bankRows: BankRow[] = profile.bankAccounts.map((account, index) => ({ ...account, id: String(index), index }));
  function openBank(index: number | null) {
    bankValidation.reset();
    setEditing({ index, draft: index === null ? { ...emptyBankAccount } : { ...profile.bankAccounts[index] } });
  }
  function closeBank() { if (busy) return; setEditing(null); bankValidation.reset(); }
  async function applyBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !canUpdate || uploading.current) return;
    const parsed = bankAccountSchema.safeParse({ bankName: editing.draft.bankName.trim(), accountNumber: editing.draft.accountNumber.trim(), accountName: editing.draft.accountName.trim(), branch: editing.draft.branch?.trim() || null, logoMediaId: editing.draft.logoMediaId ?? null, qrMediaId: editing.draft.qrMediaId ?? null });
    if (!parsed.success) { bankValidation.report(parsed.error.issues); return; }
    const { index } = editing;
    const bankAccounts = index === null ? [...profile.bankAccounts, parsed.data] : profile.bankAccounts.map((item, position) => position === index ? parsed.data : item);
    if (await persist({ ...profile, bankAccounts }, "Đã cập nhật tài khoản ngân hàng trên website.")) { setEditing(null); bankValidation.reset(); }
  }
  async function removeBank() {
    const index = editing?.index;
    if (index === null || index === undefined || !canUpdate) return;
    if (!await confirm({ confirmLabel: "Xóa tài khoản", message: `Tài khoản ${profile.bankAccounts[index]?.bankName ?? ""} sẽ bị gỡ khỏi website ngay.`, title: "Xóa tài khoản ngân hàng?", tone: "danger" })) return;
    if (await persist({ ...profile, bankAccounts: profile.bankAccounts.filter((_, position) => position !== index) }, "Đã xóa tài khoản ngân hàng khỏi website.")) { setEditing(null); bankValidation.reset(); }
  }

  const row = (key: keyof ProfileInput, label: string, value: AdminSettingsGroup["rows"][number]["value"], empty?: string) => ({ field: validation.props(key).id, label, value, empty });
  const groups: AdminSettingsGroup[] = [
    { title: "Thương hiệu", description: "Hiện ở đầu và cuối website.", rows: [
      row("logoMediaId", "Logo", profile.logoMediaId ? <AdminMediaSummary label="Đã chọn logo" mediaId={profile.logoMediaId} /> : null, "Chưa chọn logo"),
      row("companyName", "Tên doanh nghiệp", profile.companyName),
      row("legalName", "Tên pháp lý", profile.legalName),
      row("taxCode", "Mã số thuế", profile.taxCode, "Chưa nhập (website không hiện dòng mã số thuế)"),
    ] },
    { title: "Liên hệ", description: "Khách dùng để gọi và gửi thư, hiện ở chân trang và trang Liên hệ.", rows: [
      row("hotline", "Hotline", profile.hotline),
      row("salesEmail", "Email kinh doanh", profile.salesEmail),
      row("supportEmail", "Email hỗ trợ", profile.supportEmail),
      row("workingHours", "Giờ làm việc", profile.workingHours),
    ] },
    { title: "Văn phòng", description: "Mỗi dòng là một địa chỉ ở chân trang.", rows: [row("address", "Địa chỉ", profile.address)] },
  ];

  return <div className="grid gap-4">
    {!canUpdate ? <AdminNotice tone="info">Bạn chỉ có quyền xem cấu hình. Cần quyền sửa cài đặt để thay đổi.</AdminNotice> : null}
    <AdminSettingsSheet canEdit={canUpdate} groups={groups} id="profile-info" onEdit={panel.open} />
    <AdminCard aria-labelledby="profile-bank-title">
      <header>
        <div><AdminCardTitle hint={<>Hiện ở chân trang (bật ở Chân trang website) và khối “Tài khoản ngân hàng” nếu trang có thêm khối này. Có thể kèm logo ngân hàng và mã QR nhận tiền. Bấm một dòng để sửa, tối đa {maxBankAccounts} tài khoản.</>} id="profile-bank-title">Tài khoản ngân hàng</AdminCardTitle></div>
        <AdminButton disabled={profile.bankAccounts.length >= maxBankAccounts || !canUpdate} leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={() => openBank(null)} variant="secondary">Thêm tài khoản</AdminButton>
      </header>
      <AdminDataTable columns={bankColumns} emptyMessage="Chưa có tài khoản ngân hàng." getRowId={(row) => row.id} getRowLabel={(row) => `${row.bankName} ${row.accountNumber}`} onRowClick={(row) => openBank(row.index)} rows={bankRows} showSettingsButton={false} tableId="cms-bank-list" />
    </AdminCard>

    <AdminEditPanel busy={busy} canUpdate={canUpdate} dirty={isDirty} id="profile-editor" isOpen={panel.isOpen} label="Chỉnh sửa thông tin doanh nghiệp" note="Chưa đăng lên website cho tới khi bấm “Lưu thông tin”." onCancel={() => void panel.cancel()} onSubmit={submit} pending={isUploading} saveLabel="Lưu thông tin" title="Thông tin doanh nghiệp">
      {validation.summary}
      <fieldset className="grid gap-4" disabled={busy || isUploading || !canUpdate}>
        {fields.map(([key, label]) => <AdminFormField error={validation.message(key)} id={validation.props(key).id} key={key} label={label} hint={key === "address" ? "Mỗi dòng một văn phòng hoặc chi nhánh, ví dụ: Đà Nẵng: 21 Phạm Nhữ Tăng, Phường Thanh Khê, Thành phố Đà Nẵng. Hiện ở chân trang website." : key === "taxCode" ? "Theo giấy chứng nhận đăng ký doanh nghiệp. Hiện ở chân trang và dữ liệu doanh nghiệp gửi Google; để trống nếu chưa chắc." : undefined}>
          {key === "address"
            ? <textarea {...validation.props(key)} className="block w-full" name={key} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value || null }))} rows={4} value={form[key] ?? ""} />
            : <input {...validation.props(key)} className="block w-full" name={key} onChange={(event) => setForm((current) => ({ ...current, [key]: key === "companyName" ? event.target.value : event.target.value || null }))} required={key === "companyName"} type={key.endsWith("Email") ? "email" : "text"} value={form[key] ?? ""} />}
        </AdminFormField>)}
        <div {...validation.props("logoMediaId")} tabIndex={-1}>
          <MediaPicker disabled={busy} hint="Hiện ở đầu và cuối website. Nên dùng PNG hoặc WebP nền trong suốt." label="Logo doanh nghiệp" value={form.logoMediaId} onUploadingChange={handleUploadingChange} onChange={(logoMediaId) => setForm((current) => ({ ...current, logoMediaId }))} />
          {validation.message("logoMediaId")}
        </div>
      </fieldset>
    </AdminEditPanel>

    <AdminSidePanel
      footer={<>
        <span className="admin-list-manager__footer-start">{editing?.index !== null && editing ? <AdminButton disabled={!canUpdate || busy} onClick={() => void removeBank()} type="button" variant="danger">Xóa tài khoản</AdminButton> : null}</span>
        <AdminButton disabled={busy} onClick={closeBank} type="button" variant="secondary">Hủy</AdminButton>
        <AdminButton disabled={!canUpdate || busy || isUploading} form="bank-account-editor" type="submit">{busy ? "Đang lưu…" : "Lưu tài khoản"}</AdminButton>
      </>}
      className="admin-side-panel--w30"
      isOpen={editing !== null}
      label="Biên tập tài khoản ngân hàng"
      onClose={closeBank}
    >
      {editing ? <form id="bank-account-editor" noValidate onSubmit={(event) => void applyBank(event)}>
        <header className="admin-list-manager__panel-header">
          <p>{editing.index === null ? "Thêm mới" : "Chỉnh sửa"}</p>
          <h2>Tài khoản ngân hàng</h2>
          <small>Bấm “Lưu tài khoản” để đăng lên website ngay.</small>
        </header>
        <fieldset className="admin-list-manager__form" disabled={!canUpdate || busy}>
          {bankValidation.summary}
          {([["bankName", "Ngân hàng", "Ví dụ: Vietcombank"], ["accountNumber", "Số tài khoản", ""], ["accountName", "Chủ tài khoản", "Tên công ty như đăng ký ở ngân hàng"], ["branch", "Chi nhánh", "Không bắt buộc"]] as const).map(([key, label, hint]) => <AdminFormField error={bankValidation.message(key)} hint={hint || undefined} id={bankValidation.props(key).id} key={key} label={label}>
            <input {...bankValidation.props(key)} autoComplete="off" className="block w-full" inputMode={key === "accountNumber" ? "numeric" : undefined} name={key} onChange={(event) => setEditing((current) => current ? { ...current, draft: { ...current.draft, [key]: event.target.value || (key === "branch" ? null : "") } } : current)} type="text" value={editing.draft[key] ?? ""} />
          </AdminFormField>)}
          <div {...bankValidation.props("logoMediaId")} tabIndex={-1}>
            <MediaPicker disabled={busy} hint="Để trống thì website tự dùng logo có sẵn theo tên ngân hàng (MB, Techcombank, Vietcombank, BIDV…). Chỉ tải lên khi muốn thay; nên dùng PNG nền trong suốt, ảnh ngang." label="Logo ngân hàng" value={editing.draft.logoMediaId} onUploadingChange={handleUploadingChange} onChange={(logoMediaId) => setEditing((current) => current ? { ...current, draft: { ...current.draft, logoMediaId } } : current)} />
            {bankValidation.message("logoMediaId")}
          </div>
          <div {...bankValidation.props("qrMediaId")} tabIndex={-1}>
            <MediaPicker disabled={busy} hint="Ảnh mã QR nhận tiền (VietQR) tải từ ứng dụng ngân hàng, cắt sát mã. Khách quét để chuyển khoản đúng số tài khoản." label="Mã QR nhận tiền" value={editing.draft.qrMediaId} onUploadingChange={handleUploadingChange} onChange={(qrMediaId) => setEditing((current) => current ? { ...current, draft: { ...current.draft, qrMediaId } } : current)} />
            {bankValidation.message("qrMediaId")}
          </div>
        </fieldset>
      </form> : null}
    </AdminSidePanel>
  </div>;
}
