import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, landingSiteReleases, landingSites, users } from "@iorder/shared/db/schema";
import { ensureMediaBucket, hasStoredObject, listStoredObjects, putStoredObject, removeStoredObject } from "../media/storage";
import { createPreviewToken, verifyPreviewToken } from "../publishing/preview-token";
import { getPublishingConfig } from "../settings/publishing.service";
import { assertContentVersion, ContentVersionConflictError } from "../shared/content-version";
import { logger } from "../shared/logger";
import {
  landingContentType, landingCreateSchema, landingDomainCheckSchema, landingDomainProblem, landingEntryPathSchema, landingFilesSchema, landingFilesWriteSchema, landingMaxFileBytes, landingMaxFiles, landingMaxTotalBytes, landingNotFoundModeSchema,
  landingReleaseWriteSchema, landingRuleProblem, landingRuleSchema, landingSettingsWriteSchema, unusedLandingBlobs,
  type LandingDomainCheck, type LandingFile, type LandingRegistry, type LandingRuntime, type LandingSiteDetail, type LandingSiteSummary,
} from "./landing-sites.contract";

type Row = typeof landingSites.$inferSelect;
type Db = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Yêu cầu hợp lệ về hình thức nhưng không làm được (trùng tên miền, thiếu index.html…); câu báo lỗi hiện thẳng cho người vận hành. */
export class LandingSiteError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 400) { super(message); this.name = "LandingSiteError"; }
}
const missing = () => new LandingSiteError("Landing page không còn trong CMS. Hãy tải lại trang.", 404);

export const landingStorageKey = (siteId: string, sha256: string) => `landing-sites/${siteId}/${sha256}`;

// Dữ liệu jsonb hỏng (sửa tay trong DB) không được làm sập cả danh sách: ghi log rồi coi như trống.
function stored<T>(schema: z.ZodType<T>, value: unknown, fallback: T, what: string): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  logger.error("Dữ liệu landing page trong database không đúng cấu trúc.", { what, issues: parsed.error.issues.slice(0, 3).map((issue) => `${issue.path.join(".")}: ${issue.message}`) });
  return fallback;
}
const filesOf = (value: unknown): LandingFile[] => stored(landingFilesSchema, value, [], "files");
const entriesOf = (row: Row) => stored(z.array(landingEntryPathSchema), row.entryPaths, [], "entry_paths");
const rulesOf = (row: Row) => stored(z.array(landingRuleSchema), row.redirectRules, [], "redirect_rules");
const modeOf = (row: Row) => stored(landingNotFoundModeSchema, row.notFoundMode, "not_found", "not_found_mode");
const totalBytes = (files: readonly LandingFile[]) => files.reduce((sum, file) => sum + file.size, 0);
const signature = (files: readonly LandingFile[]) => files.map((file) => `${file.path}\n${file.sha256}`).sort().join("\n");

function summaryOf(row: Row, live: readonly LandingFile[] | null): LandingSiteSummary {
  const files = filesOf(row.draftFiles);
  return {
    id: row.id, code: row.code, name: row.name, domain: row.domain, isEnabled: row.isEnabled, domainVerified: Boolean(row.domainVerifiedAt), liveReleaseNumber: row.liveReleaseNumber,
    fileCount: files.length, hasDraftChanges: files.length > 0 && signature(files) !== signature(live ?? []), updatedAt: row.updatedAt.toISOString(),
  };
}

/** Tệp của phiên bản đang chạy theo từng landing. */
async function liveFiles(rows: readonly Row[], db: Db | Transaction = getDb()): Promise<Map<string, LandingFile[]>> {
  const live = rows.filter((row) => row.liveReleaseNumber !== null);
  if (!live.length) return new Map();
  const releases = await db.select({ siteId: landingSiteReleases.siteId, number: landingSiteReleases.number, files: landingSiteReleases.files })
    .from(landingSiteReleases).innerJoin(landingSites, and(eq(landingSites.id, landingSiteReleases.siteId), eq(landingSites.liveReleaseNumber, landingSiteReleases.number))).where(inArray(landingSites.id, live.map((row) => row.id)));
  return new Map(releases.map((release) => [release.siteId, filesOf(release.files)]));
}

