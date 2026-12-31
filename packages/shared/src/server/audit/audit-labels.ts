export const auditEntityLabels: Record<string, string> = {
  page: "Trang website", post: "Bài viết", offering: "Sản phẩm/Giải pháp",
  equipment: "Thiết bị", equipment_group: "Nhóm thiết bị", media: "Hình ảnh và tệp",
  partner: "Đối tác", testimonial: "Đánh giá", support_download: "Tệp hỗ trợ",
  contact_lead: "Liên hệ khách hàng", user: "Tài khoản", menu: "Menu điều hướng",
  category: "Chuyên mục", tag: "Thẻ", author: "Tác giả", redirect: "Chuyển hướng",
  site_setting: "Cấu hình website", site_profile: "Thông tin doanh nghiệp", backup: "Sao lưu & phục hồi", audit: "Nhật ký hoạt động", error_log: "Nhật ký lỗi", maintenance: "Dọn dữ liệu", translation: "Bản dịch", role: "Vai trò", secure_setting: "Khóa API", seo_target_keyword: "Từ khóa mục tiêu", landing_site: "Landing page", smart_qr: "Smart QR",
};
const actionSubjects: Record<string, string> = {
  ...auditEntityLabels, lead: "Liên hệ khách hàng", navigation: "Menu điều hướng",
  profile: "Thông tin doanh nghiệp", publishing_config: "SEO và xuất bản",
  footer_config: "Chân trang website", ev_site: "Website iOrder EV", external_links: "Liên kết ngoài", consult_popup: "Cửa sổ tư vấn", consult_form: "Biểu mẫu tư vấn", promotion_popup: "Quảng cáo", catalog_content: "Nội dung danh mục", listing_content: "Nội dung trang danh sách",
};
const verbs: Record<string, string> = {
  create: "Tạo", update: "Cập nhật", delete: "Xóa", archive: "Lưu trữ", restore: "Khôi phục",
  upload: "Tải lên", delete_queue: "Đưa vào hàng đợi xóa", status_update: "Cập nhật trạng thái", note_update: "Cập nhật ghi chú", assign: "Giao việc", merge: "Gộp", contact_update: "Sửa thông tin", password_change: "Đổi mật khẩu", export: "Xuất dữ liệu",
  rewrite_links: "Cập nhật liên kết", lock: "Khóa", unlock: "Mở khóa",
};
// Thao tác tự nói đủ nghĩa, không cần ghép "· Tài khoản".
const actionOverrides: Record<string, string> = {
  "secret.set": "Lưu khóa API", "secret.clear": "Xóa khóa API", "secret.reauth_failed": "Xác nhận mật khẩu thất bại khi đổi khóa API", "secret.master_key_created": "Tạo khóa chủ mã hóa",
  "branch_site.create": "Tạo website nhánh", "branch_site.enable": "Bật website nhánh", "branch_site.disable": "Tắt website nhánh", "branch_site.recreate": "Tạo lại website nhánh", "branch_site.delete": "Xóa website nhánh", "branch_site.remove": "Gỡ website nhánh đã xóa khỏi danh sách",
  "landing_site.files": "Sửa mã nguồn landing page", "landing_site.publish": "Đưa landing page lên mạng", "landing_site.activate": "Quay lại phiên bản cũ của landing page", "landing_site.remove_release": "Xóa phiên bản cũ của landing page",
  "gmail.connect": "Kết nối Gmail", "gmail.disconnect": "Ngắt kết nối Gmail", "gmail.settings_update": "Đổi cài đặt Gmail báo liên hệ mới", "gmail.test_send": "Gửi thư thử qua Gmail", "search_console.connect": "Đăng nhập Google cho Search Console", "search_console.setup": "Tự thiết lập Search Console (xác minh, thêm website, gửi sitemap)", "search_console.disconnect": "Ngắt kết nối Google Search Console", "search_console.sitemap_remove": "Gỡ sơ đồ trang cũ khỏi Google Search Console",
  "user.login": "Đăng nhập", "user.login_failed": "Đăng nhập thất bại (sai mật khẩu)", "user.logout": "Đăng xuất",
  "backup.run": "Chạy sao lưu", "backup.restore": "Phục hồi dữ liệu", "backup.delete": "Xóa bản sao lưu", "backup.export": "Tải bản sao lưu về", "backup.upload": "Tải bản sao lưu lên",
  "backup.history_clear": "Xóa lịch sử sao lưu", "audit.purge": "Xóa nhật ký hoạt động", "backup.keep_update": "Đổi số bản sao lưu giữ lại", "seo_target_keyword.create": "Thêm cụm từ khóa mục tiêu", "seo_target_keyword.delete": "Xóa cụm từ khóa mục tiêu", "maintenance.media_cleanup": "Dọn tệp trong thùng rác", "maintenance.content_cleanup": "Dọn thùng rác nội dung", "translations.import": "Nhập bản dịch", "translations.locales": "Đổi danh sách ngôn ngữ",
};
export function auditEntityLabel(code: string) {
  return Object.hasOwn(auditEntityLabels, code) ? auditEntityLabels[code] : code;
}
export function auditActionLabel(code: string) {
  if (Object.hasOwn(actionOverrides, code)) return actionOverrides[code];
  const [subject, verb, extra] = code.split(".");
  if (extra !== undefined || !Object.hasOwn(actionSubjects, subject) || !Object.hasOwn(verbs, verb)) return code;
  return `${verbs[verb]} · ${actionSubjects[subject]}`;
}
export function auditLabelSearchCodes(query: string) {
  if (!query) return { entityTypes: [], actions: [] };
  const keyword = query.normalize("NFC").toLocaleLowerCase("vi-VN");
  const matches = (label: string) => label.normalize("NFC").toLocaleLowerCase("vi-VN").includes(keyword);
  const entityTypes = Object.entries(auditEntityLabels).filter(([, label]) => matches(label)).map(([code]) => code);
  const actions = [...Object.keys(actionOverrides), ...Object.keys(actionSubjects).flatMap(subject => Object.keys(verbs).map(verb => `${subject}.${verb}`))].filter(code => matches(auditActionLabel(code)));
  return { entityTypes, actions };
}

