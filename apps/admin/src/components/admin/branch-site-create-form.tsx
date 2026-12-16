"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";

import { AdminApiError, requestAdminJson } from "@/lib/admin-api";
import { createBranchHomePage } from "@/lib/branch-home-page";
import { withEditorFrom } from "@/lib/editor-context";
import { reservedBranchPathProblem } from "@iorder/shared/server/settings/branch-sites.contract";
import { branchSiteIdPattern } from "@iorder/shared/server/shared/branch-site-paths";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { toSlug } from "@iorder/shared/server/shared/slug";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminCheckbox } from "./ui/admin-checkbox";
import { useAdminToast } from "./ui/admin-feedback";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminFormField } from "./ui/admin-form-field";
import { usePublicSiteUrl } from "./website-origin-context";

const createResponseSchema = z.object({ id: z.string(), version: expectedVersionSchema });

/** Mã gợi ý từ tên: chữ thường không dấu, bỏ gạch nối (mã không có gạch nối để tiền tố slug của các nhánh không lồng nhau), tối đa 30 ký tự. */
export function suggestBranchSiteId(name: string) {
  return toSlug(name).replace(/-/g, "").slice(0, 30);
}

/** Lý do mã nhánh không dùng được (dạng mã, trùng phần có sẵn của website, trùng nhánh đã có); null là dùng được. Trùng trang, sản phẩm hay chuyển hướng do Backend kiểm. */
export function branchSiteIdProblem(id: string, existingIds: readonly string[]) {
  if (!id) return "Nhập đường dẫn của website nhánh.";
  if (!branchSiteIdPattern.test(id)) return "Đường dẫn gồm 2–30 chữ thường không dấu hoặc số, bắt đầu bằng chữ, không có dấu cách hay gạch nối (ví dụ: company).";
  if (existingIds.includes(id)) return `Đã có website nhánh /${id} (kể cả nhánh đã xóa). Chọn đường dẫn khác.`;
  return reservedBranchPathProblem(id);
}

/**
 * Tạo website nhánh mới (CMS › Website nhánh, quyền settings.update): tên, đường dẫn /<mã> và có danh mục sản phẩm hay không. Sau khi tạo, nhánh có ngay
 * thư mục trên thanh bên (Trang website, Giao diện & điều hướng, Cài đặt website…); khách chỉ thấy website khi đã xuất bản trang chủ của nhánh.
 */