export async function listLandingSites(): Promise<LandingSiteSummary[]> {
  const rows = await getDb().select().from(landingSites).orderBy(asc(landingSites.createdAt), asc(landingSites.name));
  const live = await liveFiles(rows);
  return rows.map((row) => summaryOf(row, live.get(row.id) ?? null));
}

export async function getLandingSite(id: string): Promise<LandingSiteDetail> {
  const [row] = await getDb().select().from(landingSites).where(eq(landingSites.id, id)).limit(1);
  if (!row) throw missing();
  const releases = await getDb().select({ number: landingSiteReleases.number, files: landingSiteReleases.files, totalBytes: landingSiteReleases.totalBytes, note: landingSiteReleases.note, createdAt: landingSiteReleases.createdAt, createdByName: users.fullName })
    .from(landingSiteReleases).leftJoin(users, eq(users.id, landingSiteReleases.createdBy)).where(eq(landingSiteReleases.siteId, id)).orderBy(desc(landingSiteReleases.number)).limit(30);
  const live = await liveFiles([row]);
  return {
    ...summaryOf(row, live.get(id) ?? null), version: row.version, files: filesOf(row.draftFiles), entryPaths: entriesOf(row), redirectRules: rulesOf(row), notFoundMode: modeOf(row),
    domainCheck: row.domainCheck === null ? null : stored(landingDomainCheckSchema.nullable(), row.domainCheck, null, "domain_check"),
    releases: releases.map((release) => ({ number: release.number, fileCount: filesOf(release.files).length, totalBytes: release.totalBytes, note: release.note, createdAt: release.createdAt.toISOString(), createdByName: release.createdByName })),
  };
}

// Tên miền là khóa duy nhất; đường dẫn vào trên iorder.vn cũng không được trùng giữa các landing (landing đứng sau sẽ không bao giờ nhận được khách).
async function assertAvailable(tx: Transaction, siteId: string | null, values: { code?: string; domain: string | null; entryPaths?: readonly string[] }) {
  for (const row of await tx.select().from(landingSites)) {
    if (row.id === siteId) continue;
    if (values.code && row.code === values.code) throw new LandingSiteError(`Mã “${values.code}” đã dùng cho landing page ${row.name}.`, 409);
    if (values.domain && row.domain === values.domain) throw new LandingSiteError(`Tên miền ${values.domain} đã gắn với landing page ${row.name}.`, 409);
    const shared = values.entryPaths?.find((path) => entriesOf(row).includes(path));
    if (shared) throw new LandingSiteError(`Đường dẫn ${shared} đã dùng cho landing page ${row.name}.`, 409);
  }
}
async function assertDomain(domain: string | null, takenHosts: readonly (string | null | undefined)[]) {
  const problem = landingDomainProblem(domain, [...takenHosts, (await getPublishingConfig()).siteUrl]);
  if (problem) throw new LandingSiteError(problem);
}

export async function createLandingSite(raw: unknown, userId: string, takenHosts: readonly (string | null | undefined)[]): Promise<LandingSiteDetail> {
  const values = landingCreateSchema.parse(raw);
  await assertDomain(values.domain, takenHosts);
  const id = await getDb().transaction(async (tx) => {
    await assertAvailable(tx, null, values);
    // Đường dẫn vào mặc định theo mã (/proevc) nếu còn trống; người vận hành sửa ở phần Chuyển hướng.
    const entry = landingEntryPathSchema.safeParse(values.code);
    const taken = new Set((await tx.select().from(landingSites)).flatMap(entriesOf));
    const entryPaths = entry.success && !taken.has(entry.data) ? [entry.data] : [];
    const [created] = await tx.insert(landingSites).values({ ...values, entryPaths, redirectRules: [{ from: "/iorder", to: "/", statusCode: 302 }], createdBy: userId }).returning({ id: landingSites.id });
    await tx.insert(auditLogs).values({ userId, action: "landing_site.create", entityType: "landing_site", entityId: created!.id, beforeData: null, afterData: values });
    return created!.id;
  });
  return getLandingSite(id);
}

