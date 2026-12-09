import { AdminPage } from "@/components/admin/ui/admin-page";

/** Khung chờ của Thống kê truy cập: cùng bố cục với trang thật (thanh trạng thái, tab, bộ lọc, chỉ số, biểu đồ) để không nhảy bố cục khi dữ liệu về. */
export default function AnalyticsLoading() {
  return <AdminPage className="admin-analytics">
    <div aria-busy="true" aria-label="Đang tải thống kê truy cập" className="admin-analytics-skeleton" role="status">
      <span className="admin-skeleton admin-skeleton--bar" />
      <span className="admin-skeleton admin-skeleton--bar" />
      <div className="admin-analytics-kpis">{Array.from({ length: 5 }, (_, index) => <span className="admin-skeleton admin-skeleton--kpi" key={index} />)}</div>
      <div className="admin-analytics-row"><span className="admin-skeleton admin-skeleton--card is-wide" /><span className="admin-skeleton admin-skeleton--card" /></div>
      <div className="admin-analytics-row"><span className="admin-skeleton admin-skeleton--card" /><span className="admin-skeleton admin-skeleton--card is-wide" /></div>
      <span className="sr-only">Đang tải…</span>
    </div>
  </AdminPage>;
}
