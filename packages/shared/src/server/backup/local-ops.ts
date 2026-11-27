// Sao lưu/phục hồi "một cú bấm" cho CMS (/admin/backup): làm đúng các bước mà scripts/backup.ps1 và các
// bước thủ công trong docs/DEPLOYMENT.md đã mô tả, nhưng gọi trực tiếp từ Backend (không cần mở PowerShell,
// không cần biết Docker là gì) — dành cho người vận hành không rành kỹ thuật.
//
// Hai cách nói chuyện với PostgreSQL (backupMode):
//  - "docker": Backend chạy thẳng trên máy (pnpm dev), database là container ở localhost → chạy lệnh qua
//    `docker compose exec db`.
//  - "direct": Backend chạy trong Docker (database ở host `db`) → gọi pg_dump/pg_restore/psql có sẵn trong ảnh
//    Backend, kết nối qua mạng bằng DATABASE_URL. Cần BACKUP_LOCAL_DIR (thư mục gắn từ ngoài vào, ví dụ ./backups
//    của mã nguồn) và công cụ PostgreSQL; không gắn docker.sock nên Backend không có quyền điều khiển máy chủ.
//
// An toàn: chỉ chạy khi một trong hai cách trên dùng được (assertBackupSupported); phục hồi kiểm tra checksum bản
// dump, tự sao lưu dữ liệu hiện tại trước, dựng bản phục hồi vào database tạm (vừa để chắc dùng được vừa để
// đổi tên thay vào chỗ database thật, xem database-swap.ts); chỉ một lượt sao lưu/phục hồi chạy cùng lúc, kể cả
// với script chạy theo lịch (operationInProgress trong tiến trình + khóa tệp .lock giữa các tiến trình).
import { execFile, spawn, spawnSync } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs } from "@iorder/shared/db/schema";

import { BackupRefusedError, deleteBackupFolder, inspectBackupFolder, pickMainDump, pruneOldBackups, scanBackupLibrary, stampToDate, type LocalBackupLibrary } from "./backup-library";
import { backupKeepDefault, getBackupKeep } from "./backup-retention";
import { restoreActorSessions, snapshotActorSessions } from "./backup-sessions";
import { BackupUploadError, discardBackupUpload, startBackupUpload, takeBackupUpload, type UploadSession } from "./backup-upload";
import { backupUploadMaxBytes } from "./backup-upload-contract";
import { backupStampSchema, recordBackupFailure, recordBackupRestoreEvent, recordBackupSuccess, restoreBackupBookkeeping, snapshotBackupBookkeeping } from "./backup-status";
import { assertDatabaseName, DatabaseSwapError, retryAsync, swapDatabases } from "./database-swap";
import { BackupIntegrityError, sha256File, verifyDumpChecksum } from "./dump-integrity";
import { acquireBackupFileLock } from "./operation-lock";
import { createStoredZip } from "./stored-zip";
import { withTemporaryDatabase } from "./temporary-database";
import { extractZipEntries, ZipFormatError } from "./zip-reader";

// audit_logs cũng nằm trong database bị phục hồi nên không tránh được việc một phục hồi "xóa" audit log ghi
// sau thời điểm bản được chọn (khác site_settings, audit_logs không được chụp/khôi phục lại) — chấp nhận vì
// system.backup.history mới là nơi theo dõi chính của tính năng này; dòng audit.log dưới đây chỉ để tiện xem
// trong Nhật ký hoạt động, không phải nguồn sự thật duy nhất.
async function recordBackupAudit(actorId: string | undefined, action: "backup.run" | "backup.restore" | "backup.delete" | "backup.export" | "backup.upload", data: Record<string, unknown>) {
  if (!actorId) return;
  await getDb().insert(auditLogs).values({ userId: actorId, action, entityType: "backup", entityId: null, afterData: data }).catch(() => undefined);
}