/** Khóa dòng, kiểm phiên bản, ghi thay đổi do `change` trả về và nhật ký trong một transaction. */
async function mutate(id: string, expectedVersion: number, userId: string, action: string, change: (row: Row, tx: Transaction) => Promise<{ set: Partial<typeof landingSites.$inferInsert>; before?: unknown; after?: unknown }>) {
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(landingSites).where(eq(landingSites.id, id)).for("update");
    if (!row) throw missing();
    assertContentVersion(row.version, expectedVersion);
    const { set, before = null, after = null } = await change(row, tx);
    await tx.update(landingSites).set({ ...set, version: row.version + 1, updatedAt: new Date() }).where(eq(landingSites.id, id));
    await tx.insert(auditLogs).values({ userId, action, entityType: "landing_site", entityId: id, beforeData: before, afterData: after });
  });
  return getLandingSite(id);
}

export async function updateLandingSite(id: string, raw: unknown, userId: string, takenHosts: readonly (string | null | undefined)[]) {
  const { expectedVersion, values } = landingSettingsWriteSchema.parse(raw);
  await assertDomain(values.domain, takenHosts);
  const loop = landingRuleProblem(values.redirectRules, values.entryPaths, values.domain);
  if (loop) throw new LandingSiteError(loop);
  return mutate(id, expectedVersion, userId, "landing_site.update", async (row, tx) => {
    await assertAvailable(tx, id, values);
    if (values.isEnabled && row.liveReleaseNumber === null) throw new LandingSiteError("Hãy đưa mã nguồn lên mạng ít nhất một lần trước khi bật landing page.");
    const domainChanged = row.domain !== values.domain;
    return {
      set: { ...values, ...(domainChanged ? { domainCheck: null, domainVerifiedAt: null } : {}) },
      before: { name: row.name, domain: row.domain, isEnabled: row.isEnabled, entryPaths: row.entryPaths, redirectRules: row.redirectRules, notFoundMode: row.notFoundMode }, after: values,
    };
  });
}

/** Lưu nội dung tệp vào kho theo mã băm (nội dung trùng không lưu lại). Tệp chỉ thành một phần của landing khi `writeLandingFiles` ghi vào danh sách. */
export async function storeLandingBlob(id: string, bytes: Uint8Array): Promise<{ sha256: string; size: number }> {
  if (bytes.length > landingMaxFileBytes) throw new LandingSiteError("Mỗi tệp tối đa 8 MB. Video dài nên đăng YouTube rồi nhúng vào trang.");
  const [row] = await getDb().select({ id: landingSites.id }).from(landingSites).where(eq(landingSites.id, id)).limit(1);
  if (!row) throw missing();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const storageKey = landingStorageKey(id, sha256);
  await ensureMediaBucket();
  if (!await hasStoredObject(storageKey)) await putStoredObject({ storageKey, body: bytes, mimeType: "application/octet-stream" });
  return { sha256, size: bytes.length };
}

export async function writeLandingFiles(id: string, raw: unknown, userId: string) {
  const input = landingFilesWriteSchema.parse(raw);
  // Dung lượng lấy từ kho tệp, không tin số do trình duyệt gửi; tệp chưa tải lên xong thì từ chối thay vì ghi một dòng trỏ vào chỗ trống.
  const sizes = input.set.length ? new Map((await listStoredObjects(landingStorageKey(id, ""))).map((item) => [item.key, item.size])) : new Map<string, number>();
  const added = input.set.map(({ path, sha256 }): LandingFile => {
    const size = sizes.get(landingStorageKey(id, sha256));
    if (size === undefined) throw new LandingSiteError(`Tệp ${path} chưa tải lên xong. Vui lòng tải lại.`);
    return { path, sha256, size };
  });
  return mutate(id, input.expectedVersion, userId, "landing_site.files", async (row) => {
    const before = filesOf(row.draftFiles);
    const next = new Map<string, LandingFile>((input.mode === "replace" ? [] : before).map((file) => [file.path, file]));
    for (const path of input.remove) next.delete(path);
    for (const file of added) next.set(file.path, file);
    const files = [...next.values()].sort((a, b) => a.path.localeCompare(b.path, "en"));
    if (files.length > landingMaxFiles) throw new LandingSiteError(`Mỗi landing page tối đa ${landingMaxFiles.toLocaleString("vi-VN")} tệp.`);
    if (totalBytes(files) > landingMaxTotalBytes) throw new LandingSiteError("Tổng dung lượng mã nguồn vượt 200 MB.");
    return { set: { draftFiles: files }, before: { files: before.length }, after: { mode: input.mode, files: files.length, set: added.slice(0, 50).map((file) => file.path), removed: input.remove.slice(0, 50) } };
  });
}

