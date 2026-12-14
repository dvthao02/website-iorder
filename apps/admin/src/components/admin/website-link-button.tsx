"use client";

import { ExternalLink } from "lucide-react";

import { AdminButton } from "./ui/admin-button";
import { useWebsiteUrl } from "./website-origin-context";

/** Nút mở một đường dẫn của website (đúng tên miền website của môi trường đang chạy) trong thẻ mới. */
export function WebsiteLinkButton({ children, path }: { children: string; path: string }) {
  const websiteUrl = useWebsiteUrl();
  return <AdminButton href={websiteUrl(path)} leadingIcon={<ExternalLink aria-hidden="true" size={16} />} target="_blank" variant="secondary">{children}</AdminButton>;
}