const fieldLabels: Record<string, string> = {
  site: "Website nhánh", path: "Đường dẫn", shortName: "Tên ngắn", hasProducts: "Có mục sản phẩm", pages: "Trang", products: "Sản phẩm", groups: "Nhóm", menuItems: "Mục menu", redirects: "Chuyển hướng", links: "Liên kết nội bộ",
  androidUrl: "Link Android", iosUrl: "Link iOS", defaultUrl: "URL mặc định", style: "Kiểu mã QR",
  title: "Tiêu đề", name: "Tên", slug: "Đường dẫn", status: "Trạng thái", summary: "Tóm tắt", excerpt: "Mô tả ngắn",
  content: "Nội dung", body: "Nội dung", blocks: "Khối nội dung", seoTitle: "Tiêu đề SEO", seoDescription: "Mô tả SEO",
  canonicalUrl: "URL chuẩn", coverMediaId: "Ảnh bìa", mediaId: "Tệp", publishedAt: "Ngày xuất bản", scheduledAt: "Hẹn giờ",
  isEnabled: "Hiển thị", sortOrder: "Thứ tự", fullName: "Họ tên", username: "Tên đăng nhập", email: "Email",
  roleIds: "Vai trò", roles: "Vai trò", permissions: "Quyền", altText: "Mô tả ảnh", priceVnd: "Giá",
  modelCode: "Mã model", brand: "Thương hiệu", groupId: "Nhóm", categoryIds: "Chuyên mục", tagIds: "Thẻ", sourcePath: "Đường dẫn cũ",
  destinationPath: "Đường dẫn mới", statusCode: "Mã chuyển hướng", items: "Danh sách mục", rows: "Số dòng",
  query: "Từ khóa", type: "Loại", description: "Mô tả", phone: "Điện thoại", address: "Địa chỉ", url: "Liên kết",
  passwordChanged: "Mật khẩu", role: "Vai trò", parentId: "Chuyên mục cha", facebook: "Facebook", youtube: "YouTube", zalo: "Zalo", tiktok: "TikTok",
  key: "Khóa", configured: "Đã cấu hình", mode: "Cách xóa",
  kind: "Loại", deletedAt: "Xóa khỏi CMS", logoMediaId: "Logo", avatarMediaId: "Ảnh đại diện", websiteUrl: "Website",
  authorName: "Tác giả / người đánh giá", authorRole: "Chức vụ", company: "Công ty", quote: "Nội dung đánh giá", rating: "Số sao",
  fileMediaId: "Tệp", icon: "Biểu tượng", meta: "Thông tin phụ", warrantyMonths: "Bảo hành", isFeatured: "Nổi bật",
  specificationGroups: "Thông số kỹ thuật", features: "Tính năng", benefits: "Lợi ích", authorId: "Tài khoản tạo bài", authorProfileId: "Tác giả (hồ sơ)", jobTitle: "Chức danh", bio: "Giới thiệu", profileUrl: "Trang cá nhân", authorTitle: "Chức danh tác giả", authorUrl: "Trang cá nhân tác giả", availability: "Tình trạng hàng", extraMediaIds: "Ảnh thêm",
  promotionStartAt: "Bắt đầu khuyến mãi", promotionEndAt: "Kết thúc khuyến mãi", template: "Mẫu trang", label: "Nhãn", href: "Liên kết",
  companyName: "Tên doanh nghiệp", brandName: "Tên thương hiệu", ctaLabel: "Nút trên header", ctaUrl: "Liên kết nút trên header", backLabel: "Chữ liên kết về iOrder", backUrl: "Liên kết về iOrder", legalName: "Tên pháp lý", taxCode: "Mã số thuế", hotline: "Hotline", supportEmail: "Email hỗ trợ", salesEmail: "Email kinh doanh",
  workingHours: "Giờ làm việc", bankAccounts: "Tài khoản ngân hàng", siteUrl: "Địa chỉ website", defaultTitle: "Tiêu đề mặc định", defaultDescription: "Mô tả mặc định",
  showCompanyInfo: "Hiện thông tin doanh nghiệp", showDescription: "Hiện mô tả", showContact: "Hiện liên hệ", showSocials: "Hiện mạng xã hội", showNavigation: "Hiện menu", showAddresses: "Hiện địa chỉ", showAppDownloads: "Hiện nút tải ứng dụng", showCopyright: "Hiện bản quyền", copyrightName: "Tên chủ sở hữu bản quyền", developerName: "Đơn vị phát triển", developerUrl: "Liên kết đơn vị phát triển", showDmca: "Hiện bảo vệ bản quyền", dmcaLabel: "Tên chứng nhận bản quyền", dmcaUrl: "Liên kết chứng nhận bản quyền",
  allowSearchIndexing: "Cho phép tìm kiếm", defaultOgMediaId: "Ảnh chia sẻ mặc định", originalName: "Tên tệp", caption: "Chú thích", mimeType: "Loại tệp",
  stamp: "Bản sao lưu", databaseBytes: "Dung lượng", fromStamp: "Phục hồi từ bản", preBackupStamp: "Bản sao lưu an toàn",
  showBankAccounts: "Hiện tài khoản ngân hàng", profileOrder: "Thứ tự khối giới thiệu", subOrder: "Thứ tự dải thông tin", layout: "Bố cục", seo: "SEO",
  actionLabel: "Chữ trên nút", actionUrl: "Liên kết của nút", enabled: "Bật / tắt", hidden: "Ẩn", delaySeconds: "Số giây chờ trước khi hiện", repeatDays: "Số ngày hiện lại", scrollPercent: "Cuộn tới mức nào thì hiện",
  cc: "Địa chỉ nhận bản sao", locale: "Ngôn ngữ", locales: "Danh sách ngôn ngữ", created: "Số mục thêm mới", updated: "Số mục cập nhật", fileSize: "Dung lượng",
  scope: "Phạm vi xóa", deleted: "Số dòng đã xóa", cleared: "Số dòng đã xóa", retained: "Giữ lại vì còn được dùng", bytes: "Dung lượng giải phóng", keepDays: "Giữ lại (ngày)", cutoff: "Xóa các dòng trước", filter: "Bộ lọc", selectedCount: "Số dòng đã chọn",
};
// Trường kỹ thuật thay đổi ở mọi lần lưu, không giúp người đọc nhật ký.
const technicalFields = new Set(["version", "updatedAt", "updatedBy", "createdAt", "id", "draftVersion", "storageKey"]);
export function auditFieldLabels(fields: readonly string[]) {
  return fields.filter(field => !technicalFields.has(field)).map(field => Object.hasOwn(fieldLabels, field) ? fieldLabels[field] : field);
}
