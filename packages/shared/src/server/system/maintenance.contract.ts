import { z } from "zod";

// Dọn dữ liệu ngay từ CMS (Tình trạng hệ thống › Tác vụ định kỳ), thay cho lệnh pnpm db:cleanup-media / db:cleanup-content.
// Hai việc này xóa vĩnh viễn nên không tự chạy theo lịch: người vận hành xem trước số lượng rồi mới xác nhận.

export const maintenanceTaskNames = ["media-cleanup", "content-cleanup"] as const;
export type MaintenanceTask = (typeof maintenanceTaskNames)[number];

/** Tệp trong thùng rác chỉ bị xóa hẳn sau chừng này ngày (kể từ lúc bị xóa khỏi CMS). */
export const mediaRetentionDays = 7;
/** Nội dung đã xóa mềm (trang, bài viết, sản phẩm, thiết bị…) chỉ bị xóa hẳn sau chừng này ngày. */
export const contentRetentionDays = 30;

/** apply=false: chỉ đếm (xem trước, không xóa gì); apply=true: xóa thật. */
export const maintenanceRequestSchema = z.object({
  task: z.enum(maintenanceTaskNames),
  apply: z.boolean(),
}).strict();
export type MaintenanceRequest = z.infer<typeof maintenanceRequestSchema>;

export type MaintenanceLine = { label: string; count: number };

export type MaintenanceResult = {
  task: MaintenanceTask;
  applied: boolean;
  /** Một câu cho người vận hành đọc (cũng là câu ghi ở lần chạy gần nhất). */
  summary: string;
  /** Tổng số dòng/tệp sẽ xóa (xem trước) hoặc đã xóa (đã chạy). 0 thì không có gì để dọn. */
  total: number;
  /** Chi tiết theo loại (nội dung), rỗng với media. */
  lines: MaintenanceLine[];
  /** Dung lượng tệp (media): sẽ giải phóng hoặc đã giải phóng. */
  bytes?: number;
  /** Media: số tệp được giữ lại vì còn được dùng ở đâu đó. */
  retained?: number;
  /** Dọn dở dang (hết thời gian cho một lần): bấm dọn lần nữa để làm tiếp. */
  partial?: boolean;
};

/** "1,2 MB" kiểu Việt Nam, hệ 1024; dùng cho câu tóm tắt lưu ở lần chạy gần nhất. */
export function formatDataSize(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${unit === 0 ? Math.round(value) : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`;
}

/** Đang có một lần dọn cùng loại chạy dở (bấm đúp hoặc hai người cùng bấm). */
export class MaintenanceBusyError extends Error {
  constructor() { super("Một lần dọn cùng loại đang chạy."); this.name = "MaintenanceBusyError"; }
}
