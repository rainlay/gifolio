import type { FileHandle } from "node:fs/promises";
import { extname } from "node:path";
import { crc32 } from "node:zlib";

export function imageFormat(filename: string) {
  switch (extname(filename).toLowerCase()) {
    case ".gif":
      return "gif";
    case ".png":
      return "png";
    case ".jpg":
    case ".jpeg":
      return "jpeg";
    case ".webp":
      return "webp";
  }
}

export type ImageFormat = NonNullable<ReturnType<typeof imageFormat>>;

async function readAt(file: FileHandle, offset: number, size: number) {
  const bytes = Buffer.alloc(size);
  const { bytesRead } = await file.read(bytes, 0, size, offset);
  if (bytesRead !== size) throw new Error("Incomplete image header");
  return bytes;
}

const blockSize = 64 * 1024;

// PNG 的色彩類型決定可用的位元深度；索引色還需要 PLTE 調色盤。
const pngDepths: Record<number, number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

// CRC 涵蓋區塊類型和內容。分段讀取，不依來源檔宣告的區塊長度配置整塊記憶體。
async function validPNGChunk(file: FileHandle, offset: number, length: number) {
  const end = offset + length;
  let checksum = 0;
  while (offset < end) {
    const block = await readAt(file, offset, Math.min(blockSize, end - offset));
    checksum = crc32(block, checksum);
    offset += block.length;
  }
  return checksum === (await readAt(file, end, 4)).readUInt32BE();
}

async function isStaticPNG(file: FileHandle, size: number) {
  if (size < 33) return false;
  const header = await readAt(file, 0, 33);
  if (header.toString("hex", 0, 8) !== "89504e470d0a1a0a") return false;
  if (header.readUInt32BE(8) !== 13 || header.toString("latin1", 12, 16) !== "IHDR") return false;
  if (header.readInt32BE(16) <= 0 || header.readInt32BE(20) <= 0) return false;
  const depth = header[24];
  const color = header[25];
  if (!pngDepths[color]?.includes(depth) || header[26] !== 0 || header[27] !== 0 || header[28] > 1) return false;
  if (crc32(header.subarray(12, 29)) !== header.readUInt32BE(29)) return false;

  let offset = 33;
  let hasPalette = false;
  let dataLength = 0;
  while (offset + 12 <= size) {
    const chunk = await readAt(file, offset, 8);
    const type = chunk.toString("latin1", 4, 8);
    const length = chunk.readUInt32BE(0);
    const next = offset + length + 12;
    if (next > size || type === "acTL" || type === "IHDR") return false;
    if (!(await validPNGChunk(file, offset + 4, length + 4))) return false;
    if (type === "PLTE") {
      if (!length || length % 3 || length > 768 || (color === 3 && length > 3 * 2 ** depth)) return false;
      hasPalette = true;
    }
    if (type === "IDAT") {
      if (color === 3 && !hasPalette) return false;
      dataLength += length;
    }
    if (type === "IEND") return length === 0 && next === size && dataLength > 0;
    offset = next;
  }
  return false;
}

