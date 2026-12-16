import type { ReactNode } from "react";
import type { Metadata } from "next";
import { BranchSiteLayout } from "@/components/site/branch/branch-site-layout";
import { getBranchSiteFrame, getMediaById } from "@/lib/backend";

export const revalidate = 0;

// Biểu tượng tab riêng của website nhánh (CMS › Website nhánh › Giao diện & điều hướng › Biểu tượng tab); chưa chọn thì giữ biểu tượng của website chính.
export async function generateMetadata({ params }: { params: Promise<{ site: string }> }): Promise<Metadata> {
  const frame = await getBranchSiteFrame((await params).site);
  const icon = frame.faviconMediaId ? await getMediaById(frame.faviconMediaId) : null;
  return icon ? { icons: { icon: icon.url, shortcut: icon.url, apple: icon.url } } : {};
}

// Route chung của mọi website nhánh (iOrder EV ở /ev và nhánh tạo ở CMS). Khách không mở thẳng /branch-site/<mã>: proxy.ts đưa /<mã>/… về đây
// (địa chỉ trên trình duyệt giữ nguyên /<mã>/…). Nội dung dùng khuôn chung ở components/site/branch.
export default async function BranchLayout({ children, params }: { children: ReactNode; params: Promise<{ site: string }> }) {
  return <BranchSiteLayout siteId={(await params).site}>{children}</BranchSiteLayout>;
}