async function releaseFiles(tx: Transaction, siteId: string, number: number) {
  const [release] = await tx.select({ files: landingSiteReleases.files }).from(landingSiteReleases).where(and(eq(landingSiteReleases.siteId, siteId), eq(landingSiteReleases.number, number))).limit(1);
  if (!release) throw new LandingSiteError(`Không còn phiên bản ${number}.`, 404);
  return filesOf(release.files);
}

/** Xóa tệp trong kho sau khi DB đã xóa nơi dùng chúng; lỗi dọn chỉ để lại tệp thừa nên chỉ ghi log. */
async function cleanStorage(siteId: string, readKeys: () => Promise<string[]>, problem: string) {
  try { for (const key of await readKeys()) await removeStoredObject(key); }
  catch (error) { logger.error(problem, { siteId, error }); }
}

/** Xóa hẳn một phiên bản cũ cùng những tệp chỉ phiên bản đó dùng. Bản đang chạy không xóa được. */
async function removeLandingRelease(id: string, number: number, expectedVersion: number, userId: string) {
  let unused: string[] = [];
  const site = await mutate(id, expectedVersion, userId, "landing_site.remove_release", async (row, tx) => {
    if (row.liveReleaseNumber === number) throw new LandingSiteError(`Bản ${number} đang chạy nên chưa xóa được. Hãy chuyển sang bản khác trước.`);
    const files = await releaseFiles(tx, id, number);
    await tx.delete(landingSiteReleases).where(and(eq(landingSiteReleases.siteId, id), eq(landingSiteReleases.number, number)));
    const rest = await tx.select({ files: landingSiteReleases.files }).from(landingSiteReleases).where(eq(landingSiteReleases.siteId, id));
    unused = unusedLandingBlobs(files, [filesOf(row.draftFiles), ...rest.map((release) => filesOf(release.files))]);
    return { set: {}, before: { number, files: files.length } };
  });
  await cleanStorage(id, async () => unused.map((sha256) => landingStorageKey(id, sha256)), "Không dọn hết tệp của phiên bản landing page đã xóa.");
  return site;
}

/** Đưa bản nháp lên thành phiên bản mới (lần đầu thì bật landing luôn), quay lại một phiên bản cũ (khách thấy bản đó ngay và bản nháp cũng về bản đó), hoặc xóa một phiên bản cũ. */
export async function writeLandingRelease(id: string, raw: unknown, userId: string) {
  const input = landingReleaseWriteSchema.parse(raw);
  if (input.action === "remove_release") return removeLandingRelease(id, input.number, input.expectedVersion, userId);
  return mutate(id, input.expectedVersion, userId, `landing_site.${input.action}`, async (row, tx) => {
    if (input.action === "activate") {
      const draftFiles = await releaseFiles(tx, id, input.number);
      return { set: { liveReleaseNumber: input.number, draftFiles }, before: { number: row.liveReleaseNumber }, after: { number: input.number } };
    }
    const files = filesOf(row.draftFiles);
    if (!files.some((file) => file.path === "index.html")) throw new LandingSiteError("Mã nguồn chưa có tệp index.html ở thư mục gốc nên trang chủ sẽ trống. Hãy tải đủ tệp rồi đưa lên mạng.");
    const [last] = await tx.select({ number: max(landingSiteReleases.number) }).from(landingSiteReleases).where(eq(landingSiteReleases.siteId, id));
    const number = (last?.number ?? 0) + 1;
    await tx.insert(landingSiteReleases).values({ siteId: id, number, files, totalBytes: totalBytes(files), note: input.note, createdBy: userId });
    // Sau lần đầu, bật/tắt là lựa chọn của người vận hành nên đưa bản mới lên không tự bật lại.
    return { set: { liveReleaseNumber: number, ...(row.liveReleaseNumber === null ? { isEnabled: true } : {}) }, before: { number: row.liveReleaseNumber }, after: { number, files: files.length, note: input.note } };
  });
}

