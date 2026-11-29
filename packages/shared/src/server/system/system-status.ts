import { readdir, readFile, stat, statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { sql } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";

import { getAnalyticsOverview } from "../analytics/analytics.service";
import { getBackupStatus } from "../backup/backup-status";
import { localBackupConfig } from "../backup/local-ops";
import { pingMediaBucket } from "../media/storage";
import { getSearchConsoleOverview } from "../search-console/search-console";
import { getSecretsOverview } from "../secrets/secrets";
import { logger } from "../shared/logger";
import { getPublishingConfig } from "../settings/publishing.service";
import { readJobRuns } from "./job-runs";
import { createSystemStatusService } from "./system-status.service";

export type { SystemStatus } from "./system-status.contract";

/** Dấu thời gian (when) của từng migration trong mã nguồn: entries của drizzle/meta/_journal.json nếu image có tệp này (tìm từ thư mục chạy lên 3 cấp). */
async function readJournalMigrationTimes() {
  for (const base of [".", "..", "../..", "../../.."]) {
    try {
      const journal = JSON.parse(await readFile(path.resolve(process.cwd(), base, "drizzle/meta/_journal.json"), "utf8")) as { entries?: { when?: unknown }[] };
      if (Array.isArray(journal.entries)) return journal.entries.map((entry) => Number(entry.when)).filter(Number.isFinite);
    } catch {
      // thử thư mục tiếp theo
    }
  }
  return null;
}

async function queryDatabase() {
  const [row] = await getDb().execute(sql`select version() as version, pg_database_size(current_database())::bigint as size,
    (select count(*)::int from pg_stat_activity where datname = current_database()) as used, current_setting('max_connections')::int as max`);
  const info = row as { version: string; size: string | number; used: number; max: number };
  return { version: String(info.version), sizeBytes: Number(info.size), connectionsUsed: Number(info.used), connectionsMax: Number(info.max) };
}

async function queryMigrations() {
  try {
    const [row] = await getDb().execute(sql`select count(*)::int as applied, max(created_at)::bigint as last from drizzle.__drizzle_migrations`);
    const info = row as { applied: number; last: string | number | null };
    return { applied: Number(info.applied), lastAppliedAt: info.last === null || info.last === undefined ? null : new Date(Number(info.last)) };
  } catch {
    return null;
  }
}

/** Ảnh và tệp tải lên: còn dùng (deleted_at trống) và đã xóa nhưng chưa dọn khỏi kho tệp (thùng rác). */
async function queryMediaUsage() {
  const [row] = await getDb().execute(sql`select
    count(*) filter (where deleted_at is null)::int as files,
    coalesce(sum(file_size) filter (where deleted_at is null), 0)::bigint as bytes,
    count(*) filter (where deleted_at is not null)::int as trash_files,
    coalesce(sum(file_size) filter (where deleted_at is not null), 0)::bigint as trash_bytes
    from media_assets`);
  const info = row as { files: number; bytes: string | number; trash_files: number; trash_bytes: string | number };
  return { files: Number(info.files), bytes: Number(info.bytes), trashFiles: Number(info.trash_files), trashBytes: Number(info.trash_bytes) };
}

/** Cộng dung lượng mọi tệp trong thư mục (không đi theo liên kết tượng trưng); null khi không có thư mục. */
async function directoryUsage(root: string) {
  if (!(await stat(root).then((info) => info.isDirectory(), () => false))) return null;
  let files = 0;
  let bytes = 0;
  const pending = [root];
  for (let directory = pending.pop(); directory !== undefined; directory = pending.pop()) {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) if (entry.isDirectory()) pending.push(path.join(directory, entry.name));
    const sizes = await Promise.all(entries.filter((entry) => entry.isFile()).map((entry) => stat(path.join(directory, entry.name)).then((info) => info.size, () => null)));
    for (const size of sizes) if (size !== null) { files += 1; bytes += size; }
  }
  return { files, bytes };
}

// Thư mục sao lưu có thể có hàng nghìn tệp ảnh: chỉ duyệt lại sau mỗi phút dù màn tự làm mới thường hơn.
const backupUsageCacheMilliseconds = 60_000;
let backupUsageCache: { at: number; value: Awaited<ReturnType<typeof directoryUsage>> } | undefined;
async function readBackupUsage() {
  if (backupUsageCache && Date.now() - backupUsageCache.at < backupUsageCacheMilliseconds) return backupUsageCache.value;
  const value = await directoryUsage(localBackupConfig().backupDir);
  backupUsageCache = { at: Date.now(), value };
  return value;
}

async function readDisk() {
  const stats = await statfs(process.cwd());
  return { totalBytes: stats.blocks * stats.bsize, freeBytes: stats.bavail * stats.bsize };
}

// Os.availableMemory (Node mới) tính cả bộ nhớ đệm có thể thu hồi nên sát thực tế hơn os.freemem trên Linux.
const availableMemory = () => (os as { availableMemory?: () => number }).availableMemory?.() ?? os.freemem();

const service = createSystemStatusService({
  now: () => new Date(),
  monotonic: () => performance.now(),
  env: process.env,
  fetch: (...args) => fetch(...args),
  queryDatabase,
  queryMigrations,
  expectedMigrations: readJournalMigrationTimes,
  pingStorage: pingMediaBucket,
  mediaUsage: queryMediaUsage,
  backupUsage: readBackupUsage,
  // Umami gọi chưa cấu hình là "not_connected"; thống nhất tên với Search Console.
  analyticsConnection: async () => { const { connection } = await getAnalyticsOverview(); return connection === "not_connected" ? "not_configured" : connection; },
  searchConsoleConnection: async () => (await getSearchConsoleOverview()).connection,
  backup: () => getBackupStatus(),
  jobRuns: readJobRuns,
  publishing: async () => { const config = await getPublishingConfig(); return { siteUrl: config.siteUrl, allowSearchIndexing: config.allowSearchIndexing }; },
  cmsSecrets: async () => {
    const overview = await getSecretsOverview();
    const stored = (key: string) => overview.secrets.some((secret) => secret.key === key && secret.storedInCms);
    return { masterKey: overview.masterKey, configured: { google_service_account: stored("google_service_account"), umami_api_key: stored("umami_api_key"), umami_api_url: stored("umami_api_url"), umami_website_id: stored("umami_website_id") } };
  },
  host: {
    uptimeSeconds: () => process.uptime(),
    totalMemoryBytes: () => os.totalmem(),
    availableMemoryBytes: availableMemory,
    processMemoryBytes: () => process.memoryUsage().rss,
    loadAverage: () => os.loadavg() as [number, number, number],
    cpuCount: () => os.cpus().length,
    nodeVersion: process.version,
    platform: process.platform,
    disk: readDisk,
  },
  log: (message, context) => logger.warn(message, context),
});

/** Tình trạng hệ thống hiện tại (nhớ vài giây để nhiều người mở cùng lúc không gọi dồn). */
export const getSystemStatus = service.getStatus;
