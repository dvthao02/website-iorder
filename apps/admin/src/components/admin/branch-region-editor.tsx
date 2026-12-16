"use client";

import { useEffect, useState } from "react";
import { z } from "zod";

import { requestAdminJson } from "@/lib/admin-api";
import { navigationTargetSchema, type NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";
import type { BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";
import type { BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { BranchFrameFields, branchGroupPart, saveResponseSchema, useBranchFrameForm, type BranchAppearancePart } from "./branch-frame-form";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminEditPanel } from "./ui/admin-edit-panel";
import { AdminNotice } from "./ui/admin-feedback";
import { AdminSidePanel } from "./ui/admin-side-panel";

const targetsResponseSchema = z.object({ targets: z.array(navigationTargetSchema) });
type Loaded = { frame: BranchSiteFrame; version: number; targets: NavigationTarget[] };

/**
 * Sửa nhanh Header / Footer của website nhánh ngay trong trình soạn trang: khung trượt bên phải, không rời trang đang soạn. Tải khung khi mở,
 * lưu bằng cùng hook với màn Giao diện & điều hướng, lưu xong báo `onSaved` để bản xem trước tải lại.
 */
export function BranchRegionEditor({ onClose, onSaved, part, siteId }: { onClose: () => void; onSaved: () => void; part: BranchAppearancePart; siteId: BranchSiteId }) {
  const [loaded, setLoaded] = useState<Loaded | "error" | null>(null);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      requestAdminJson(`/api/v1/admin/branch-sites/${siteId}/frame`, "GET", undefined, "Không đọc được cài đặt website nhánh.", { cache: "no-store" }),
      requestAdminJson("/api/v1/admin/navigation/targets", "GET", undefined, "Không đọc được danh sách trang.", { cache: "no-store" }).catch(() => ({ targets: [] })),
    ]).then(([frameBody, targetsBody]) => {
      const frame = saveResponseSchema.safeParse(frameBody);
      const targets = targetsResponseSchema.safeParse(targetsBody);
      if (!cancelled) setLoaded(frame.success ? { frame: frame.data.frame, version: frame.data.version, targets: targets.success ? targets.data.targets : [] } : "error");
    }).catch(() => { if (!cancelled) setLoaded("error"); });
    return () => { cancelled = true; };
  }, [siteId]);

  if (!loaded || loaded === "error") {
    return <AdminSidePanel className="admin-side-panel--w50" isOpen label="Sửa nhanh website nhánh" onClose={onClose}>
      <div className="admin-list-manager__form">
        {loaded === "error"
          ? <><AdminNotice tone="warning">Không tải được cài đặt của website nhánh. Thử lại hoặc mở màn Giao diện & điều hướng của nhánh.</AdminNotice><AdminButton onClick={onClose} variant="secondary">Đóng</AdminButton></>
          : <p className="admin-help" role="status">Đang tải…</p>}
      </div>
    </AdminSidePanel>;
  }
  return <RegionForm frame={loaded.frame} onClose={onClose} onSaved={onSaved} part={part} siteId={siteId} targets={loaded.targets} version={loaded.version} />;
}

function RegionForm({ frame, onClose, onSaved, part, siteId, targets, version }: { frame: BranchSiteFrame; onClose: () => void; onSaved: () => void; part: BranchAppearancePart; siteId: BranchSiteId; targets: NavigationTarget[]; version: number }) {
  const state = useBranchFrameForm({ siteId, part, initial: frame, initialVersion: version });
  const { confirm } = useAdminConfirm();
  const cancel = async () => {
    if (state.busy) return;
    if (state.isDirty && !await confirm({ cancelLabel: "Tiếp tục sửa", confirmLabel: "Bỏ thay đổi", message: "Các thay đổi chưa lưu trong khung này sẽ bị bỏ.", title: "Bỏ thay đổi chưa lưu?", tone: "danger" })) return;
    state.discard();
    onClose();
  };
  const name = part === "header" ? "Header" : "Footer";
  return <AdminEditPanel busy={state.busy} canUpdate={state.canUpdate} dirty={state.isDirty} id={`branch-region-${siteId}-${part}`} isOpen note="Lưu xong, bản xem trước tự cập nhật. Chưa lưu thì website chưa đổi." onCancel={() => void cancel()} onSubmit={(event) => void state.save(event, onSaved)} pending={state.uploading} saveLabel="Lưu" size="md" title={`Sửa ${name} ${state.site.shortName}`}>
    {state.validation.summary}
    <BranchFrameFields showGroup={(group) => branchGroupPart[group] === part} state={state} targets={targets} withTitles />
  </AdminEditPanel>;
}
