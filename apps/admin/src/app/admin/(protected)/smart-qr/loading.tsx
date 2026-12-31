import { AdminPage } from "@/components/admin/ui/admin-page";

export default function SmartQrLoading() {
  return <AdminPage>
    <div aria-busy="true" className="admin-analytics-skeleton" role="status">
      <span className="admin-skeleton admin-skeleton--bar" />
      <span className="admin-skeleton admin-skeleton--card" />
      <span className="sr-only">Đang tải Smart QR…</span>
    </div>
  </AdminPage>;
}
