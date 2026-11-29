import {
  contentRetentionDays, formatDataSize, MaintenanceBusyError, mediaRetentionDays,
  type MaintenanceLine, type MaintenanceResult, type MaintenanceTask,
} from "./maintenance.contract";

// Dọn thùng rác từ CMS: xem trước (chỉ đếm) rồi xóa thật. Cùng logic với lệnh pnpm db:cleanup-media / db:cleanup-content, nên người
// vận hành không phải gõ lệnh. Phụ thuộc truyền từ ngoài (maintenance.ts nối với database và kho tệp) để kiểm thử không cần database.

const dayMilliseconds = 86_400_000;
const mediaBatchSize = 100;
/** Một lần bấm dọn tối đa chừng này giây (yêu cầu HTTP không nên chạy quá lâu); còn dư thì báo "bấm dọn lần nữa". */
const mediaTimeBudgetMilliseconds = 60_000;

export type QueuedMediaRow = { id: string; storageKey: string; fileSize: number | string | bigint };

export type MaintenanceDependencies = {
  now: () => Date;
  monotonic: () => number;
  countQueuedMedia: (before: Date) => Promise<{ files: number; bytes: number }>;
  listQueuedMedia: (before: Date, limit: number, offset: number) => Promise<QueuedMediaRow[]>;
  /** Số nơi còn dùng tệp này (0 = không ai dùng, xóa được). */
  mediaUsageCount: (id: string) => Promise<number>;
  removeStoredObject: (storageKey: string) => Promise<void>;
  /** Trả mã tệp đã xóa hẳn; undefined nếu dòng đã biến mất (ai đó xóa trước). */
  deleteMediaRow: (id: string) => Promise<string | undefined>;
  recordMediaAudit: (entry: { userId: string; keepDays: number; deleted: number; retained: number; bytes: number }) => Promise<void>;
  countExpiredContent: (cutoff: Date, now: Date) => Promise<MaintenanceLine[]>;
  deleteExpiredContent: (cutoff: Date, now: Date, audit: { userId: string; keepDays: number } | null) => Promise<MaintenanceLine[]>;
  /** Ghi lần chạy gần nhất cho màn Tình trạng hệ thống; không bao giờ ném lỗi. */
  recordRun: (task: MaintenanceTask, run: { ok: boolean; summary: string }) => Promise<unknown>;
  log: { warn: (message: string, context?: Record<string, unknown>) => void; error: (message: string, context?: Record<string, unknown>) => void };
};

export type MaintenanceOptions = { days?: number };

const sum = (lines: readonly MaintenanceLine[]) => lines.reduce((total, line) => total + line.count, 0);
const nonEmpty = (lines: readonly MaintenanceLine[]) => lines.filter((line) => line.count > 0);