const execFileAsync = promisify(execFile);
const scheduledTaskName = "iOrder sao luu";
const busyMessage = "Đang có một lượt sao lưu/phục hồi khác chạy, đợi lượt đó xong.";
const fileLockBusyMessage = "Một lượt sao lưu khác (chạy theo lịch hoặc bằng lệnh) đang chạy, đợi lượt đó xong.";

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Thiếu biến môi trường ${name}.`);
  return value;
}

/**
 * Lý do "Sao lưu ngay", phục hồi một cú bấm và lịch tự động không chạy được: Backend không nói chuyện được với
 * database theo hai cách ở đầu tệp (database ở máy khác, hoặc Backend trong Docker mà chưa được gắn thư mục sao lưu
 * và công cụ PostgreSQL). Đây không phải sao lưu lỗi nên không ghi vào lịch sử hay thông báo.
 */
export const unsupportedBackupMessage = "CMS đang chạy ở môi trường chưa điều khiển được sao lưu một cú bấm (database ở máy khác, hoặc CMS trong Docker mà chưa gắn thư mục sao lưu BACKUP_LOCAL_DIR và công cụ PostgreSQL). Hãy sao lưu bằng lệnh trên máy: pnpm backup:local (Windows) hoặc scripts/backup.sh (VPS), và đặt lịch tự động mỗi đêm bằng pnpm backup:schedule (Windows) hoặc cron (VPS); kết quả hiện ở Lịch sử và Tình trạng.";

/** Lịch tự động chỉ đăng ký được từ Backend chạy thẳng trên máy Windows; trong Docker phải đăng ký một lần từ máy. */
export const scheduleUnavailableMessage = "CMS chạy trong Docker không đăng ký được lịch của Windows. Chạy pnpm backup:schedule một lần trên máy (21:00 mỗi đêm, lưu vào cùng thư mục sao lưu); kết quả hiện ở Lịch sử.";

export type BackupMode = "docker" | "direct";

const localDatabaseHosts = ["localhost", "127.0.0.1", "[::1]"];

/** Thuần túy để kiểm thử: chọn cách chạy lệnh PostgreSQL, null nếu môi trường không hỗ trợ. */
export function resolveBackupMode(input: { databaseUrl: string; backupLocalDir: string | undefined; hasPostgresTools: () => boolean }): BackupMode | null {
  let hostname: string;
  try { hostname = new URL(input.databaseUrl).hostname; } catch { return null; }
  if (localDatabaseHosts.includes(hostname)) return "docker";
  // Database ở máy khác chỉ chạy được khi có chỗ lưu do người vận hành gắn vào (không đoán một đường dẫn trong container) và có pg_dump…
  return input.backupLocalDir?.trim() && input.hasPostgresTools() ? "direct" : null;
}

let postgresToolsFound: boolean | undefined;
function hasPostgresTools() {
  postgresToolsFound ??= spawnSync("sh", ["-c", "command -v pg_dump && command -v pg_restore && command -v psql && command -v createdb && command -v dropdb"], { stdio: "ignore" }).status === 0;
  return postgresToolsFound;
}

function backupMode(): BackupMode {
  const mode = resolveBackupMode({ databaseUrl: requiredEnv("DATABASE_URL"), backupLocalDir: process.env.BACKUP_LOCAL_DIR, hasPostgresTools });
  if (!mode) throw new Error(unsupportedBackupMessage);
  return mode;
}

/** Sao lưu/phục hồi một cú bấm cần database ở ngay máy này (localhost) hoặc Backend trong Docker đã được cấu hình như đầu tệp. */
export function assertBackupSupported() {
  backupMode();
}

function databaseCredentials() {
  const url = new URL(requiredEnv("DATABASE_URL"));
  return { database: assertDatabaseName(url.pathname.replace(/^\//, "")), user: decodeURIComponent(url.username) };
}

/** Sao lưu một cú bấm chạy được khi database ở ngay máy này (localhost) hoặc khi Backend trong Docker được gắn thư mục sao lưu. */
export function isOneClickBackupSupported() {
  try {
    assertBackupSupported();
    return true;
  } catch {
    return false;
  }
}

/** Lịch hằng đêm đăng ký bằng Task Scheduler của máy, nên chỉ làm được khi Backend chạy thẳng trên máy ("docker"). */
export function isNightlyScheduleSupported() {
  try {
    return backupMode() === "docker";
  } catch {
    return false;
  }
}

/**
 * apps/api chạy với thư mục làm việc là apps/api (pnpm --filter chạy script tại đó). Mặc định lưu ở thư mục `backups`
 * ngay trong mã nguồn (đã nằm trong .gitignore và .dockerignore), cùng chỗ scripts/backup.ps1; trong Docker thư mục này
 * được gắn vào container qua BACKUP_LOCAL_DIR (compose.yaml).
 */
export function localBackupConfig() {
  const repoRoot = process.env.BACKUP_REPO_ROOT ?? path.resolve(process.cwd(), "..", "..");
  const envFile = process.env.BACKUP_ENV_FILE ?? path.join(repoRoot, ".env");
  const backupDir = process.env.BACKUP_LOCAL_DIR ?? path.join(repoRoot, "backups");
  return { repoRoot, envFile, backupDir };
}

async function assertRepoRoot(repoRoot: string) {
  // "docker" cần compose.yaml để `docker compose` tìm đúng stack; "direct" chỉ cần script media đã được chép vào ảnh.
  const marker = backupMode() === "direct" ? path.join("scripts", "backup-media.mjs") : "compose.yaml";
  try {
    await stat(path.join(repoRoot, marker));
  } catch {
    throw new Error(backupMode() === "direct"
      ? `Không tìm thấy ${marker} ở ${repoRoot}: ảnh Docker của Backend thiếu tệp này, hãy build lại (docker compose up -d --build api).`
      : `Không tìm thấy compose.yaml ở ${repoRoot}. Đặt biến môi trường BACKUP_REPO_ROOT trỏ đúng thư mục chứa mã nguồn.`);
  }
}

/** Tiến trình chạy một lệnh sh có pg_dump/psql…: trong container db (qua docker compose exec) hoặc ngay trong tiến trình Backend (kết nối qua mạng). */
function startDbCommand(repoRoot: string, envFile: string, command: string, stdio: ["pipe" | "ignore", "pipe" | "ignore", "pipe"]) {
  if (backupMode() === "direct") {
    const url = new URL(requiredEnv("DATABASE_URL"));
    // Mật khẩu đi bằng biến môi trường của tiến trình con, không nằm trong dòng lệnh (ps) hay log.
    const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || "5432", PGPASSWORD: decodeURIComponent(url.password), PGCONNECT_TIMEOUT: "10" };
    return spawn("sh", ["-c", command], { cwd: repoRoot, env, stdio });
  }
  return spawn("docker", ["compose", "--env-file", envFile, "exec", "-T", "db", "sh", "-c", command], { cwd: repoRoot, stdio });
}

// Chạy một lệnh sh cho PostgreSQL (xem startDbCommand), nối stdin/stdout với tệp trên máy khi cần
// (dump/khôi phục dữ liệu nhị phân) thay vì đọc hết vào bộ nhớ.
function runInDbContainer(repoRoot: string, envFile: string, command: string, io: { input?: string; output?: string } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = startDbCommand(repoRoot, envFile, command, [io.input ? "pipe" : "ignore", io.output ? "pipe" : "ignore", "pipe"]);
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString("utf8").slice(0, 2000); });
    const streams: Promise<void>[] = [];
    // Đường dẫn do lúc chạy quyết định (thư mục sao lưu ngoài mã nguồn): không để Turbopack đưa cả dự án vào bản build.
    // Lệnh có thể thoát trước khi đọc hết stdin (pg_restore --list chỉ đọc mục lục): EPIPE lúc đó không phải lỗi, kết quả do mã thoát của lệnh quyết định.
    if (io.input) streams.push(pipeline(createReadStream(/* turbopackIgnore: true */ io.input), child.stdin!).catch((error: NodeJS.ErrnoException) => { if (error.code !== "EPIPE") throw error; }));
    if (io.output) streams.push(pipeline(child.stdout!, createWriteStream(/* turbopackIgnore: true */ io.output)));
    child.on("error", (error) => reject(new Error(backupMode() === "direct" ? `Không chạy được công cụ PostgreSQL trong Backend: ${error.message}.` : `Không chạy được Docker: ${error.message}. Docker Desktop có đang mở không?`)));
    child.on("close", (code) => {
      Promise.all(streams).then(() => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `Lệnh trong container kết thúc với mã lỗi ${code}.`));
      }, reject);
    });
  });
}

/** Dump database chính (và umami nếu có) vào <backupDir>/db/<stamp>/, kèm SHA256SUMS. */
async function dumpDatabases(repoRoot: string, envFile: string, backupDir: string, stamp: string) {
  const { database, user } = databaseCredentials();
  const hasUmami = await runInDbContainer(repoRoot, envFile, `psql -U '${user}' -d '${database}' -tAc "select 1 from pg_database where datname = 'umami'" | grep -q 1`).then(() => true, () => false);
  const databases = hasUmami ? [database, "umami"] : [database];
  const folder = path.join(backupDir, "db", stamp);
  await mkdir(folder, { recursive: true });
  let totalBytes = 0;
  const sums: string[] = [];
  for (const name of databases) {
    const file = path.join(folder, `${name}.dump`);
    await runInDbContainer(repoRoot, envFile, `pg_dump -U '${user}' -Fc --no-owner '${name}'`, { output: file });
    await runInDbContainer(repoRoot, envFile, "pg_restore --list > /dev/null", { input: file });
    totalBytes += (await stat(file)).size;
    sums.push(`${await sha256File(file)}  ./${name}.dump`);
  }
  await writeFile(path.join(folder, "SHA256SUMS"), `${sums.join("\n")}\n`, "utf8");
  return { database, folder, databaseBytes: totalBytes };
}

/** Nạp một tệp .dump vào database trống đã tạo sẵn rồi đếm vài số liệu; ném lỗi nếu ra một cơ sở dữ liệu trống. */
async function loadDumpAndCount(repoRoot: string, envFile: string, target: string, dumpFile: string) {
  const { user } = databaseCredentials();
  await runInDbContainer(repoRoot, envFile, `pg_restore -U '${user}' --no-owner --exit-on-error -d '${target}'`, { input: dumpFile });
  const countsFile = path.join(path.dirname(dumpFile), ".counts");
  try {
    await runInDbContainer(repoRoot, envFile,
      `psql -U '${user}' -d '${target}' -tA -F ' ' -c "select (select count(*) from drizzle.__drizzle_migrations), (select coalesce(max(created_at), 0) from drizzle.__drizzle_migrations), (select count(*) from users u where to_jsonb(u)->>'deleted_at' is null), (select count(*) from media_assets)"`,
      { output: countsFile });
    const [migrations = "0", latestMigration = "0", users = "0", media = "0"] = (await readFile(countsFile, "utf8")).trim().split(" ");
    if (Number(migrations) === 0 || Number(users) === 0) throw new Error("Bản sao lưu phục hồi thử ra một cơ sở dữ liệu trống.");
    return { users: Number(users), mediaAssets: Number(media), migrations: Number(migrations), latestMigration: Number(latestMigration) };
  } finally {
    await rm(countsFile, { force: true });
  }
}

/** Phục hồi thử một tệp .dump vào database tạm rồi xóa ngay; trả về vài số liệu để biết bản dump có dùng được không. */
async function verifyDumpFile(repoRoot: string, envFile: string, dumpFile: string) {
  const { user } = databaseCredentials();
  return withTemporaryDatabase({
    create: name => runInDbContainer(repoRoot, envFile, `createdb -U '${user}' '${name}'`),
    remove: name => runInDbContainer(repoRoot, envFile, `dropdb -U '${user}' --if-exists '${name}'`),
    use: temporaryDatabase => loadDumpAndCount(repoRoot, envFile, temporaryDatabase, dumpFile),
  });
}

/** Số bản giữ lại do Super Admin chỉnh; không đọc được thì dùng mặc định thay vì làm hỏng lượt sao lưu. */
async function currentKeep() {
  return getBackupKeep().then((setting) => setting.keep, () => backupKeepDefault);
}

/**
 * Bản sao lưu có migration mới hơn migration mới nhất của mã đang chạy (so created_at của sổ migration với when trong journal, đúng cách
 * drizzle quyết định migration nào đã chạy). So theo thời gian chứ không theo số hàng: sau khi gộp migration, database cũ có nhiều hàng hơn journal nhưng không mới hơn.
 */
export function isSchemaNewerThanSource(latestAppliedMs: number, journalTimes: readonly number[]) {
  return journalTimes.length > 0 && latestAppliedMs > Math.max(...journalTimes);
}

/** Bản sao lưu từ phiên bản hệ thống mới hơn có thể làm website lỗi: từ chối. */
async function assertSchemaNotNewer(repoRoot: string, latestAppliedMs: number) {
  const journal = await readFile(path.join(repoRoot, "drizzle", "meta", "_journal.json"), "utf8").then((text) => JSON.parse(text) as { entries?: { when?: unknown }[] }, () => null);
  const times = Array.isArray(journal?.entries) ? journal.entries.map((entry) => Number(entry.when)).filter(Number.isFinite) : [];
  if (isSchemaNewerThanSource(latestAppliedMs, times)) {
    const when = (ms: number) => new Date(ms).toISOString();
    throw new Error(`Bản sao lưu này tạo từ phiên bản hệ thống mới hơn (có migration lúc ${when(latestAppliedMs)}, bản đang chạy chỉ tới ${when(Math.max(...times))}). Hãy cập nhật hệ thống lên bản mới trước khi phục hồi.`);
  }
}

// --- Media (ảnh, tệp): chạy đúng scripts/backup-media.mjs mà backup.ps1/backup.sh dùng, để chỉ có một bản logic
// đối soát (ETag, sổ manifest, tệp khác nội dung). Script đọc S3_* từ môi trường của Backend. ---

export type MediaBackupSummary = { copied: number; updated: number; unchanged: number; skipped: number; failed: number };
export type MediaRestoreSummary = { uploaded: number; overwritten: number; present: number; different: number; skipped: number };

function runMediaScript<T>(repoRoot: string, mode: "backup" | "restore", directory: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const script = path.join(repoRoot, "scripts", "backup-media.mjs");
    // NODE_OPTIONS của Next (dev) không nên lọt vào tiến trình con.
    const child = spawn(process.execPath, [script, mode, directory, "--json"], { cwd: repoRoot, env: { ...process.env, NODE_OPTIONS: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout = (stdout + chunk.toString("utf8")).slice(-4000); });
    child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString("utf8")).slice(-2000); });
    child.on("error", (error) => reject(new Error(`Không chạy được tiến trình sao lưu media: ${error.message}`)));
    child.on("close", (code) => {
      const label = mode === "backup" ? "Sao lưu" : "Phục hồi";
      if (code !== 0) return reject(new Error(`${label} media lỗi (storage có đang chạy không?): ${stderr.trim() || stdout.trim() || `mã lỗi ${code}`}`));
      const summary = stdout.trim().split(/\r?\n/).at(-1) ?? "";
      try { resolve(JSON.parse(summary) as T); } catch { reject(new Error(`${label} media xong nhưng không đọc được kết quả: ${summary || "(trống)"}`)); }
    });
  });
}

// --- Điều phối: hai hành động CMS gọi qua POST /api/v1/admin/backup. ---

export type LocalBackupOutcome = { ok: true; stamp: string; databaseBytes: number; verified: boolean; users: number | null; mediaAssets: number | null; mediaCopied: number } | { ok: false; message: string };
type LocalBackupSuccess = Extract<LocalBackupOutcome, { ok: true }>;

let operationInProgress = false;

function stampFrom(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

function stampNow() {
  return stampFrom(new Date());
}

// Thân của "Sao lưu ngay", không tự khóa — runLocalBackup() khóa khi gọi độc lập; restoreLocalBackup() gọi
// thẳng hàm này vì đã giữ khóa từ trước (tự sao lưu dữ liệu hiện tại là bước đầu của phục hồi).
// prune=false cho bản an toàn tạo trước phục hồi: dọn bản cũ lúc đó có thể xóa đúng bản người dùng đang chọn phục hồi.
async function performBackup({ prune = true }: { prune?: boolean } = {}): Promise<LocalBackupSuccess> {
  assertBackupSupported();
  const { repoRoot, envFile, backupDir } = localBackupConfig();
  await assertRepoRoot(repoRoot);
  const stamp = stampNow();
  const { database, databaseBytes } = await dumpDatabases(repoRoot, envFile, backupDir, stamp);
  const verify = await verifyDumpFile(repoRoot, envFile, path.join(backupDir, "db", stamp, `${database}.dump`));
  const media = await runMediaScript<MediaBackupSummary>(repoRoot, "backup", path.join(backupDir, "media"));
  if (prune) await pruneOldBackups(backupDir, await currentKeep());
  await recordBackupSuccess({ source: "windows", location: backupDir, repoDir: repoRoot, stamp, database, databaseBytes, verified: true, users: verify.users, mediaAssets: verify.mediaAssets });
  return { ok: true, stamp, databaseBytes, verified: true, users: verify.users, mediaAssets: verify.mediaAssets, mediaCopied: media.copied + media.updated };
}

/** "Sao lưu ngay": dump + khôi phục thử + sao lưu media + dọn bản cũ + ghi trạng thái. Không đụng dữ liệu đang chạy. */
export async function runLocalBackup(actorId?: string): Promise<LocalBackupOutcome> {
  if (operationInProgress) return { ok: false, message: busyMessage };
  // Chưa chạm vào đĩa và không ghi "lỗi": môi trường không hỗ trợ không phải một lần sao lưu thất bại.
  if (!isOneClickBackupSupported()) return { ok: false, message: unsupportedBackupMessage };
  operationInProgress = true;
  let releaseFileLock: (() => Promise<void>) | null = null;
  try {
    releaseFileLock = await acquireBackupFileLock(localBackupConfig().backupDir);
    // Lượt khác đang chạy không phải là "sao lưu lỗi": không ghi vào lịch sử.
    if (!releaseFileLock) return { ok: false, message: fileLockBusyMessage };
    const result = await performBackup();
    await recordBackupAudit(actorId, "backup.run", { stamp: result.stamp, databaseBytes: result.databaseBytes });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordBackupFailure({ source: "windows", message: message.slice(0, 500) }).catch(() => undefined);
    return { ok: false, message };
  } finally {
    await releaseFileLock?.();
    operationInProgress = false;
  }
}

/** sessionKept: phiên đăng nhập của người bấm còn dùng được sau phục hồi; false thì họ phải đăng nhập lại (tài khoản không có trong bản phục hồi). */
export type LocalRestoreOutcome = { ok: true; preBackup: LocalBackupSuccess; media: MediaRestoreSummary; sessionKept: boolean } | { ok: false; message: string };

/**
 * "Phục hồi": kiểm tra checksum bản đã chọn, tự sao lưu dữ liệu hiện tại trước (không bỏ qua được), dựng bản
 * đã chọn vào database tạm (cũng là lần phục hồi thử), đưa lại media còn thiếu, rồi mới đổi tên database tạm
 * thành database thật. CMS/Website có thể báo lỗi một, hai giây lúc đổi tên; tải lại trang là xong. Nếu có lỗi
 * trước hoặc trong lúc đổi tên, database thật không bị đụng tới (hoặc được đổi tên trở lại).
 *
 * site_settings (gồm cả lịch sử sao lưu) nằm trong chính database bị phục hồi, nên bản mới mang theo đúng như
 * lúc tạo bản đang phục hồi — snapshotBackupBookkeeping/restoreBackupBookkeeping chụp lại trước và ghi đè lại
 * sau để lịch sử không bị "lùi về quá khứ", rồi recordBackupRestoreEvent thêm một dòng "đã phục hồi".
 */
export async function restoreLocalBackup(stamp: string, actorId?: string): Promise<LocalRestoreOutcome> {
  if (!backupStampSchema.safeParse(stamp).success) return { ok: false, message: "Tên bản sao lưu không hợp lệ." };
  if (operationInProgress) return { ok: false, message: busyMessage };
  if (!isOneClickBackupSupported()) return { ok: false, message: unsupportedBackupMessage };
  operationInProgress = true;
  let releaseFileLock: (() => Promise<void>) | null = null;
  let swapped = false; // từ lúc true, database thật đã là bản phục hồi: lỗi sau đó không còn "không mất gì"
  try {
    assertBackupSupported();
    const { database, user } = databaseCredentials();
    const { repoRoot, envFile, backupDir } = localBackupConfig();
    await assertRepoRoot(repoRoot);
    releaseFileLock = await acquireBackupFileLock(backupDir);
    if (!releaseFileLock) throw new Error(fileLockBusyMessage);

    const folder = path.join(backupDir, "db", stamp);
    const selected = await inspectBackupFolder(path.join(backupDir, "db"), stamp, database);
    if (!selected) throw new Error("Không tìm thấy bản sao lưu này trên máy (có thể đã bị xóa hoặc dọn vì quá cũ).");
    // Bản chép từ máy khác có thể mang tên database khác: pickMainDump chọn tệp .dump phù hợp.
    if (!selected.mainDump) throw new Error(selected.problem ?? "Không xác định được tệp .dump của database chính trong bản sao lưu này.");
    const dumpName = selected.mainDump;
    const dumpFile = path.join(folder, dumpName);
    await verifyDumpChecksum(folder, dumpName);

    const preBackup = await performBackup({ prune: false }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Không sao lưu được dữ liệu hiện tại trước khi phục hồi, dừng lại để an toàn: ${message}`);
    });
    const bookkeeping = await snapshotBackupBookkeeping(); // chụp SAU preBackup nên đã gồm cả preBackup
    const carriedSessions = actorId ? await snapshotActorSessions(actorId) : [];
    const previousDatabase = `iorder_before_restore_${preBackup.stamp.toLowerCase()}`;
    const runMaintenanceSql = (sql: string) => runInDbContainer(repoRoot, envFile, `psql -U '${user}' -d postgres -q -v ON_ERROR_STOP=1 -c '${sql}'`);

    const media = await withTemporaryDatabase({
      create: name => runInDbContainer(repoRoot, envFile, `createdb -U '${user}' '${name}'`),
      remove: name => runInDbContainer(repoRoot, envFile, `dropdb -U '${user}' --if-exists '${name}'`),
      use: async (staging) => {
        const loaded = await loadDumpAndCount(repoRoot, envFile, staging, dumpFile); // bản muốn phục hồi dùng được thì mới đi tiếp
        await assertSchemaNotNewer(repoRoot, loaded.latestMigration);
        // Media chỉ bổ sung tệp thiếu nên làm trước khi đổi database: lỗi ở đây không để lại gì cần dọn.
        const restoredMedia = await runMediaScript<MediaRestoreSummary>(repoRoot, "restore", path.join(backupDir, "media"));
        await swapDatabases({ run: runMaintenanceSql, live: database, staging, previous: previousDatabase });
        swapped = true;
        return restoredMedia;
      },
    });

    // Các kết nối cũ của Backend vừa bị ngắt khi đổi tên; thử lại vài lần nếu kết nối nào còn sót.
    let sessionKept = false;
    await retryAsync(async () => {
      sessionKept = (await restoreActorSessions(carriedSessions)) > 0;
      await restoreBackupBookkeeping(bookkeeping);
      await recordBackupRestoreEvent({ source: "windows", location: backupDir, repoDir: repoRoot, fromStamp: stamp });
    }, 3, 500);
    await recordBackupAudit(actorId, "backup.restore", { fromStamp: stamp, preBackupStamp: preBackup.stamp });
    // Bản cũ đã có trong preBackup; giữ nó lại chỉ tốn chỗ.
    await runInDbContainer(repoRoot, envFile, `dropdb -U '${user}' --if-exists --force '${previousDatabase}'`).catch(() => undefined);
    // Dọn bản cũ bị hoãn ở bước tạo bản an toàn; không xóa đúng bản vừa phục hồi từ đó (người dùng có thể cần lại).
    await pruneOldBackups(backupDir, await currentKeep(), [stamp]).catch(() => undefined);
    return { ok: true, preBackup, media, sessionKept };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // DatabaseSwapError đã tự mô tả database nào còn dữ liệu cũ (đã đổi lại hay cần người can thiệp).
    if (error instanceof DatabaseSwapError) return { ok: false, message };
    if (swapped) return { ok: false, message: `Đã phục hồi dữ liệu xong nhưng bước ghi lịch sử sau đó lỗi: ${message}. Dữ liệu đã đúng bản được chọn; tải lại trang để kiểm tra.` };
    return { ok: false, message };
  } finally {
    await releaseFileLock?.();
    operationInProgress = false;
  }
}