/** Xóa hẳn landing: mọi phiên bản và tệp trong kho. */
export async function deleteLandingSite(id: string, expectedVersion: number, userId: string) {
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(landingSites).where(eq(landingSites.id, id)).for("update");
    if (!row) throw missing();
    if (row.version !== expectedVersion) throw new ContentVersionConflictError();
    if (row.isEnabled) throw new LandingSiteError("Landing page đang bật. Hãy tắt landing page trước khi xóa.");
    await tx.delete(landingSites).where(eq(landingSites.id, id));
    await tx.insert(auditLogs).values({ userId, action: "landing_site.delete", entityType: "landing_site", entityId: id, beforeData: { code: row.code, name: row.name, domain: row.domain }, afterData: null });
  });
  await cleanStorage(id, async () => (await listStoredObjects(landingStorageKey(id, ""))).map((object) => object.key), "Không dọn hết tệp của landing page đã xóa.");
}

/** Tệp trong bản nháp để CMS mở sửa hoặc tải về. */
export async function findLandingDraftFile(id: string, path: string) {
  const [row] = await getDb().select().from(landingSites).where(eq(landingSites.id, id)).limit(1);
  if (!row) throw missing();
  const file = filesOf(row.draftFiles).find((item) => item.path === path);
  if (!file || !landingContentType(file.path)) throw new LandingSiteError("Tệp không còn trong bản nháp.", 404);
  return { file, storageKey: landingStorageKey(id, file.sha256) };
}

/** Lưu kết quả kiểm tra tên miền. Không tăng phiên bản: đây là trạng thái đo được, không phải nội dung người khác đang sửa. */
export async function saveLandingDomainCheck(id: string, domain: string, check: LandingDomainCheck) {
  await getDb().update(landingSites).set({ domainCheck: check, domainVerifiedAt: check.ok ? new Date() : null }).where(and(eq(landingSites.id, id), eq(landingSites.domain, domain)));
}

function runtimeOf(row: Row, files: LandingFile[] | null): LandingRuntime {
  return { id: row.id, name: row.name, domain: row.domain, domainVerified: Boolean(row.domainVerifiedAt), entryPaths: entriesOf(row), redirectRules: rulesOf(row), notFoundMode: modeOf(row), files };
}
const originOf = (siteUrl: string | null) => { try { return siteUrl ? new URL(siteUrl).origin : null; } catch { return null; } };

/** Mọi landing có tên miền, cho website nhận yêu cầu. Landing chưa bật vẫn có mặt (files = null) để tên miền đó không hiện nhầm website iOrder. */
export async function getLandingRegistry(): Promise<LandingRegistry> {
  const rows = (await getDb().select().from(landingSites).orderBy(asc(landingSites.createdAt))).filter((row) => row.domain);
  const [live, config] = await Promise.all([liveFiles(rows.filter((row) => row.isEnabled)), getPublishingConfig()]);
  return { websiteOrigin: originOf(config.siteUrl), sites: rows.map((row) => runtimeOf(row, row.isEnabled ? live.get(row.id) ?? null : null)) };
}

export async function issueLandingPreview(id: string) {
  const { files } = await getLandingSite(id);
  if (!files.some((file) => file.path === "index.html")) throw new LandingSiteError("Bản nháp chưa có tệp index.html ở thư mục gốc nên chưa xem trước được.");
  return { token: createPreviewToken("landing", id) };
}
/** Bản nháp theo token xem trước (hết hạn sau 1 giờ); null khi token không hợp lệ. */
export async function getLandingPreview(token: string): Promise<LandingRegistry | null> {
  const claims = verifyPreviewToken(token);
  if (claims?.kind !== "landing") return null;
  const [row] = await getDb().select().from(landingSites).where(eq(landingSites.id, claims.id)).limit(1);
  if (!row) return null;
  return { websiteOrigin: originOf((await getPublishingConfig()).siteUrl), sites: [runtimeOf(row, filesOf(row.draftFiles))] };
}
