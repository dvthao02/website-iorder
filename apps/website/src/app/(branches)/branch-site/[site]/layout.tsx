import type { ReactNode } from "react";
import { BranchSiteLayout } from "@/components/site/branch/branch-site-layout";

export const revalidate = 0;

// Route chung của mọi website nhánh (iOrder EV ở /ev và nhánh tạo ở CMS). Khách không mở thẳng /branch-site/<mã>: proxy.ts đưa /<mã>/… về đây
// (địa chỉ trên trình duyệt giữ nguyên /<mã>/…). Nội dung dùng khuôn chung ở components/site/branch.
export default async function BranchLayout({ children, params }: { children: ReactNode; params: Promise<{ site: string }> }) {
  return <BranchSiteLayout siteId={(await params).site}>{children}</BranchSiteLayout>;
}
