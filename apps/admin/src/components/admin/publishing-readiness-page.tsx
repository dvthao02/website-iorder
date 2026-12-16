import { AdminPage } from "@/components/admin/ui/admin-page";
import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";

import { AdminPageBarHelp, AdminPageBarMeta } from "@/components/admin/ui/admin-page-bar";
import { SeoAuditPanel } from "@/components/admin/seo-audit-panel";
import { getPublishingReadiness, getSeoAudit } from "@/lib/backend";

export async function PublishingReadinessPage() {
  const [items, seoAudit] = await Promise.all([getPublishingReadiness(), getSeoAudit()]);
  const pending = items.filter((item) => item.status !== "ready");
  const passed = items.filter((item) => item.status === "ready");

  return <AdminPage>
    <h1 className="sr-only">Kiểm tra trước xuất bản</h1>
    <AdminPageBarMeta>{passed.length}/{items.length} mục đạt</AdminPageBarMeta>
    <AdminPageBarHelp>Kiểm tra cấu hình và nội dung quan trọng trước khi đưa website vào vận hành.</AdminPageBarHelp>
    {/* Việc cần làm đứng đầu; mục đã đạt chỉ cần liếc qua nên xếp gọn thành lưới. */}
    {pending.length ? <section aria-labelledby="readiness-pending" className="admin-readiness">
      <h2 id="readiness-pending">Cần xử lý ({pending.length})</h2>
      <div className="admin-check-list">{pending.map(item => <Link href={item.href} key={item.id}>
        <span className="admin-status" />
        <span><strong>{item.label}</strong><small>{item.detail}</small></span>
        <span className="admin-check-list__action">Mở để sửa</span>
        <ChevronRight aria-hidden="true" className="admin-check-list__go" size={16} />
      </Link>)}</div>
    </section> : null}
    {passed.length ? <section aria-labelledby="readiness-passed" className="admin-readiness">
      <h2 id="readiness-passed">{pending.length ? `Đã đạt (${passed.length})` : "Mọi mục đều đạt"}</h2>
      <ul className="admin-readiness__passed">{passed.map(item => <li key={item.id}><Link href={item.href}>
        <Check aria-hidden="true" size={16} />
        <span><strong>{item.label}</strong><small>{item.detail}</small></span>
      </Link></li>)}</ul>
    </section> : null}
    {seoAudit ? <SeoAuditPanel audit={seoAudit} /> : null}
  </AdminPage>;
}
