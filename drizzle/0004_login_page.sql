-- Trang "Đăng nhập iOrder" (/login) trên website: trang công khai để Google hiển thị khi khách tìm "đăng nhập iorder", có nút dẫn sang app.iorder.vn.
-- Trang đăng nhập thật của app không đặt ở đây. Chỉ thêm khi chưa có trang slug "login"; người vận hành sửa chữ ở CMS › Trang.
WITH new_page AS (
  INSERT INTO "pages" ("title", "slug", "template", "status", "draft_version", "seo_title", "seo_description", "published_at")
  SELECT 'Đăng nhập iOrder', 'login', 'default', 'published', 0, 'Đăng nhập iOrder',
    'Đăng nhập tài khoản iOrder để quản lý bán hàng, đơn hàng và cửa hàng của bạn.', now()
  WHERE NOT EXISTS (SELECT 1 FROM "pages" WHERE "slug" = 'login' AND "deleted_at" IS NULL)
  RETURNING "id"
)
INSERT INTO "page_blocks" ("page_id", "type", "sort_order", "data")
SELECT "id", 'hero', 0, '{"eyebrow": "Tài khoản", "title": "Đăng nhập iOrder", "description": "Đăng nhập tài khoản iOrder để quản lý bán hàng, đơn hàng và cửa hàng của bạn.", "primaryAction": {"label": "Đăng nhập vào hệ thống", "href": "https://app.iorder.vn/login"}, "secondaryAction": {"label": "Đăng ký dùng thử", "href": "https://app.iorder.vn/register-trial"}, "mediaId": null, "layout": "centered", "highlights": [], "footnote": null, "slides": [], "extraMediaIds": [], "tone": null, "panels": []}'::jsonb
FROM new_page;
