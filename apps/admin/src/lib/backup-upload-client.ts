import { backupUploadChunkBytes, backupUploadFileProblem } from "@iorder/shared/server/backup/backup-upload-contract";
import { requestAdmin, requestAdminJson } from "./admin-api";

// Tải bản sao lưu lên theo từng mảnh (xem backup-upload.ts ở Backend): xác nhận mật khẩu và mở phiên → gửi lần lượt từng mảnh 4 MB →
// hoàn tất (Backend giải nén, kiểm checksum, đưa vào danh sách). Gửi từng mảnh nhỏ để đi qua proxy mà không bị cắt và có thanh tiến trình.

export type BackupUploadStep = "starting" | "sending" | "checking";

export type BackupUploadDeps = {
  post: (body: unknown) => Promise<unknown>;
  put: (uploadId: string, offset: number, chunk: Blob) => Promise<unknown>;
};

export const browserBackupUploadDeps: BackupUploadDeps = {
  post: (body) => requestAdminJson("/api/v1/admin/backup", "POST", body, "Không tải bản sao lưu lên được."),
  put: (uploadId, offset, chunk) => requestAdmin(
    `/api/v1/admin/backup/upload?id=${encodeURIComponent(uploadId)}&offset=${offset}`,
    { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: chunk },
    "Không gửi được dữ liệu lên máy chủ.",
  ),
};

function field<T>(payload: unknown, key: string, kind: "string" | "number"): T {
  const value = payload && typeof payload === "object" ? (payload as Record<string, unknown>)[key] : undefined;
  if (typeof value !== kind) throw new Error("Máy chủ trả lời không đúng định dạng. Hãy tải lại trang rồi thử lại.");
  return value as T;
}

/**
 * Tải một tệp (.zip hoặc .dump) lên. Lỗi ở bất kỳ bước nào làm hủy phiên ở Backend (không để lại dữ liệu tạm) rồi ném lại lỗi cho màn hình hiện toast.
 * Sai mật khẩu bị từ chối ngay ở bước mở phiên, trước khi gửi byte nào.
 */
export async function uploadBackupFile(
  file: File,
  password: string,
  deps: BackupUploadDeps = browserBackupUploadDeps,
  onProgress: (step: BackupUploadStep, sent: number, total: number) => void = () => undefined,
): Promise<{ stamp: string; kind: string }> {
  const problem = backupUploadFileProblem(file);
  if (problem) throw new Error(problem);
  onProgress("starting", 0, file.size);
  const started = await deps.post({ action: "upload-start", password, fileName: file.name, size: file.size });
  const uploadId = field<string>(started, "uploadId", "string");
  const chunkBytes = Math.min(field<number>(started, "chunkBytes", "number"), backupUploadChunkBytes);
  try {
    for (let offset = 0; offset < file.size; offset += chunkBytes) {
      await deps.put(uploadId, offset, file.slice(offset, Math.min(offset + chunkBytes, file.size)));
      onProgress("sending", Math.min(offset + chunkBytes, file.size), file.size);
    }
    onProgress("checking", file.size, file.size);
    const finished = await deps.post({ action: "upload-finish", uploadId });
    return { stamp: field<string>(finished, "stamp", "string"), kind: field<string>(finished, "kind", "string") };
  } catch (error) {
    await deps.post({ action: "upload-cancel", uploadId }).catch(() => undefined);
    throw error;
  }
}
