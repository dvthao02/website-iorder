"use client";

import { useEffect } from "react";

import { useAdminToast } from "./ui/admin-feedback";

/** Báo một thông báo nổi (toast) khi trang Thống kê truy cập dựng xong: lỗi hoặc thiếu số liệu không hiện thành khung trong trang mà nổi lên rồi tự tắt. Không vẽ gì. */
export function AnalyticsToast({ message, tone = "warning" }: { message: string; tone?: "warning" | "error" | "info" }) {
  const toast = useAdminToast();
  useEffect(() => { toast.show(message, tone); }, [message, tone, toast]);
  return null;
}
