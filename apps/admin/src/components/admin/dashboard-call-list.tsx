"use client";

import Link from "next/link";

import { formatTimeAgo } from "@iorder/shared/server/shared/relative-time";
import { useNowMinute } from "@/lib/use-now";

import { LeadPhoneActions, LeadWaiting, phoneLinks, type Lead } from "./leads-parts";
import { AdminCard } from "./ui/admin-card";

/** Việc gấp nhất trên Bảng điều khiển: khách chưa được liên hệ, gọi ngay tại đây. `leads` null = không tải được. */
export function DashboardCallList({ leads, total }: { leads: Lead[] | null; total: number }) {
  const now = useNowMinute();
  return <AdminCard>
    <header>
      <div><h2>Khách cần gọi</h2>{total ? <p>{total} khách chưa được liên hệ, người chờ lâu nhất ở trên</p> : null}</div>
      <Link href={total ? "/admin/leads?status=new" : "/admin/leads"}>{total > (leads?.length ?? 0) ? `Xem cả ${total} khách` : "Xem danh sách"}</Link>
    </header>
    {leads === null ? <p className="admin-dashboard__empty">Chưa tải được danh sách khách. Mở mục Khách hàng tiềm năng để xem.</p>
      : leads.length === 0 ? <p className="admin-dashboard__empty">Không còn khách nào chờ gọi.</p>
        : <ul className="admin-call-list__list">{leads.map((lead) => <li key={lead.id}>
          <div className="admin-call-list__who">
            <span className="admin-call-list__name"><Link href={`/admin/leads?open=${lead.id}`}>{lead.name}</Link><span>{phoneLinks(lead.phone).text}</span><LeadWaiting lead={lead} /></span>
            <small>{[lead.context?.name ?? lead.need, lead.businessModel, now ? `gửi ${formatTimeAgo(new Date(lead.createdAt), new Date(now))}` : null].filter(Boolean).join(" · ")}</small>
          </div>
          <LeadPhoneActions labeled raw={lead.phone} />
        </li>)}</ul>}
  </AdminCard>;
}