// --- Thư viện bản sao lưu trên đĩa: xem, tải về, xóa tay. Bản do CMS/script tạo hoặc do người vận hành chép vào
// thư mục db đều hiện như nhau (xem backup-library.ts). ---

/** null khi database không chạy trên máy này: các thao tác một cú bấm không hỗ trợ, CMS ẩn mục này. */
export async function listLocalBackups(): Promise<LocalBackupLibrary | null> {
  try {
    assertBackupSupported();
    const { database } = databaseCredentials();
    const library = await scanBackupLibrary(localBackupConfig().backupDir, database);
    // Trong Docker thư mục thật (vd. /backups) là đường dẫn trong container, vô nghĩa với người vận hành: BACKUP_DISPLAY_DIR là chỗ họ thấy trên máy.
    const shown = process.env.BACKUP_DISPLAY_DIR?.trim().replace(/[\\/]+$/, "");
    return shown ? { ...library, backupDir: shown, dbDir: `${shown}/db` } : library;
  } catch {
    return null;
  }
}

export type LocalDeleteOutcome = { ok: true } | { ok: false; message: string; refused: boolean };

/** Xóa tay một bản sao lưu. Chỉ chạy khi không có lượt sao lưu/phục hồi nào đang chạy (kể cả script theo lịch). */
export async function deleteLocalBackup(stamp: string, actorId?: string): Promise<LocalDeleteOutcome> {
  if (!backupStampSchema.safeParse(stamp).success) return { ok: false, message: "Tên bản sao lưu không hợp lệ.", refused: true };
  if (operationInProgress) return { ok: false, message: busyMessage, refused: true };
  operationInProgress = true;
  let releaseFileLock: (() => Promise<void>) | null = null;
  try {
    assertBackupSupported();
    const { database } = databaseCredentials();
    const { backupDir } = localBackupConfig();
    releaseFileLock = await acquireBackupFileLock(backupDir);
    if (!releaseFileLock) return { ok: false, message: fileLockBusyMessage, refused: true };
    await deleteBackupFolder(backupDir, stamp, database);
    await recordBackupAudit(actorId, "backup.delete", { stamp });
    return { ok: true };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error), refused: error instanceof BackupRefusedError };
  } finally {
    await releaseFileLock?.();
    operationInProgress = false;
  }
}

