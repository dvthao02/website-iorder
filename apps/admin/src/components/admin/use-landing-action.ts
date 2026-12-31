"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type { LandingSettings, LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { useAdminToast } from "./ui/admin-feedback";

export const landingApi = (id: string, path = "") => `/api/v1/admin/landing-sites/${id}${path}`;

/** Đưa bản nháp lên mạng thành phiên bản mới; `note` ghi bản này từ đâu ra (tên gói .zip, tệp vừa sửa). Lần đầu máy chủ tự bật landing. */
export const publishLanding = ({ id, version }: Pick<LandingSiteDetail, "id" | "version">, note = "") => requestAdminJson(landingApi(id, "/releases"), "POST", { action: "publish", expectedVersion: version, note: note.slice(0, 300) }, "Chưa đưa lên mạng được.");
export const publishedMessage = (site: LandingSiteDetail) => site.liveReleaseNumber !== null && !site.isEnabled ? "Đã lưu bản mới. Landing page đang tắt nên khách chưa thấy."
  : site.domainVerified ? "Đã đưa lên mạng. Khách thấy bản mới ngay." : `Đã đưa lên mạng. Khách mở được khi ${site.domain ?? "tên miền"} nối xong với máy chủ.`;

/** Chạy một thao tác của màn Landing page: chặn bấm hai lần, báo kết quả bằng thông báo nổi rồi tải lại dữ liệu màn. Trả về true khi xong. */
export function useLandingAction() {
  const router = useRouter();
  const { show } = useAdminToast();
  const pending = useRef(false);
  const [busy, setBusy] = useState("");
  async function run(name: string, work: () => Promise<string | void>): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setBusy(name);
    try {
      const message = await work();
      if (message) show(message, "success");
      return true;
    } catch (error) {
      show(error instanceof TypeError ? "Không kết nối được máy chủ. Vui lòng thử lại." : error instanceof Error ? error.message : "Chưa thực hiện được. Vui lòng thử lại.", "error");
      return false;
    } finally {
      // Tải lại cả khi lỗi: thao tác nhiều bước (lưu rồi đưa lên) có thể đã xong bước đầu nên phiên bản dữ liệu đã đổi.
      router.refresh();
      pending.current = false;
      setBusy("");
    }
  }
  return { busy, run };
}

/** Cài đặt đang lưu của landing; mỗi phần của màn chỉ đổi phần của mình rồi gửi lại cả bộ. */
export const landingSettingsOf = (site: LandingSiteDetail): LandingSettings => ({
  name: site.name, domain: site.domain, isEnabled: site.isEnabled, entryPaths: site.entryPaths, redirectRules: site.redirectRules, notFoundMode: site.notFoundMode,
});
