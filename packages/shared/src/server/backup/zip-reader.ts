import { createReadStream, createWriteStream } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createInflateRaw } from "node:zlib";

// Đọc gói .zip người vận hành tải lên (gói do CMS tạo ở stored-zip.ts, hoặc gói do Windows/7-Zip nén lại). Tệp lạ nên mọi giá
// trị trong gói đều bị coi là không tin cậy: chỉ giải nén đúng những tên được nhận, tên bị rút về tên tệp (không có đường dẫn),
// dung lượng thật khi giải nén bị chặn trần (chống zip bomb) và phải khớp CRC-32 đã khai.

export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipFormatError";
  }
}

export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; crc: number; offset: number };

const endSignature = 0x06054b50;
const centralSignature = 0x02014b50;
const localSignature = 0x04034b50;
const endRecordBytes = 22;
const maxCommentBytes = 0xffff;
const maxEntries = 1_000;

function problem(message: string): never {
  throw new ZipFormatError(message);
}

/** Mục lục (central directory) của gói; không đọc nội dung từng tệp. Không hỗ trợ ZIP64, mã hóa hay kiểu nén khác store/deflate. */
export async function readZipDirectory(file: string): Promise<ZipEntry[]> {
  const handle = await open(file, "r");
  try {
    const { size: fileSize } = await handle.stat();
    if (fileSize < endRecordBytes) problem("Tệp không phải gói .zip hợp lệ.");
    const tailLength = Math.min(fileSize, endRecordBytes + maxCommentBytes);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, fileSize - tailLength);
    let end = -1;
    for (let index = tailLength - endRecordBytes; index >= 0; index--) {
      if (tail.readUInt32LE(index) === endSignature) { end = index; break; }
    }
    if (end < 0) problem("Tệp không phải gói .zip hợp lệ (thiếu mục lục cuối).");
    const count = tail.readUInt16LE(end + 10);
    const directorySize = tail.readUInt32LE(end + 12);
    const directoryOffset = tail.readUInt32LE(end + 16);
    if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) problem("Gói .zip dùng định dạng ZIP64 (quá lớn). Hãy tải gói từ CMS hoặc chép thư mục sao lưu vào máy chủ.");
    if (count > maxEntries) problem("Gói .zip có quá nhiều tệp.");
    if (directoryOffset + directorySize > fileSize) problem("Gói .zip bị cắt cụt hoặc hỏng.");

    const directory = Buffer.alloc(directorySize);
    await handle.read(directory, 0, directorySize, directoryOffset);
    const entries: ZipEntry[] = [];
    let cursor = 0;
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > directory.length || directory.readUInt32LE(cursor) !== centralSignature) problem("Mục lục của gói .zip bị hỏng.");
      const flags = directory.readUInt16LE(cursor + 8);
      const method = directory.readUInt16LE(cursor + 10);
      const crc = directory.readUInt32LE(cursor + 16);
      const compressedSize = directory.readUInt32LE(cursor + 20);
      const entrySize = directory.readUInt32LE(cursor + 24);
      const nameLength = directory.readUInt16LE(cursor + 28);
      const extraLength = directory.readUInt16LE(cursor + 30);
      const commentLength = directory.readUInt16LE(cursor + 32);
      const offset = directory.readUInt32LE(cursor + 42);
      const nameEnd = cursor + 46 + nameLength;
      if (nameEnd > directory.length) problem("Mục lục của gói .zip bị hỏng.");
      const name = directory.subarray(cursor + 46, nameEnd).toString("utf8");
      cursor = nameEnd + extraLength + commentLength;
      if (flags & 0x1) problem("Gói .zip có mã hóa bằng mật khẩu, không đọc được.");
      if (compressedSize === 0xffffffff || entrySize === 0xffffffff || offset === 0xffffffff) problem("Gói .zip dùng định dạng ZIP64 (quá lớn).");
      entries.push({ name, method, compressedSize, size: entrySize, crc, offset });
    }
    return entries;
  } finally {
    await handle.close();
  }
}