export type BackupDownload = { ok: true; fileName: string; size: number; stream: () => Readable } | { ok: false; message: string; refused: boolean };

/**
 * Đóng gói một bản sao lưu (các tệp .dump + SHA256SUMS) thành .zip để cất ở nơi khác hoặc nhập vào máy khác. Kiểm tra
 * checksum trước để không đưa người dùng một bản đã hỏng mà tưởng còn tốt. Media nằm ở thư mục media riêng, không có trong gói.
 */
export async function prepareBackupDownload(stamp: string, actorId?: string): Promise<BackupDownload> {
  if (!backupStampSchema.safeParse(stamp).success) return { ok: false, message: "Tên bản sao lưu không hợp lệ.", refused: true };
  try {
    assertBackupSupported();
    const { database } = databaseCredentials();
    const { backupDir } = localBackupConfig();
    const dbDir = path.join(backupDir, "db");
    const backup = await inspectBackupFolder(dbDir, stamp, database);
    if (!backup) return { ok: false, message: "Không tìm thấy bản sao lưu này trên máy (có thể đã bị xóa hoặc dọn).", refused: true };
    if (!backup.mainDump || !backup.hasChecksums) return { ok: false, message: backup.problem ?? "Bản sao lưu thiếu tệp.", refused: true };
    const folder = path.join(dbDir, stamp);
    for (const dump of backup.dumps) await verifyDumpChecksum(folder, dump);
    const zip = await createStoredZip([...backup.dumps, "SHA256SUMS"].map((name) => ({ name, file: path.join(folder, name) })), backup.takenAt);
    await recordBackupAudit(actorId, "backup.export", { stamp, bytes: zip.size });
    return { ok: true, fileName: `iorder-sao-luu-${stamp}.zip`, size: zip.size, stream: zip.stream };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error), refused: error instanceof BackupRefusedError || error instanceof BackupIntegrityError };
  }
}

