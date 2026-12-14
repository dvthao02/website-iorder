import { redirect } from "next/navigation";

// Website iOrder.vn không còn trang Tổng quan riêng (thanh bên đã liệt kê mọi mục, số liệu ở Bảng điều khiển); đường dẫn cũ về Bảng điều khiển.
export default function WebsiteOverviewPage() {
  redirect("/admin");
}
