// Tạo ma trận mã QR (ISO/IEC 18004), chế độ byte, đủ 40 cỡ. Tự viết để không thêm thư viện; chạy được cả ở trình duyệt lẫn máy chủ, không phụ thuộc gì.
// Chỉ có hai mức sửa lỗi mà Smart QR dùng: M (15%) cho mã thường, H (30%) cho mã có logo che ở giữa.

export type QrErrorCorrection = "M" | "H";
/** `modules[y][x]`: true là ô tối. Không gồm khoảng trắng quanh mã. */
export type QrMatrix = { size: number; version: number; mask: number; modules: boolean[][] };

const levels = {
  M: {
    formatBits: 0,
    eccPerBlock: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  },
  H: {
    formatBits: 2,
    eccPerBlock: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    blocks: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  },
} as const;

const maxVersion = 40;

function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const positions = [6];
  for (let position = version * 4 + 10; positions.length < count; position -= step) positions.splice(1, 0, position);
  return positions;
}

/** Số ô còn lại cho dữ liệu và mã sửa lỗi sau khi trừ các hoa văn cố định, tính bằng bit. */
function rawDataModules(version: number) {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const count = Math.floor(version / 7) + 2;
    result -= (25 * count - 10) * count - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

function dataCodewords(version: number, level: QrErrorCorrection) {
  const { eccPerBlock, blocks } = levels[level];
  return Math.floor(rawDataModules(version) / 8) - eccPerBlock[version - 1] * blocks[version - 1];
}

// --- Trường GF(2^8) với đa thức 0x11D cho mã Reed–Solomon

function multiply(x: number, y: number) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((y >>> bit) & 1) * x;
  }
  return product;
}

function generatorPolynomial(degree: number) {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let round = 0; round < degree; round++) {
    for (let index = 0; index < degree; index++) {
      result[index] = multiply(result[index], root);
      if (index + 1 < degree) result[index] ^= result[index + 1];
    }
    root = multiply(root, 2);
  }
  return result;
}

function remainder(data: readonly number[], divisor: readonly number[]) {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    divisor.forEach((coefficient, index) => { result[index] ^= multiply(coefficient, factor); });
  }
  return result;
}

/** Bit dữ liệu: chế độ byte, độ dài, nội dung, kết thúc và phần đệm. */
function encodeData(bytes: Uint8Array, version: number, capacity: number) {
  const bits: number[] = [];
  const append = (value: number, length: number) => { for (let bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1); };
  append(0b0100, 4);
  append(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) append(byte, 8);
  append(0, Math.min(4, capacity * 8 - bits.length));
  append(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity * 8; pad ^= 0xec ^ 0x11) append(pad, 8);
  const codewords: number[] = [];
  for (let index = 0; index < bits.length; index += 8) codewords.push(bits.slice(index, index + 8).reduce((value, bit) => (value << 1) | bit, 0));
  return codewords;
}

/** Chia khối, thêm mã sửa lỗi rồi xen kẽ các khối theo chuẩn. */
function interleave(data: readonly number[], version: number, level: QrErrorCorrection) {
  const blockCount = levels[level].blocks[version - 1];
  const eccLength = levels[level].eccPerBlock[version - 1];
  const total = Math.floor(rawDataModules(version) / 8);
  const shortBlocks = blockCount - (total % blockCount);
  const shortLength = Math.floor(total / blockCount) - eccLength;
  const divisor = generatorPolynomial(eccLength);
  const blocks: Array<{ data: number[]; ecc: number[] }> = [];
  for (let index = 0, offset = 0; index < blockCount; index++) {
    const length = shortLength + (index < shortBlocks ? 0 : 1);
    const part = data.slice(offset, offset + length);
    offset += length;
    blocks.push({ data: part, ecc: remainder(part, divisor) });
  }
  const result: number[] = [];
  for (let index = 0; index <= shortLength; index++) for (const block of blocks) if (index < block.data.length) result.push(block.data[index]);
  for (let index = 0; index < eccLength; index++) for (const block of blocks) result.push(block.ecc[index]);
  return result;
}

const maskPatterns: ReadonlyArray<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

type Grid = { size: number; modules: boolean[][]; fixed: boolean[][] };

function setFixed(grid: Grid, x: number, y: number, dark: boolean) {
  grid.modules[y][x] = dark;
  grid.fixed[y][x] = true;
}

function drawFinder(grid: Grid, centerX: number, centerY: number) {
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = centerX + dx;
    const y = centerY + dy;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    if (x >= 0 && x < grid.size && y >= 0 && y < grid.size) setFixed(grid, x, y, distance !== 2 && distance !== 4);
  }
}