// --- Tải bản sao lưu lên (CMS gửi từng mảnh qua PUT /api/v1/admin/backup/upload, xem backup-upload.ts). Route đã bắt xác nhận mật
// khẩu của tài khoản Super Admin trước khi mở phiên và trước khi phục hồi. Bản tải lên chỉ được đưa vào danh sách (như bản chép tay
// vào thư mục db): muốn dùng vẫn phải bấm Phục hồi, qua đủ các bước kiểm tra và tự sao lưu hiện trạng như mọi bản khác. ---

export type LocalUploadStartOutcome = { ok: true; uploadId: string; chunkBytes: number } | { ok: false; message: string; refused: boolean };
export type LocalUploadOutcome = { ok: true; stamp: string; bytes: number; kind: "zip" | "dump" } | { ok: false; message: string; refused: boolean };

function uploadFailure(error: unknown): { ok: false; message: string; refused: boolean } {
  const message = error instanceof Error ? error.message : String(error);
  const refused = error instanceof BackupUploadError || error instanceof BackupIntegrityError || error instanceof ZipFormatError || message === unsupportedBackupMessage;
  return { ok: false, message, refused };
}

/** Mở phiên tải lên. Chưa đụng tới bản sao lưu nào nên không cần khóa; chỉ tạo thư mục tạm .upload-<mã> trong db. */
export async function startLocalBackupUpload(input: { userId: string; fileName: string; size: number }): Promise<LocalUploadStartOutcome> {
  try {
    assertBackupSupported();
    const session = await startBackupUpload({ dbDir: path.join(localBackupConfig().backupDir, "db"), ...input });
    return { ok: true, uploadId: session.id, chunkBytes: session.chunkBytes };
  } catch (error) {
    return uploadFailure(error);
  }
}

const dumpNamePattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.dump$/;
// Mục lục của bản sao lưu iOrder luôn có bảng users và sổ migration: tệp .dump của hệ thống khác bị từ chối sớm thay vì lúc phục hồi.
const iorderTocPatterns = [/__drizzle_migrations/, /\bTABLE\s+public\s+users\b/];

async function sniffArchive(file: string): Promise<"zip" | "dump" | null> {
  const handle = await open(file, "r");
  try {
    const head = Buffer.alloc(5);
    await handle.read(head, 0, 5, 0);
    if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return "zip";
    if (head.toString("latin1") === "PGDMP") return "dump";
    return null;
  } finally {
    await handle.close();
  }
}

/** pg_restore --list chỉ đọc mục lục, không chạy SQL nào trong tệp. */
async function assertIOrderDump(repoRoot: string, envFile: string, dumpFile: string, workDir: string) {
  const tocFile = path.join(workDir, "toc.txt");
  await runInDbContainer(repoRoot, envFile, "pg_restore --list", { input: dumpFile, output: tocFile }).catch(() => {
    throw new BackupUploadError("pg_restore không đọc được tệp .dump này (hỏng, bị cắt cụt, hoặc không phải định dạng custom của pg_dump -Fc).", "INVALID_INPUT");
  });
  const toc = await readFile(tocFile, "utf8");
  if (!iorderTocPatterns.every((pattern) => pattern.test(toc))) {
    throw new BackupUploadError("Đây không phải bản sao lưu database của iOrder (không thấy bảng users và sổ migration).", "INVALID_INPUT");
  }
}

