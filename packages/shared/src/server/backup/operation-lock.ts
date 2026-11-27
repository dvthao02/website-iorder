import { access, constants, mkdir, open } from "node:fs/promises";
import path from "node:path";

type OpenFile = (file: string, flags: string) => Promise<{ close(): Promise<void> }>;
type DirectoryWritable = (directory: string) => Promise<boolean>;

const directoryWritable: DirectoryWritable = (directory) => access(directory, constants.W_OK).then(() => true, () => false);

/**
 * Khóa tệp .lock trong thư mục sao lưu, cùng tệp mà scripts/backup.ps1 (lịch tự động 21:00, `pnpm backup:local`)
 * mở độc quyền: trên Windows hai bên không mở chung được, nên CMS không thể phục hồi/sao lưu giữa lúc script
 * đang dump. Trả về hàm nhả khóa, hoặc null nếu đang có lượt khác giữ.
 */
export async function acquireBackupFileLock(backupDir: string, openFile: OpenFile = open, canWriteDirectory: DirectoryWritable = directoryWritable): Promise<(() => Promise<void>) | null> {
  await mkdir(backupDir, { recursive: true });
  try {
    const handle = await openFile(path.join(backupDir, ".lock"), "a+");
    return async () => { await handle.close().catch(() => undefined); };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    // EBUSY = vi phạm chia sẻ tệp (script đang giữ). Lỗi khác (quyền, ổ đĩa) phải báo thật, không giả làm "đang bận".
    if (code === "EBUSY") return null;
    // Backend trong Docker thấy thư mục sao lưu qua bind mount từ Windows: khóa độc quyền của script trên máy hiện ra ở đó là EACCES (đã đo ở Docker Desktop).
    // Thư mục vẫn ghi được thì đó là khóa đang bị giữ, không phải thiếu quyền; thư mục không ghi được thì là lỗi quyền thật.
    if ((code === "EACCES" || code === "EPERM") && await canWriteDirectory(backupDir)) return null;
    throw error;
  }
}