export function createMaintenanceService(dependencies: MaintenanceDependencies) {
  const { now, monotonic, log } = dependencies;
  const running = new Set<MaintenanceTask>();

  async function previewMedia(): Promise<MaintenanceResult> {
    const before = new Date(now().getTime() - mediaRetentionDays * dayMilliseconds);
    const { files, bytes } = await dependencies.countQueuedMedia(before);
    return {
      task: "media-cleanup", applied: false, total: files, lines: [], bytes,
      summary: files === 0
        ? `Không có tệp nào trong thùng rác quá ${mediaRetentionDays} ngày.`
        : `Có ${files} tệp (${formatDataSize(bytes)}) trong thùng rác quá ${mediaRetentionDays} ngày. Tệp nào còn được dùng ở đâu đó sẽ được giữ lại.`,
    };
  }

  async function runMedia(actorId: string | null): Promise<MaintenanceResult> {
    const started = monotonic();
    const before = new Date(now().getTime() - mediaRetentionDays * dayMilliseconds);
    let removed = 0;
    let retained = 0;
    let failed = 0;
    let bytes = 0;
    let partial = false;
    // Tệp được giữ lại hoặc xóa lỗi vẫn nằm trong danh sách, còn tệp đã xóa hẳn thì biến mất: bỏ qua đúng số này ở mẻ sau.
    let skip = 0;
    for (;;) {
      const batch = await dependencies.listQueuedMedia(before, mediaBatchSize, skip);
      for (const asset of batch) {
        if (monotonic() - started > mediaTimeBudgetMilliseconds) { partial = true; break; }
        if (await dependencies.mediaUsageCount(asset.id) > 0) { retained += 1; skip += 1; continue; }
        try {
          await dependencies.removeStoredObject(asset.storageKey);
          if (await dependencies.deleteMediaRow(asset.id)) { removed += 1; bytes += Number(asset.fileSize); }
        } catch (error) {
          failed += 1;
          skip += 1;
          log.warn("Chưa thể dọn một tệp trong thùng rác; sẽ thử lại ở lần sau.", { mediaId: asset.id, error });
        }
      }
      if (partial || batch.length < mediaBatchSize) break;
    }
    const summary = `Đã dọn ${removed} tệp (${formatDataSize(bytes)})`
      + (retained ? `; giữ lại ${retained} tệp còn được dùng` : "")
      + (failed ? `; ${failed} tệp chưa dọn được, sẽ thử lại lần sau` : "")
      + (partial ? "; còn tệp chưa dọn hết, bấm dọn lần nữa" : "") + ".";
    if (actorId) await dependencies.recordMediaAudit({ userId: actorId, keepDays: mediaRetentionDays, deleted: removed, retained, bytes }).catch((error: unknown) => log.error("Không ghi được nhật ký hoạt động cho lần dọn media.", { error }));
    return { task: "media-cleanup", applied: true, total: removed, lines: [], bytes, retained, ...(partial ? { partial } : {}), summary };
  }

  async function previewContent(days: number): Promise<MaintenanceResult> {
    const lines = await dependencies.countExpiredContent(new Date(now().getTime() - days * dayMilliseconds), now());
    const total = sum(lines);
    return {
      task: "content-cleanup", applied: false, total, lines: nonEmpty(lines),
      summary: total === 0 ? `Không có nội dung nào đã xóa quá ${days} ngày.` : `Có ${total} dòng nội dung đã xóa quá ${days} ngày hoặc đã hết hạn.`,
    };
  }

  async function runContent(actorId: string | null, days: number): Promise<MaintenanceResult> {
    const lines = await dependencies.deleteExpiredContent(new Date(now().getTime() - days * dayMilliseconds), now(), actorId ? { userId: actorId, keepDays: days } : null);
    const done = nonEmpty(lines);
    const detail = done.length ? ` — ${done.map((line) => `${line.label}: ${line.count}`).join("; ")}` : "";
    return { task: "content-cleanup", applied: true, total: sum(lines), lines: done, summary: `Đã dọn (xóa mềm quá ${days} ngày)${detail}.` };
  }

  /** Xem trước: chỉ đếm, không đổi gì và không ghi lần chạy. */
  async function preview(task: MaintenanceTask, options: MaintenanceOptions = {}) {
    return task === "media-cleanup" ? previewMedia() : previewContent(options.days ?? contentRetentionDays);
  }

  /**
   * Xóa thật rồi ghi lần chạy gần nhất (thành công hoặc lỗi). `actorId` null khi chạy bằng lệnh (không ghi nhật ký hoạt động).
   * Cùng loại đang chạy thì ném MaintenanceBusyError.
   */
  async function run(task: MaintenanceTask, actorId: string | null, options: MaintenanceOptions = {}) {
    if (running.has(task)) throw new MaintenanceBusyError();
    running.add(task);
    try {
      const result = task === "media-cleanup" ? await runMedia(actorId) : await runContent(actorId, options.days ?? contentRetentionDays);
      await dependencies.recordRun(task, { ok: true, summary: result.summary });
      return result;
    } catch (error) {
      await dependencies.recordRun(task, { ok: false, summary: task === "media-cleanup" ? "Không thể hoàn tất dọn media đã xóa." : "Không thể dọn nội dung đã xóa." });
      throw error;
    } finally {
      running.delete(task);
    }
  }

  return { preview, run };
}