async function isStaticWebP(file: FileHandle, size: number) {
  const header = await readAt(file, 0, 12);
  if (header.toString("latin1", 0, 4) !== "RIFF" || header.toString("latin1", 8) !== "WEBP") return false;
  const end = 8 + header.readUInt32LE(4);
  if (end > size) return false;

  // 擴充格式的 VP8X 可帶透明度或其他資料，不能只因出現 VP8X 就當作動畫。
  let offset = 12;
  while (offset + 8 < end) {
    const chunk = await readAt(file, offset, 9);
    const type = chunk.toString("latin1", 0, 4);
    const length = chunk.readUInt32LE(4);
    const dataOffset = offset + 8;
    offset = dataOffset + length + (length % 2);
    if (offset > end || type === "ANIM" || type === "ANMF") return false;
    if (type === "VP8X" && (length !== 10 || (chunk[8] & 0x02) !== 0)) return false;
    if (type === "VP8 ") {
      if (length <= 10) return false;
      const frame = await readAt(file, dataOffset, 10);
      if ((frame[0] & 1) !== 0 || frame.toString("hex", 3, 6) !== "9d012a") return false;
      // VP8 寬高的高兩位是縮放資訊，不能計入像素數。
      const width = frame.readUInt16LE(6) & 0x3fff;
      const height = frame.readUInt16LE(8) & 0x3fff;
      const partitionSize = frame.readUIntLE(0, 3) >>> 5;
      return width > 0 && height > 0 && partitionSize > 0 && 10 + partitionSize < length;
    }
    if (type === "VP8L") {
      if (length <= 5 || chunk[8] !== 0x2f) return false;
      const version = (await readAt(file, dataOffset + 4, 1))[0] >>> 5;
      return version === 0;
    }
  }
  return false;
}

// 掃描資料中的 FF 00 是跳脫值，RST0–RST7 也不結束掃描。保留最後一個位元組以辨識跨區塊的標記。
async function nextJPEGMarker(file: FileHandle, offset: number, size: number) {
  while (offset + 1 < size) {
    const block = await readAt(file, offset, Math.min(blockSize, size - offset));
    for (let i = block.indexOf(0xff); i >= 0 && i + 1 < block.length; i = block.indexOf(0xff, i + 1)) {
      const marker = block[i + 1];
      if (marker !== 0 && marker !== 0xff && (marker < 0xd0 || marker > 0xd7)) return offset + i;
    }
    offset += block.length - 1;
  }
  return -1;
}

// 依區段長度跳過 EXIF 內的縮圖。主圖的 EOI 後可有附加資料，雜湊及複製仍涵蓋完整原檔。
async function isJPEG(file: FileHandle, size: number) {
  if ((await readAt(file, 0, 2)).readUInt16BE() !== 0xffd8) return false;
  let offset = 2;
  let hasScan = false;
  const components = new Set<number>();
  while (offset + 2 <= size) {
    const segment = await readAt(file, offset, Math.min(4, size - offset));
    if (segment[0] !== 0xff) return false;
    const marker = segment[1];
    if (marker === 0xd9) return hasScan;
    if (marker === 0xff) {
      offset++;
      continue;
    }
    if (segment.length < 4) return false;
    const length = segment.readUInt16BE(2);
    if (length < 2 || offset + 2 + length > size) return false;
    const start = offset + 4;
    offset += 2 + length;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 11) return false;
      const frame = await readAt(file, start, length - 2);
      if (!frame.readUInt16BE(1) || !frame.readUInt16BE(3) || length !== 8 + 3 * frame[5]) return false;
      for (let i = 6; i < frame.length; i += 3) components.add(frame[i]);
      if (components.size !== frame[5]) return false;
    }
    if (marker === 0xda) {
      if (length < 8 || length > 14) return false;
      const scan = await readAt(file, start, length - 2);
      if (length !== 6 + 2 * scan[0]) return false;
      for (let i = 0; i < scan[0]; i++) {
        if (!components.has(scan[1 + 2 * i])) return false;
      }
      const next = await nextJPEGMarker(file, offset, size);
      if (next <= offset) return false;
      offset = next;
      hasScan = true;
    }
  }
  return false;
}

/** 檢查檔案結構與預期格式，排除非 GIF 動畫。實際像素由預覽端解碼。 */
export async function matchesImageFormat(file: FileHandle, format: ImageFormat) {
  if (format === "gif") {
    const version = (await readAt(file, 0, 6)).toString("latin1");
    return version === "GIF87a" || version === "GIF89a";
  }
  const { size } = await file.stat();
  if (format === "png") return isStaticPNG(file, size);
  if (format === "webp") return isStaticWebP(file, size);
  return isJPEG(file, size);
}
