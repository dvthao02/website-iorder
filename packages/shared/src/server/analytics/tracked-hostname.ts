/**
 * Tên miền duy nhất được tính vào thống kê truy cập (biến môi trường ANALYTICS_HOSTNAME, ví dụ "iorder.vn"); không đặt thì tính mọi tên miền.
 * Dùng ở ba nơi cho cùng một phạm vi: script Umami (`data-domains`: chỉ ghi khi khách ở tên miền này), các truy vấn Umami của CMS (tham số `hostname`,
 * nên lượt cũ từ tên miền khác như localhost, IP LAN, tên miền dự phòng không lọt vào số liệu) và bảng IP truy cập.
 */
export function getTrackedHostname(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.ANALYTICS_HOSTNAME?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "");
  return raw ? raw : null;
}
