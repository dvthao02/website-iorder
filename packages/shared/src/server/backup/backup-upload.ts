import { randomBytes } from "node:crypto";
import { appendFile, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { backupUploadChunkBytes, backupUploadMaxBytes } from "./backup-upload-contract";

// Tải bản sao lưu lên theo từng mảnh: CMS gửi lần lượt các mảnh (PUT), Backend nối vào một tệp tạm trong
// <thư-mục-sao-lưu>/db/.upload-<mã>/ (tên bắt đầu bằng dấu chấm nên danh sách bản sao lưu, dọn bản cũ và hai script đều bỏ qua).
// Phiên chỉ nằm trong bộ nhớ của tiến trình Backend và gắn với tài khoản đã xác nhận mật khẩu lúc mở phiên; Backend khởi động lại
// thì phiên mất và CMS phải tải lại từ đầu. Bước kiểm tra và đưa vào danh sách nằm ở local-ops.ts (cần khóa và lệnh PostgreSQL).

export class BackupUploadError extends Error {
  constructor(message: string, readonly code: "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT" | "PAYLOAD_TOO_LARGE") {
    super(message);
    this.name = "BackupUploadError";
  }
}

export type UploadSession = {
  id: string;
  userId: string;
  /** Thư mục tạm của phiên, nằm trong <thư-mục-sao-lưu>/db. */
  dir: string;
  /** Tệp ghép từ các mảnh. */
  file: string;
  fileName: string;
  size: number;
  received: number;
  touchedAt: number;
  appending: boolean;
};

/** Phiên bị bỏ quên quá 30 phút thì hủy; thư mục `.upload-*` mồ côi trên đĩa (Backend khởi động lại giữa chừng) quá 1 giờ thì xóa. */
const sessionIdleMs = 30 * 60 * 1_000;
const orphanMs = 60 * 60 * 1_000;
const prefix = ".upload-";

// globalThis: `next dev` nạp lại module khi sửa mã, không nên làm mất các phiên đang tải.
const store = globalThis as typeof globalThis & { __iorderBackupUploads?: Map<string, UploadSession> };
const sessions = (store.__iorderBackupUploads ??= new Map<string, UploadSession>());

async function discard(session: UploadSession) {
  sessions.delete(session.id);
  await rm(session.dir, { recursive: true, force: true });
}

/** Hủy phiên quá hạn và xóa thư mục tạm mồ côi; lỗi dọn dẹp không được làm hỏng lần tải mới. */
async function sweep(dbDir: string, now: number) {
  for (const session of [...sessions.values()]) {
    if (now - session.touchedAt > sessionIdleMs) await discard(session).catch(() => undefined);
  }
  const names = await readdir(dbDir).catch(() => [] as string[]);
  for (const name of names) {
    if (!name.startsWith(prefix) || [...sessions.values()].some((session) => path.basename(session.dir) === name)) continue;
    const info = await stat(path.join(dbDir, name)).catch(() => null);
    if (info && now - info.mtimeMs > orphanMs) await rm(path.join(dbDir, name), { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function startBackupUpload(input: { dbDir: string; userId: string; fileName: string; size: number; now?: number }) {
  const now = input.now ?? Date.now();
  if (!Number.isInteger(input.size) || input.size <= 0) throw new BackupUploadError("Tệp rỗng.", "INVALID_INPUT");
  if (input.size > backupUploadMaxBytes) throw new BackupUploadError("Tệp lớn hơn 1 GB. Hãy chép trực tiếp thư mục sao lưu vào máy chủ.", "PAYLOAD_TOO_LARGE");
  await mkdir(input.dbDir, { recursive: true });
  await sweep(input.dbDir, now);
  // Mỗi tài khoản một phiên: mở phiên mới thì bỏ phiên dang dở.
  for (const session of [...sessions.values()]) if (session.userId === input.userId) await discard(session);

  const id = randomBytes(24).toString("hex");
  const dir = path.join(input.dbDir, `${prefix}${id}`);
  await mkdir(dir);
  const file = path.join(dir, "upload.bin");
  await writeFile(file, "");
  sessions.set(id, { id, userId: input.userId, dir, file, fileName: input.fileName, size: input.size, received: 0, touchedAt: now, appending: false });
  return { id, chunkBytes: backupUploadChunkBytes };
}

function find(id: string, userId: string) {
  const session = sessions.get(id);
  // Phiên của người khác trả lỗi giống phiên không có, không để lộ mã nào đang tồn tại.
  if (!session || session.userId !== userId) throw new BackupUploadError("Phiên tải lên không còn (đã hết hạn hoặc máy chủ vừa khởi động lại). Hãy tải lại từ đầu.", "NOT_FOUND");
  return session;
}

/** Nối một mảnh vào tệp tạm. Mảnh phải đúng thứ tự (offset = số byte đã nhận) và không làm tệp vượt kích thước đã khai. */
export async function appendBackupChunk(input: { id: string; userId: string; offset: number; data: Buffer; now?: number }) {
  const session = find(input.id, input.userId);
  if (input.data.length === 0) throw new BackupUploadError("Mảnh tải lên rỗng.", "INVALID_INPUT");
  if (input.data.length > backupUploadChunkBytes) throw new BackupUploadError("Mảnh tải lên quá lớn.", "PAYLOAD_TOO_LARGE");
  if (session.appending) throw new BackupUploadError("Đang ghi mảnh trước, hãy gửi lần lượt từng mảnh.", "CONFLICT");
  if (input.offset !== session.received) throw new BackupUploadError(`Mảnh gửi lệch vị trí (đã nhận ${session.received} byte). Hãy tải lại từ đầu.`, "CONFLICT");
  if (session.received + input.data.length > session.size) throw new BackupUploadError("Dữ liệu gửi lên nhiều hơn kích thước đã khai.", "INVALID_INPUT");
  session.appending = true;
  try {
    await appendFile(session.file, input.data);
    session.received += input.data.length;
    session.touchedAt = input.now ?? Date.now();
  } finally {
    session.appending = false;
  }
  return { received: session.received, size: session.size };
}

/** Lấy phiên ra để hoàn tất: từ lúc này phiên không còn nhận mảnh; người gọi xóa thư mục tạm bằng discardBackupUpload. */
export function takeBackupUpload(id: string, userId: string): UploadSession {
  const session = find(id, userId);
  if (session.appending) throw new BackupUploadError("Đang ghi mảnh cuối, thử lại sau giây lát.", "CONFLICT");
  if (session.received !== session.size) throw new BackupUploadError(`Tệp chưa tải đủ (${session.received}/${session.size} byte). Hãy tải lại từ đầu.`, "INVALID_INPUT");
  sessions.delete(id);
  return session;
}

export async function discardBackupUpload(session: Pick<UploadSession, "id" | "dir">) {
  sessions.delete(session.id);
  await rm(session.dir, { recursive: true, force: true });
}

/** Hủy phiên (nếu còn) và xóa dữ liệu tạm; không có phiên cũng không phải lỗi. */
export async function cancelBackupUpload(id: string, userId: string) {
  const session = sessions.get(id);
  if (session && session.userId === userId) await discard(session);
}