/**
 * Hoàn tất tải lên: giải nén (nếu là .zip), kiểm checksum, đọc thử mục lục rồi đổi tên thư mục vào <sao-lưu>/db/<mã-thời-gian>.
 * Mã lấy từ tên tệp tải về (iorder-sao-luu-<mã>.zip) nếu hợp lệ, chưa có và chưa ở tương lai; không thì lấy giờ hiện tại.
 */
export async function finishLocalBackupUpload(uploadId: string, actorId: string): Promise<LocalUploadOutcome> {
  if (operationInProgress) return { ok: false, message: busyMessage, refused: true };
  operationInProgress = true;
  let releaseFileLock: (() => Promise<void>) | null = null;
  let session: UploadSession | null = null;
  try {
    assertBackupSupported();
    const { database } = databaseCredentials();
    const { repoRoot, envFile, backupDir } = localBackupConfig();
    await assertRepoRoot(repoRoot);
    releaseFileLock = await acquireBackupFileLock(backupDir);
    if (!releaseFileLock) return { ok: false, message: fileLockBusyMessage, refused: true };
    session = takeBackupUpload(uploadId, actorId);

    const dbDir = path.join(backupDir, "db");
    const staged = path.join(session.dir, "files");
    await mkdir(staged);
    const kind = await sniffArchive(session.file);
    if (!kind) throw new BackupUploadError("Tệp không phải gói .zip tải về từ CMS, cũng không phải tệp .dump của pg_dump (định dạng custom -Fc).", "INVALID_INPUT");

    let dumps: string[];
    if (kind === "zip") {
      const names = await extractZipEntries(session.file, staged, { accept: (name) => name === "SHA256SUMS" || dumpNamePattern.test(name), maxTotalBytes: backupUploadMaxBytes });
      dumps = names.filter((name) => name !== "SHA256SUMS").sort();
      if (!dumps.length) throw new BackupUploadError("Gói .zip không có tệp .dump nào.", "INVALID_INPUT");
      if (!names.includes("SHA256SUMS")) throw new BackupUploadError("Gói .zip thiếu tệp SHA256SUMS. Hãy dùng đúng gói tải về từ CMS (gồm tệp .dump và SHA256SUMS).", "INVALID_INPUT");
      for (const dump of dumps) await verifyDumpChecksum(staged, dump);
    } else {
      // Tệp .dump lẻ không có checksum của người gửi: đặt tên như bản của database chính và tự ghi checksum để các bước sau còn phát hiện hỏng.
      const name = `${database}.dump`;
      dumps = [name];
      await rename(session.file, path.join(staged, name));
      await writeFile(path.join(staged, "SHA256SUMS"), `${await sha256File(path.join(staged, name))}  ./${name}\n`, "utf8");
    }
    const mainDump = pickMainDump(dumps, database);
    if (!mainDump) throw new BackupUploadError("Không xác định được tệp .dump của database chính trong gói.", "INVALID_INPUT");
    await assertIOrderDump(repoRoot, envFile, path.join(staged, mainDump), session.dir);

    const named = /\d{8}T\d{6}Z/.exec(session.fileName)?.[0];
    const exists = (folder: string) => stat(folder).then(() => true, () => false);
    const usable = named !== undefined && backupStampSchema.safeParse(named).success && stampToDate(named).getTime() <= Date.now() && !(await exists(path.join(dbDir, named)));
    let stamp = usable ? named : stampNow();
    // Hai lần tải trong cùng một giây (mã là giờ hiện tại): nhích lên từng giây tới mã còn trống thay vì từ chối.
    for (let tries = 0; await exists(path.join(dbDir, stamp)); tries++) {
      if (tries >= 60) throw new BackupUploadError("Không tìm được mã thời gian còn trống cho bản sao lưu này, hãy thử lại sau giây lát.", "CONFLICT");
      stamp = stampFrom(new Date(stampToDate(stamp).getTime() + 1_000));
    }
    await rename(staged, path.join(dbDir, stamp));
    const bytes = session.size;
    await recordBackupAudit(actorId, "backup.upload", { stamp, bytes, kind });
    return { ok: true, stamp, bytes, kind };
  } catch (error) {
    return uploadFailure(error);
  } finally {
    // Thư mục tạm (tệp đã ghép, phần giải nén dở, mục lục) luôn bị xóa; phần đã đổi tên vào db thì không còn nằm trong đó.
    if (session) await discardBackupUpload(session).catch(() => undefined);
    await releaseFileLock?.();
    operationInProgress = false;
  }
}