function drawFormat(grid: Grid, level: QrErrorCorrection, mask: number) {
  const data = (levels[level].formatBits << 3) | mask;
  let rest = data;
  for (let round = 0; round < 10; round++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  const bits = ((data << 10) | rest) ^ 0x5412;
  const bit = (index: number) => ((bits >>> index) & 1) === 1;
  const { size } = grid;
  for (let index = 0; index <= 5; index++) setFixed(grid, 8, index, bit(index));
  setFixed(grid, 8, 7, bit(6));
  setFixed(grid, 8, 8, bit(7));
  setFixed(grid, 7, 8, bit(8));
  for (let index = 9; index < 15; index++) setFixed(grid, 14 - index, 8, bit(index));
  for (let index = 0; index < 8; index++) setFixed(grid, size - 1 - index, 8, bit(index));
  for (let index = 8; index < 15; index++) setFixed(grid, 8, size - 15 + index, bit(index));
  setFixed(grid, 8, size - 8, true);
}

function drawVersion(grid: Grid, version: number) {
  if (version < 7) return;
  let rest = version;
  for (let round = 0; round < 12; round++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
  const bits = (version << 12) | rest;
  for (let index = 0; index < 18; index++) {
    const dark = ((bits >>> index) & 1) === 1;
    const far = grid.size - 11 + (index % 3);
    const near = Math.floor(index / 3);
    setFixed(grid, far, near, dark);
    setFixed(grid, near, far, dark);
  }
}

function drawFixedPatterns(grid: Grid, version: number, level: QrErrorCorrection) {
  const { size } = grid;
  for (let index = 0; index < size; index++) {
    setFixed(grid, 6, index, index % 2 === 0);
    setFixed(grid, index, 6, index % 2 === 0);
  }
  drawFinder(grid, 3, 3);
  drawFinder(grid, size - 4, 3);
  drawFinder(grid, 3, size - 4);
  const positions = alignmentPositions(version);
  const last = positions.length - 1;
  positions.forEach((x, column) => positions.forEach((y, row) => {
    // Ba góc đã có hoa văn định vị.
    if ((column === 0 && row === 0) || (column === 0 && row === last) || (column === last && row === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFixed(grid, x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  drawFormat(grid, level, 0);
  drawVersion(grid, version);
}

/** Đổ bit theo đường zigzag từ góc dưới bên phải, từng cặp cột, bỏ cột định thời. */
function drawCodewords(grid: Grid, codewords: readonly number[]) {
  const { size } = grid;
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (grid.fixed[y][x] || index >= codewords.length * 8) continue;
        grid.modules[y][x] = ((codewords[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
        index++;
      }
    }
  }
}

function applyMask(grid: Grid, mask: number) {
  const inverted = maskPatterns[mask];
  for (let y = 0; y < grid.size; y++) for (let x = 0; x < grid.size; x++) if (!grid.fixed[y][x] && inverted(x, y)) grid.modules[y][x] = !grid.modules[y][x];
}

const finderLike = [[true, false, true, true, true, false, true, false, false, false, false], [false, false, false, false, true, false, true, true, true, false, true]];

/** Điểm phạt của một hàng hoặc cột: dãy cùng màu dài từ 5 ô và đoạn trông giống hoa văn định vị. */
function linePenalty(line: readonly boolean[]) {
  let penalty = 0;
  let run = 1;
  for (let index = 1; index <= line.length; index++) {
    if (index < line.length && line[index] === line[index - 1]) { run++; continue; }
    if (run >= 5) penalty += run - 2;
    run = 1;
  }
  for (let start = 0; start + 11 <= line.length; start++) for (const pattern of finderLike) if (pattern.every((dark, offset) => line[start + offset] === dark)) penalty += 40;
  return penalty;
}

function penaltyScore({ modules, size }: Grid) {
  let penalty = 0;
  let dark = 0;
  for (let index = 0; index < size; index++) penalty += linePenalty(modules[index]) + linePenalty(modules.map((row) => row[index]));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (modules[y][x]) dark++;
    if (y + 1 < size && x + 1 < size && modules[y][x] === modules[y][x + 1] && modules[y][x] === modules[y + 1][x] && modules[y][x] === modules[y + 1][x + 1]) penalty += 3;
  }
  return penalty + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}

/** Mã hóa một chuỗi thành ma trận QR cỡ nhỏ nhất chứa vừa. Ném lỗi khi chuỗi quá dài. */
export function encodeQr(text: string, level: QrErrorCorrection): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= maxVersion && 4 + (version <= 9 ? 8 : 16) + bytes.length * 8 > dataCodewords(version, level) * 8) version++;
  if (version > maxVersion) throw new RangeError("Nội dung quá dài cho một mã QR.");
  const size = version * 4 + 17;
  const emptyRows = () => Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const grid: Grid = { size, modules: emptyRows(), fixed: emptyRows() };
  drawFixedPatterns(grid, version, level);
  drawCodewords(grid, interleave(encodeData(bytes, version, dataCodewords(version, level)), version, level));

  let best = { mask: 0, penalty: Infinity };
  for (let mask = 0; mask < maskPatterns.length; mask++) {
    applyMask(grid, mask);
    drawFormat(grid, level, mask);
    const penalty = penaltyScore(grid);
    if (penalty < best.penalty) best = { mask, penalty };
    applyMask(grid, mask);
  }
  applyMask(grid, best.mask);
  drawFormat(grid, level, best.mask);
  return { size, version, mask: best.mask, modules: grid.modules };
}
