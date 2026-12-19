import { z } from "zod";

type StateCheck = { pathname: string; payload: unknown; request: { id?: string; expectedVersion: number }; status: "archived" | "draft"; version: number };

// Equipment POST returns only ID/version; its response does not expose status.
function equipmentCollectionConfirmed({ payload, request, version }: StateCheck) {
  const saved = z.object({ id: z.string().uuid(), version: z.literal(version) }).safeParse(payload);
  return Boolean(request.id && saved.success && saved.data.id === request.id);
}

function equipmentItemConfirmed({ pathname, payload, status, version }: StateCheck) {
  const saved = z.object({ id: z.string().uuid(), status: z.literal(status), version: z.literal(version) }).safeParse(payload && typeof payload === "object" ? Reflect.get(payload, "equipment") : undefined);
  const expectedId = pathname.split("/").at(-1);
  return Boolean(expectedId && saved.success && saved.data.id === expectedId);
}

function contentEntityKey(pathname: string) {
  if (pathname === "/api/v1/admin/pages") return "page";
  if (pathname.startsWith("/api/v1/admin/posts/")) return "post";
  return pathname.startsWith("/api/v1/admin/offerings/") ? "offering" : undefined;
}

function contentConfirmed({ pathname, payload, request, status, version }: StateCheck) {
  const key = contentEntityKey(pathname);
  const expectedId = key === "page" ? request.id : pathname.split("/").at(-1);
  const entity = payload && typeof payload === "object" && key ? Reflect.get(payload, key) : undefined;
  const saved = z.object({ id: z.string().uuid(), draftVersion: z.literal(version), status: z.literal(status) }).safeParse(entity);
  return Boolean(expectedId && saved.success && saved.data.id === expectedId);
}

function stateConfirmed(check: StateCheck) {
  if (check.pathname === "/api/v1/admin/equipment") return equipmentCollectionConfirmed(check);
  if (check.pathname.startsWith("/api/v1/admin/equipment/")) return equipmentItemConfirmed(check);
  return contentConfirmed(check);
}

export function validateContentStateResponse(payload: unknown, requestUrl: string, body: unknown, action: "archive" | "restore" | "publish"): void {
  const fail = () => { throw new Error("Chưa xác nhận được kết quả cập nhật. Hãy tải lại danh sách để kiểm tra trước khi thử lại."); };
  const request = z.object({ id: z.string().uuid().optional(), expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1) }).safeParse(body);
  if (!request.success) return fail();
  const pathname = new URL(requestUrl, "http://cms.local").pathname;
  const status = action === "archive" ? "archived" : "draft";
  if (!stateConfirmed({ pathname, payload, request: request.data, status, version: request.data.expectedVersion + 1 })) fail();
}

export function parseDeletedEntityId(payload: unknown, requestUrl: string): string {
  const parsed = z.object({ deletedId: z.string().uuid() }).safeParse(payload);
  const pathname = new URL(requestUrl, "http://cms.local").pathname;
  const expectedId = pathname.split("/").at(-1);
  if (!parsed.success || !z.string().uuid().safeParse(expectedId).success || parsed.data.deletedId !== expectedId) {
    throw new Error("Chưa xác nhận được kết quả xóa. Hãy tải lại danh sách để kiểm tra trước khi thử lại.");
  }
  return parsed.data.deletedId;
}

export function parseSavedEntityVersion(payload: unknown, expectedVersion: number): number {
  const parsed = z.object({ version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).safeParse(payload);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !parsed.success || parsed.data.version !== expectedVersion) {
    throw new Error("Phiên bản phản hồi lưu không khớp. Hãy kiểm tra danh sách trước khi thử lại.");
  }
  return parsed.data.version;
}

export function parseSavedEntityId(payload: unknown, expectedId?: string): string {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(payload);
  if (!parsed.success || (expectedId !== undefined && parsed.data.id !== expectedId)) {
    throw new Error("Phản hồi lưu không hợp lệ hoặc không khớp. Hãy kiểm tra danh sách trước khi thử lại.");
  }
  return parsed.data.id;
}

export function parseAdminDetailPayload<T extends { id: string }>(payload: unknown, key: string, schema: z.ZodType<T>, expectedId: string): T {
  const value = payload && typeof payload === "object" ? Reflect.get(payload, key) : undefined;
  const parsed = schema.safeParse(value);
  if (!parsed.success || parsed.data.id !== expectedId) throw new Error("Phản hồi nội dung không hợp lệ hoặc không khớp. Vui lòng tải lại.");
  return parsed.data;
}