// --- Lịch tự động hằng đêm trên Windows: đăng ký thẳng vào Task Scheduler bằng schtasks.exe (có sẵn trên
// Windows, không cần quyền quản trị để tạo tác vụ cho chính tài khoản đang đăng nhập) — người dùng chỉ bấm
// nút, không phải tự mở Task Scheduler hay gõ lệnh. Tác vụ chạy scripts/backup.ps1 trực tiếp (không qua CMS)
// nên vẫn chạy được cả khi không ai mở CMS lúc đó.

export async function isNightlyBackupScheduled(): Promise<boolean> {
  if (!isNightlyScheduleSupported()) return false;
  try {
    await execFileAsync("schtasks", ["/Query", "/TN", scheduledTaskName]);
    return true;
  } catch {
    return false;
  }
}

export async function scheduleNightlyBackup(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isOneClickBackupSupported()) return { ok: false, message: unsupportedBackupMessage };
  if (!isNightlyScheduleSupported()) return { ok: false, message: scheduleUnavailableMessage };
  try {
    const { repoRoot } = localBackupConfig();
    await assertRepoRoot(repoRoot);
    const scriptPath = path.join(repoRoot, "scripts", "backup.ps1");
    const command = `powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`;
    await execFileAsync("schtasks", ["/Create", "/SC", "DAILY", "/ST", "21:00", "/TN", scheduledTaskName, "/TR", command, "/F"]);
    return { ok: true };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

export async function unscheduleNightlyBackup(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isOneClickBackupSupported()) return { ok: false, message: unsupportedBackupMessage };
  if (!isNightlyScheduleSupported()) return { ok: false, message: scheduleUnavailableMessage };
  try {
    await execFileAsync("schtasks", ["/Delete", "/TN", scheduledTaskName, "/F"]);
    return { ok: true };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
