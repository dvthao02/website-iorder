"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

import { readAdminJson } from "@/lib/admin-api";
import { mediaAssetSchema } from "@iorder/shared/server/media/media.contract";

type FetchedThumb = { id: string; url: string | null };

/**
 * Giá trị cho `AdminSummaryItem`: hình thu nhỏ của tệp đã chọn trong Thư viện kèm nhãn chữ (ví dụ “Đã chọn logo”).
 * Chưa tải xong hoặc tệp không phải ảnh thì chỉ hiện nhãn chữ.
 */
export function AdminMediaSummary({ label, mediaId }: { label: string; mediaId: string }) {
  const [fetched, setFetched] = useState<FetchedThumb | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/v1/admin/media/${encodeURIComponent(mediaId)}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = await readAdminJson(response);
        const asset = mediaAssetSchema.safeParse(response.ok ? payload?.asset : null);
        setFetched({ id: mediaId, url: asset.success && asset.data.mimeType.startsWith("image/") ? asset.data.url : null });
      })
      .catch(() => { if (!controller.signal.aborted) setFetched({ id: mediaId, url: null }); });
    return () => controller.abort();
  }, [mediaId]);
  const url = fetched?.id === mediaId ? fetched.url : null;
  return <span className="admin-media-summary">
    {url ? <span className="admin-media-summary__thumb"><Image alt="" height={56} src={url} width={120} /></span> : null}
    <span>{label}</span>
  </span>;
}
