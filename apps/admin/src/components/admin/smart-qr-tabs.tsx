"use client";

import { AdminRouteTabs } from "./ui/admin-route-tabs";

export const smartQrListHref = "/admin/smart-qr";
export const smartQrEditHref = (id: string) => `${smartQrListHref}/${id}`;
export const smartQrStatsHref = (id: string) => `${smartQrListHref}/${id}/stats`;
export const smartQrCrumbs = [{ label: "Smart QR", href: smartQrListHref }];

export function SmartQrTabs({ id, value }: { id: string; value: "settings" | "stats" }) {
  return <AdminRouteTabs ariaLabel="Phần của mã QR" items={[{ label: "Cấu hình", value: "settings", href: smartQrEditHref(id) }, { label: "Thống kê", value: "stats", href: smartQrStatsHref(id) }]} value={value} />;
}