/** Tên tệp gốc của một mục (bỏ thư mục bao ngoài như "iorder-sao-luu/"); null nếu tên có thể thoát khỏi thư mục đích. */
export function safeEntryName(rawName: string): string | null {
  if (!rawName || rawName.includes("\0")) return null;
  const parts = rawName.replace(/\\/g, "/").split("/");
  if (parts.some((part) => part === "..")) return null;
  const base = parts.at(-1) ?? "";
  if (!base || base === "." || /^[a-zA-Z]:/.test(base)) return null;
  return base;
}

/** Cắt luồng giải nén khi vượt số byte cho phép và tính CRC-32 của đúng phần đã ghi. */
function guard(limit: number) {
  let written = 0;
  let crc = 0;
  const transform = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      written += chunk.length;
      if (written > limit) return callback(new ZipFormatError("Tệp trong gói .zip giải nén ra lớn hơn khai báo hoặc vượt giới hạn dung lượng."));
      crc = crc32(chunk, crc);
      callback(null, chunk);
    },
  });
  return { transform, result: () => ({ written, crc }) };
}

export type ExtractOptions = {
  /** Tên tệp (đã rút gọn) nào được giải nén; mục khác (thư mục, __MACOSX, ghi chú…) bị bỏ qua. */
  accept: (name: string) => boolean;
  /** Tổng số byte giải nén tối đa của mọi tệp được nhận. */
  maxTotalBytes: number;
};

/** Giải nén các mục được nhận vào thư mục `destination` (phải có sẵn), trả về tên các tệp đã ghi. */
export async function extractZipEntries(zipFile: string, destination: string, options: ExtractOptions): Promise<string[]> {
  const entries = await readZipDirectory(zipFile);
  const names = new Set<string>();
  let remaining = options.maxTotalBytes;
  const header = await open(zipFile, "r");
  try {
    for (const entry of entries) {
      if (entry.name.endsWith("/")) continue;
      const name = safeEntryName(entry.name);
      if (name === null) problem(`Gói .zip có tên tệp không an toàn: ${JSON.stringify(entry.name)}.`);
      if (!options.accept(name)) continue;
      if (names.has(name)) problem(`Gói .zip có hai tệp cùng tên ${name}.`);
      if (entry.method !== 0 && entry.method !== 8) problem(`Tệp ${name} trong gói .zip dùng kiểu nén không hỗ trợ.`);
      if (entry.size > remaining) problem("Gói .zip giải nén ra vượt giới hạn dung lượng.");

      const local = Buffer.alloc(30);
      const { bytesRead } = await header.read(local, 0, 30, entry.offset);
      if (bytesRead < 30 || local.readUInt32LE(0) !== localSignature) problem(`Gói .zip bị hỏng ở tệp ${name}.`);
      const start = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);

      const limited = guard(entry.size);
      const target = createWriteStream(path.join(destination, name), { flags: "wx" });
      try {
        if (entry.compressedSize === 0) {
          await pipeline(Readable.from([]), limited.transform, target);
        } else {
          // end < start (tệp rỗng) làm createReadStream ném lỗi nên nhánh rỗng ở trên không tạo luồng đọc.
          const source = createReadStream(zipFile, { start, end: start + entry.compressedSize - 1 });
          await (entry.method === 8 ? pipeline(source, createInflateRaw(), limited.transform, target) : pipeline(source, limited.transform, target));
        }
      } catch (error) {
        // Lỗi giải nén của zlib (dữ liệu hỏng, cụt) là lỗi của gói chứ không phải của hệ thống.
        if (error instanceof ZipFormatError || !String((error as NodeJS.ErrnoException).code ?? "").startsWith("Z_")) throw error;
        problem(`Tệp ${name} trong gói .zip bị hỏng hoặc cắt cụt.`);
      }
      const { written, crc } = limited.result();
      if (written !== entry.size) problem(`Tệp ${name} trong gói .zip bị cắt cụt.`);
      if (crc !== entry.crc) problem(`Tệp ${name} trong gói .zip hỏng (CRC-32 không khớp).`);
      remaining -= written;
      names.add(name);
    }
  } finally {
    await header.close();
  }
  return [...names];
}
