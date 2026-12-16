import type { ListingPageSlug } from "@iorder/shared/server/pages/pages.contract";

// Màn quản lý module tương ứng với từng trang danh sách: nút "Quay lại" của editor trang
// đưa người vận hành về đúng chỗ họ mở ra.
export const listingPageModuleHref: Record<ListingPageSlug, string> = {
  "listing-news": "/admin/news",
  "listing-equipment": "/admin/equipment",
  "listing-support": "/admin/resources",
  "listing-guides": "/admin/guides",
  "listing-software": "/admin/products?type=software",
  "listing-solution": "/admin/products?type=solution",
};

// Tên module sở hữu trang danh sách, để giải thích "danh sách lấy từ đâu".
export const listingPageModuleLabel: Record<ListingPageSlug, string> = {
  "listing-news": "Tin tức",
  "listing-equipment": "Thiết bị",
  "listing-support": "Tệp cài đặt",
  "listing-guides": "Hướng dẫn sử dụng",
  "listing-software": "Phần mềm iOrder",
  "listing-solution": "Giải pháp",
};

// Nội dung nằm trong từng trang danh sách được sửa ở đâu: editor trang danh sách chỉ sửa phần đầu và bố cục,
// còn danh sách và trang chi tiết lấy dữ liệu từ các mục quản lý này.
export const listingContentSources: Record<ListingPageSlug, ReadonlyArray<{ label: string; href: string }>> = {
  "listing-news": [{ label: "Tin tức", href: "/admin/news" }, { label: "Chuyên mục & Thẻ", href: "/admin/taxonomy" }],
  "listing-equipment": [{ label: "Thiết bị", href: "/admin/equipment" }],
  "listing-support": [{ label: "Tệp cài đặt", href: "/admin/resources" }],
  "listing-guides": [{ label: "Hướng dẫn sử dụng", href: "/admin/guides" }],
  "listing-software": [{ label: "Phần mềm iOrder", href: "/admin/products?type=software" }],
  "listing-solution": [{ label: "Giải pháp", href: "/admin/products?type=solution" }],
};