export function BranchSiteCreateForm({ canCreate, existingIds, version }: { canCreate: boolean; existingIds: string[]; version: number }) {
  const router = useRouter();
  const { show } = useAdminToast();
  const publicUrl = usePublicSiteUrl();
  const { can } = useAdminPermissions();
  const canCreateHome = can("pages.create");
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [id, setId] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [hasProducts, setHasProducts] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const nameProblem = name.trim().length < 2 ? "Nhập tên website nhánh (ít nhất 2 ký tự)." : null;
  const idProblem = branchSiteIdProblem(id, existingIds);
  const shownId = id || "ma-nhanh";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (nameProblem || idProblem) {
      show(nameProblem ?? idProblem ?? "", "error");
      return;
    }
    setBusy(true);
    try {
      const created = createResponseSchema.parse(await requestAdminJson("/api/v1/admin/branch-sites", "POST", { id, name: name.trim(), shortName: shortName.trim() || undefined, hasProducts, expectedVersion: version }, "Không thể tạo website nhánh."));
      // Có quyền tạo trang thì tạo luôn trang chủ nháp và mở trình chỉnh sửa; lỗi ở bước này không làm mất nhánh vừa tạo (vẫn có nút “Tạo trang chủ” ở màn nhánh).
      let homeId: string | null = null;
      if (canCreateHome) {
        try { homeId = await createBranchHomePage({ id: created.id, name: name.trim() }); } catch (error) { show(error instanceof Error ? `Đã tạo website nhưng chưa tạo được trang chủ: ${error.message}` : "Đã tạo website nhưng chưa tạo được trang chủ.", "warning"); }
      }
      if (homeId) show(`Đã tạo ${name.trim()} tại /${created.id} cùng trang chủ nháp. Soạn nội dung rồi xuất bản để khách xem được.`, "success");
      else if (!canCreateHome) show(`Đã tạo ${name.trim()} tại /${created.id}. Cần người có quyền tạo trang để tạo và xuất bản trang chủ.`, "success");
      router.push(homeId ? withEditorFrom(`/admin/pages/${homeId}`, created.id) : `/admin/branch-sites/${created.id}`);
      router.refresh();
    } catch (error) {
      show(error instanceof AdminApiError ? error.message : "Không thể tạo website nhánh.", "error");
      // Người khác vừa đổi danh sách nhánh (409): tải lại để có phiên bản mới.
      if (error instanceof AdminApiError && error.status === 409) router.refresh();
      setBusy(false);
    }
  }

  return <AdminCard aria-labelledby="branch-new-title" className="admin-branch-new">
    <div className="admin-branch-card__head">
      <span aria-hidden="true" className="admin-hub-shortcuts__icon"><Plus size={18} /></span>
      <div className="admin-branch-card__title">
        <h2 id="branch-new-title">Thêm website nhánh mới</h2>
        <p>Website nhánh nằm dưới một đường dẫn riêng của iOrder.vn (ví dụ /ev): có trang, header, chân trang và menu riêng, dùng chung thư viện ảnh, chuyển hướng URL, tên miền và tài khoản CMS.</p>
      </div>
    </div>
    {canCreate ? <form className="admin-branch-new__form" noValidate onSubmit={(event) => void submit(event)}>
      <div className="admin-form-grid">
        <AdminFormField error={submitted && nameProblem ? <span className="admin-form-error" role="alert">{nameProblem}</span> : null} id="branch-new-name" label="Tên website">
          <input aria-invalid={submitted && Boolean(nameProblem)} id="branch-new-name" maxLength={80} onChange={(event) => { setName(event.target.value); if (!idTouched) setId(suggestBranchSiteId(event.target.value)); }} placeholder="Ví dụ: iOrder Company" required value={name} />
        </AdminFormField>
        <AdminFormField hint="Tên gọn hiện trên nhãn CMS (ví dụ: Danh sách trang Company). Để trống thì dùng tên website." id="branch-new-short" label="Tên ngắn">
          <input id="branch-new-short" maxLength={30} onChange={(event) => setShortName(event.target.value)} placeholder="Ví dụ: Company" value={shortName} />
        </AdminFormField>
        <AdminFormField error={(submitted || idTouched) && idProblem ? <span className="admin-form-error" role="alert">{idProblem}</span> : null} hint="Đường dẫn cũng là mã của nhánh: trang chủ là /<mã>, trang con /<mã>/…, slug trang và sản phẩm của nhánh bắt đầu bằng <mã>-. Không đổi được sau khi tạo." id="branch-new-id" label="Đường dẫn">
          <input aria-invalid={(submitted || idTouched) && Boolean(idProblem)} id="branch-new-id" maxLength={30} onChange={(event) => { setIdTouched(true); setId(event.target.value.trim().toLowerCase()); }} pattern="[a-z][a-z0-9]{1,29}" placeholder="company" required value={id} />
        </AdminFormField>
        <AdminFormField id="branch-new-products" label="Danh mục sản phẩm">
          <AdminCheckbox checked={hasProducts} id="branch-new-products" onChange={(event) => setHasProducts(event.target.checked)}>Có danh mục sản phẩm riêng (/{shownId}/products)</AdminCheckbox>
        </AdminFormField>
      </div>
      <ul className="admin-branch-new__preview" aria-label="Đường dẫn của website nhánh">
        <li><span>Trang chủ</span><code>{publicUrl(`/${shownId}`)}</code></li>
        <li><span>Trang con</span><code>/{shownId}/gioi-thieu</code> ↔ slug <code>{shownId}-gioi-thieu</code></li>
        {hasProducts ? <li><span>Sản phẩm</span><code>/{shownId}/products/…</code> ↔ slug thiết bị <code>{shownId}-…</code></li> : null}
      </ul>
      <div className="admin-branch-new__actions">
        <AdminButton disabled={busy} leadingIcon={<Plus aria-hidden="true" size={16} />} type="submit" variant="primary">{busy ? "Đang tạo…" : canCreateHome ? "Tạo website và trang chủ nháp" : "Tạo website nhánh"}</AdminButton>
      </div>
    </form> : <p className="admin-branch-new__locked">Cần quyền sửa cài đặt để tạo website nhánh.</p>}
  </AdminCard>;
}
