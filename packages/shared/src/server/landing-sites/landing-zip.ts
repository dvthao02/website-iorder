// Mở gói .zip mã nguồn ngay trong trình duyệt của người vận hành rồi mới tải từng tệp lên: máy chủ không phải giải nén tệp lạ và không vướng trần 10 MB mỗi
// yêu cầu. Chỉ dùng API có ở cả trình duyệt lẫn Node (DecompressionStream). Mọi giá trị trong gói đều không tin cậy.

export class LandingZipError extends Error {
  constructor(message: string) { super(message); this.name = "LandingZipError"; }
}
export type LandingZipEntry = { name: string; size: number; read: () => Promise<Uint8Array<ArrayBuffer>> };

const damaged = () => new LandingZipError("Gói .zip bị hỏng hoặc bị cắt cụt. Hãy nén lại rồi thử lại.");

/** Bảng mã DOS (CP437) chỉ gặp ở gói cũ; tên không phải UTF-8 vẫn đọc được phần chữ không dấu. */
const readName = (bytes: Uint8Array) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("latin1").decode(bytes); } };

async function inflate(data: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array<ArrayBuffer>> {
  const output = new Uint8Array(size);
  let written = 0;
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      // Chặn zip bomb: giải nén ra nhiều hơn dung lượng đã khai thì dừng.
      if (written + value.length > size) { await reader.cancel(); throw damaged(); }
      output.set(value, written);
      written += value.length;
    }
  } catch (error) { throw error instanceof LandingZipError ? error : damaged(); }
  if (written !== size) throw damaged();
  return output;
}

/** Mục lục của gói (bỏ thư mục); nội dung từng tệp chỉ đọc khi gọi `read`. */
export function readLandingZip(buffer: ArrayBuffer, maxEntries = 5_000): LandingZipEntry[] {
  const view = new DataView(buffer);
  let end = -1;
  for (let index = buffer.byteLength - 22; index >= Math.max(0, buffer.byteLength - 22 - 0xffff); index -= 1) if (view.getUint32(index, true) === 0x06054b50) { end = index; break; }
  if (end < 0) throw new LandingZipError("Tệp không phải gói .zip hợp lệ.");
  const count = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  if (count === 0xffff || cursor === 0xffffffff) throw new LandingZipError("Gói .zip quá lớn (định dạng ZIP64).");
  if (count > maxEntries) throw new LandingZipError("Gói .zip có quá nhiều tệp. Hãy bỏ thư mục node_modules hoặc mã nguồn chưa build.");
  const entries: LandingZipEntry[] = [];
  try {
    for (let index = 0; index < count; index += 1) {
      if (view.getUint32(cursor, true) !== 0x02014b50) throw damaged();
      const flags = view.getUint16(cursor + 8, true), method = view.getUint16(cursor + 10, true);
      const compressed = view.getUint32(cursor + 20, true), size = view.getUint32(cursor + 24, true);
      const nameLength = view.getUint16(cursor + 28, true), skip = view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
      const offset = view.getUint32(cursor + 42, true);
      const name = readName(new Uint8Array(buffer, cursor + 46, nameLength));
      cursor += 46 + nameLength + skip;
      if (name.endsWith("/") || name.endsWith("\\")) continue;
      if (flags & 1) throw new LandingZipError("Gói .zip có mật khẩu, không đọc được.");
      if (method !== 0 && method !== 8) throw new LandingZipError(`Tệp ${name} trong gói dùng kiểu nén không hỗ trợ. Hãy nén lại bằng .zip thường.`);
      entries.push({
        name, size,
        read: async () => {
          try {
            if (view.getUint32(offset, true) !== 0x04034b50) throw damaged();
            const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
            const data = new Uint8Array(buffer, start, compressed);
            return method === 0 ? data : await inflate(data, size);
          } catch (error) { throw error instanceof LandingZipError ? error : damaged(); }
        },
      });
    }
  } catch (error) { throw error instanceof LandingZipError ? error : damaged(); }
  return entries;
}
