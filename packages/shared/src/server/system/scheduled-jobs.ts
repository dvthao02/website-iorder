import { cleanupExpiredLoginThrottles } from "../auth/login-throttle.repository";
import { cleanupExpiredSessions } from "../auth/session-cleanup.repository";
import { logger } from "../shared/logger";
import { readJobRuns, recordJobRun } from "./job-runs";
import type { JobRun, SystemJobName } from "./system-status.contract";

// Các tác vụ dọn dữ liệu HẾT HẠN tự chạy trong tiến trình Backend, để người vận hành không phải gõ lệnh (pnpm db:cleanup-…) hay đặt cron.
// Chỉ gồm việc an toàn: xóa bucket đăng nhập và phiên đã hết hạn. Dọn media/thùng rác nội dung xóa dữ liệu người dùng nên vẫn chạy tay.
// Lần chạy gần nhất ghi vào site_settings giống script, nên màn "Tình trạng hệ thống" đọc được như cũ. SCHEDULED_JOBS=off để tắt
// (ví dụ khi đã đặt cron riêng).

const hourMilliseconds = 3_600_000;
const startupDelayMilliseconds = 60_000;
const checkEveryMilliseconds = 30 * 60_000;
/** Lần chạy trước bị lỗi thì thử lại sau chừng này giờ (thay vì chờ cả chu kỳ). */
const retryAfterFailureHours = 1;
/** Mỗi lần dọn tối đa chừng này mẻ (mỗi mẻ một câu lệnh có giới hạn), để không giữ database quá lâu. */
const maxBatches = 20;

export type ScheduledJob = {
  name: SystemJobName;
  everyHours: number;
  /** Trả câu kết quả dễ đọc (hiện ở màn Tình trạng hệ thống). */
  run: () => Promise<string>;
  /** Câu báo lỗi chung ghi cùng lần chạy bị lỗi (không chứa chi tiết kỹ thuật). */
  failureSummary: string;
};

export type JobSchedulerDependencies = {
  now: () => Date;
  readRuns: () => Promise<Partial<Record<SystemJobName, JobRun>>>;
  record: (name: SystemJobName, run: { ok: boolean; summary: string }, now?: Date) => Promise<boolean>;
  log: { warn: (message: string, context?: Record<string, unknown>) => void; error: (message: string, context?: Record<string, unknown>) => void };
  jobs: ScheduledJob[];
};

/** Dọn từng mẻ cho tới khi hết việc (mẻ nhỏ hơn giới hạn) hoặc đủ số mẻ tối đa; trả tổng số dòng đã dọn. */
export async function drainInBatches(limit: number, clean: (limit: number) => Promise<number>) {
  let total = 0;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const removed = await clean(limit);
    total += removed;
    if (removed < limit) break;
  }
  return total;
}

export const defaultScheduledJobs: ScheduledJob[] = [
  {
    name: "login-throttles", everyHours: 24, failureSummary: "Không thể dọn bucket quota đăng nhập.",
    run: async () => `Đã dọn ${await drainInBatches(500, (limit) => cleanupExpiredLoginThrottles(new Date(), limit))} bucket quota đăng nhập hết hạn.`,
  },
  {
    name: "session-cleanup", everyHours: 24, failureSummary: "Không thể dọn phiên đăng nhập.",
    run: async () => `Đã dọn ${await drainInBatches(1_000, (limit) => cleanupExpiredSessions(new Date(), limit))} phiên đăng nhập hết hạn.`,
  },
];

export function createJobScheduler(dependencies: JobSchedulerDependencies) {
  const { now, readRuns, record, log, jobs } = dependencies;
  let running = false;

  function isDue(job: ScheduledJob, last: JobRun | undefined) {
    if (!last) return true;
    const waitHours = last.ok ? job.everyHours : retryAfterFailureHours;
    return now().getTime() - new Date(last.finishedAt).getTime() >= waitHours * hourMilliseconds;
  }

  /** Chạy các tác vụ đến hạn (lần lượt, không song song). Không bao giờ ném lỗi; trả tên các tác vụ đã chạy. */
  async function tick(): Promise<SystemJobName[]> {
    if (running) return [];
    running = true;
    const ran: SystemJobName[] = [];
    try {
      const runs = await readRuns();
      for (const job of jobs) {
        if (!isDue(job, runs[job.name])) continue;
        ran.push(job.name);
        try {
          await record(job.name, { ok: true, summary: await job.run() }, now());
        } catch (error) {
          log.error(`Tác vụ định kỳ "${job.name}" bị lỗi.`, { error });
          await record(job.name, { ok: false, summary: job.failureSummary }, now());
        }
      }
    } catch (error) {
      // Không đọc được lần chạy gần nhất (thường là database chưa sẵn sàng): bỏ lượt này, lượt sau thử lại.
      log.warn("Tác vụ định kỳ: không đọc được lần chạy gần nhất, bỏ qua lượt này.", { error });
    } finally {
      running = false;
    }
    return ran;
  }

  return { tick };
}

const startedKey = Symbol.for("iorder.scheduledJobs.started");

/**
 * Bật lịch tự chạy cho Backend (gọi một lần ở apps/api/src/instrumentation.ts). Đợi một phút sau khi khởi động cho database sẵn sàng rồi
 * kiểm tra nửa giờ một lần: tác vụ nào chưa chạy hoặc quá 24 giờ thì chạy. Bộ đếm giờ không giữ tiến trình sống (unref).
 */
export function startScheduledJobs(env: Record<string, string | undefined> = process.env) {
  if (env.SCHEDULED_JOBS?.trim().toLowerCase() === "off") return;
  const host = globalThis as { [startedKey]?: boolean };
  if (host[startedKey]) return;
  host[startedKey] = true;
  const scheduler = createJobScheduler({
    now: () => new Date(),
    readRuns: readJobRuns,
    record: recordJobRun,
    log: { warn: (message, context) => logger.warn(message, context), error: (message, context) => logger.error(message, context) },
    jobs: defaultScheduledJobs,
  });
  setTimeout(() => {
    void scheduler.tick();
    setInterval(() => void scheduler.tick(), checkEveryMilliseconds).unref();
  }, startupDelayMilliseconds).unref();
}
