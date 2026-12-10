import { z } from "zod";

// Lượt truy cập có địa chỉ IP: website gửi một tín hiệu nhỏ mỗi khi khách mở trang (visit-beacon), Backend ghi IP lấy từ header, không lấy từ nội dung gửi lên.

/** Thân tín hiệu từ trình duyệt: chỉ đường dẫn (không có chuỗi truy vấn vì có thể chứa từ khóa tìm kiếm) và trang trước đó. */
export const visitBeaconSchema = z.object({
  path: z.string().trim().min(1).max(400).regex(/^\/(?!\/)/),
  referrer: z.string().trim().max(500).optional(),
  /** Tên miền khách đang xem (location.hostname): chỉ để lọc theo ANALYTICS_HOSTNAME, không dùng làm nguồn tin cậy. */
  host: z.string().trim().max(200).optional(),
  /** Mã máy ("SM-S928B") và phiên bản hệ điều hành thật, chỉ trình duyệt Chromium có. Sai dạng thì bỏ, vẫn ghi lượt. */
  model: z.string().trim().regex(/^[\w .,+()/-]{1,60}$/).optional().catch(undefined),
  osVersion: z.string().trim().max(20).regex(/^\d+(\.\d+)*$/).optional().catch(undefined),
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
  deviceModel: string | null;
  osVersion: string | null;
  /** Tên thiết bị để hiển thị, máy chủ tính từ ba trường trên (device-name.ts). */
  device: string;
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

// Nhật ký IP có tìm kiếm, lọc, sắp xếp và phân trang ở máy chủ (CMS › Thống kê truy cập › Nhật ký IP).
export const visitSortKeys = ["last", "started", "ip", "country", "views"] as const;
export type VisitSortKey = (typeof visitSortKeys)[number];

export const visitLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  pageSize: z.coerce.number().int().catch(25).transform((value) => ([25, 50, 100] as number[]).includes(value) ? value : 25),
  search: z.string().trim().max(100).catch("").transform((value) => value.replace(/[\u0000-\u001f]/g, " ").trim()),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional().catch(undefined),
  /** Ngày đầu và ngày cuối (YYYY-MM-DD, giờ Việt Nam) của lần cuối ghi nhận. */
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  sort: z.enum(visitSortKeys).catch("last"),
  dir: z.enum(["asc", "desc"]).catch("desc"),
});
export type VisitLogQuery = z.infer<typeof visitLogQuerySchema>;

/** Số dòng tối đa của một lần xuất CSV. */
export const visitExportLimit = 5000;

export type VisitLogPage = {
  rows: VisitorVisitItem[];
  /** Số lượt khớp bộ lọc và số IP khác nhau trong đó. */
  total: number;
  uniqueIps: number;
  page: number;
  pageSize: number;
  retentionDays: number;
  /** Mốc ghi sớm nhất và muộn nhất còn lưu (ISO); null khi chưa có lượt nào. Tên không kết thúc bằng "At": CMS tự đổi khóa đó thành Date. */
  firstSeen: string | null;
  lastSeen: string | null;
};
