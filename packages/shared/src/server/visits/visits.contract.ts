import { z } from "zod";

// Lượt truy cập có địa chỉ IP: website gửi một tín hiệu nhỏ mỗi khi khách mở trang (visit-beacon), Backend ghi IP lấy từ header, không lấy từ nội dung gửi lên.

/** Thân tín hiệu từ trình duyệt: chỉ đường dẫn (không có chuỗi truy vấn vì có thể chứa từ khóa tìm kiếm) và trang trước đó. */
export const visitBeaconSchema = z.object({
  path: z.string().trim().min(1).max(400).regex(/^\/(?!\/)/),
  referrer: z.string().trim().max(500).optional(),
  /** Tên miền khách đang xem (location.hostname): chỉ để lọc theo ANALYTICS_HOSTNAME, không dùng làm nguồn tin cậy. */
  host: z.string().trim().max(200).optional(),
});
export type VisitBeacon = z.infer<typeof visitBeaconSchema>;

/** Các trang trong một lượt cách nhau tối đa bấy nhiêu phút thì vẫn là một lượt. */
export const visitGapMinutes = 30;
/** Số ngày giữ IP; quá hạn bị xóa. */
export const visitRetentionDays = 30;
/** Số lượt mới nhất hiện ở CMS. */
export const visitListLimit = 200;

export type VisitorVisitItem = {
  id: string;
  ipAddress: string;
  userAgent: string | null;
  country: string | null;
  referrerHost: string | null;
  entryPath: string;
  lastPath: string;
  pageViews: number;
  startedAt: Date;
  lastSeenAt: Date;
};

export type VisitorVisitsOverview = {
  /** Số ngày đang giữ IP. */
  retentionDays: number;
  /** Tổng số lượt và số IP khác nhau trong thời gian giữ. */
  totalVisits: number;
  uniqueIps: number;
  /** Các lượt mới nhất (tối đa `visitListLimit`). */
  visits: VisitorVisitItem[];
};
