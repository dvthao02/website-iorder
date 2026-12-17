"use client";

import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";

import { AdminApiError, requestAdminJson } from "../../lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminNotice } from "./ui/admin-feedback";

// Trang Google chuyển về sau khi bạn cấp (hoặc từ chối) quyền: gửi mã sang Backend để đổi lấy token rồi quay về màn đã bắt đầu.
// Dùng chung cho "Kết nối Gmail" và "Đăng nhập Google" của Search Console (cùng địa chỉ quay lại đã đăng ký ở Google Cloud);
// `state` của Search Console bắt đầu bằng "sc." (search-console.connect.contract.ts).

const flows = {
  gmail: { endpoint: "/api/v1/admin/gmail", done: "/admin/integrations/gmail?gmail=connected", back: "/admin/integrations/gmail", backLabel: "Quay lại Gmail báo liên hệ", denied: "Bạn đã từ chối cấp quyền nên chưa kết nối được Gmail.", retry: "Bấm Kết nối Gmail để thử lại.", fallback: "Không hoàn tất được kết nối Gmail.", busy: "Đang hoàn tất kết nối Gmail…" },
  searchConsole: { endpoint: "/api/v1/admin/search-console/connect", done: "/admin/search-console?gsc=connected", back: "/admin/search-console", backLabel: "Quay lại Google Search Console", denied: "Bạn đã từ chối cấp quyền nên chưa kết nối được Google Search Console.", retry: "Bấm Đăng nhập Google để thử lại.", fallback: "Không hoàn tất được kết nối Google Search Console.", busy: "Đang kết nối Google Search Console: xác minh website, thêm vào Search Console và gửi sơ đồ trang (có thể mất nửa phút)…" },
} as const;

export function GmailCallback({ code, state, error }: { code?: string; state?: string; error?: string }) {
  const router = useRouter();
  const started = useRef(false);
  const flow = state?.startsWith("sc.") ? flows.searchConsole : flows.gmail;
  const invalid = Boolean(error) || !code || !state;
  const [failure, setFailure] = useState<string | null>(error ? error === "access_denied" ? flow.denied : "Google không hoàn tất việc cấp quyền. Thử kết nối lại." : !code || !state ? `Liên kết không hợp lệ. ${flow.retry}` : null);

  useEffect(() => {
    // Strict Mode chạy effect hai lần ở bản dev: mã cấp quyền chỉ dùng được một lần.
    if (started.current || invalid) return;
    started.current = true;
    requestAdminJson(flow.endpoint, "POST", { action: "finish", code, state }, flow.fallback, { cache: "no-store" })
      .then(() => router.replace(flow.done))
      .catch((requestError: unknown) => setFailure(requestError instanceof AdminApiError ? requestError.message : "Không kết nối được máy chủ. Thử lại sau."));
  }, [code, flow, invalid, router, state]);

  if (failure) return <div className="admin-status-stack">
    <AdminNotice tone="error">{failure}</AdminNotice>
    <div><AdminButton href={flow.back} variant="primary">{flow.backLabel}</AdminButton></div>
  </div>;
  return <p aria-busy="true" className="admin-dashboard__empty">{flow.busy}</p>;
}
