"use client";

import { useParams } from "next/navigation";
import { useT } from "@/components/site/messages-provider";
import { SiteStatusMessage } from "@/components/site/site-status-message";

// Lỗi trong website nhánh: nút về trang chủ của nhánh (/<mã>).
export default function BranchError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useT();
  const { site } = useParams<{ site?: string }>();
  return <SiteStatusMessage homeHref={site ? `/${site}` : "/"} description={t("status.error.description")} eyebrow={t("status.error.eyebrow")} kind="error" onRetry={() => retry()} title={t("status.error.title")} />;
}
