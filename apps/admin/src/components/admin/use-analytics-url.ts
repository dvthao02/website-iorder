"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/** Đổi tham số trên địa chỉ của trang Thống kê truy cập (trang, tìm kiếm, sắp xếp…): trạng thái nằm trong URL nên chia sẻ, tải lại và nút Quay lại đều giữ nguyên. */
export function useAnalyticsUrl() {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [pending, startTransition] = useTransition();
  const push = (change: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(current.toString());
    change(params);
    const text = params.toString();
    startTransition(() => router.push(text ? `${pathname}?${text}` : pathname, { scroll: false }));
  };
  return { push, pending, params: current };
}
