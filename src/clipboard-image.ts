import { randomUUID } from "node:crypto";
import { constants, createWriteStream } from "node:fs";
import { lstat, mkdtemp, open, rm, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { matchesImageFormat } from "./image-format.ts";
import { importImage } from "./import-gif.ts";

type ReadClipboard = () => Promise<{ file?: string; text?: string; html?: string }>;

/** 可直接顯示給使用者的輸入錯誤，不包含剪貼簿內容或來源路徑。 */
export class ClipboardImageError extends Error {}

async function clipboardFile(read: ReadClipboard) {
  const { file } = await read();
  if (!file) throw new ClipboardImageError("No Image Available on the Clipboard");
  const source = file.startsWith("file:") ? fileURLToPath(file) : file;
  if (!isAbsolute(source) || /^[/\\]{2}/.test(source) || !(await lstat(source)).isFile()) {
    throw new ClipboardImageError("Expected a Local Image on the Clipboard");
  }
  return open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
}

// Raycast 的暫存檔不一定有副檔名。只依目前的內容分類，不推測複製前是否為動圖。
async function staticExtension(input: FileHandle) {
  if (await matchesImageFormat(input, "gif")) throw new ClipboardImageError("GIFs Require File Import");
  if (await matchesImageFormat(input, "jpeg")) return "jpg";
  if (await matchesImageFormat(input, "webp")) return "webp";
  if (await matchesImageFormat(input, "png")) return "png";
  throw new ClipboardImageError("Expected a Static PNG, JPEG, or WebP");
}

async function snapshot(read: ReadClipboard, directory: string) {
  const input = await clipboardFile(read);
  try {
    const before = await input.stat({ bigint: true });
    if (!before.isFile()) throw new ClipboardImageError("Expected a Local Image on the Clipboard");
    const extension = await staticExtension(input);
    // 隱藏暫存副本，避免掃描收藏庫時誤收。匯入時會沿用檔名，加上隨機識別碼可避免逐一重讀同名收藏。
    const file = join(directory, `.Clipboard Image-${randomUUID().slice(-12)}.${extension}`);
    await pipeline(
      input.createReadStream({ start: 0, autoClose: false }),
      createWriteStream(file, { flags: "wx", mode: 0o600 }),
    );
    const after = await input.stat({ bigint: true });
    if (before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) {
      throw new ClipboardImageError("The Clipboard Image Changed. Copy It Again.");
    }
    return file;
  } finally {
    await input.close();
  }
}

/** 只讀一次當前項目。掃描收藏庫前先保留副本，避免切換剪貼簿後來源檔消失。 */
export async function importClipboardImage(folder: string, read: ReadClipboard, cacheDirectory?: string) {
  const directory = await mkdtemp(join(tmpdir(), "gifolio-clipboard-"));
  try {
    const file = await snapshot(read, directory).catch((error) => {
      if (error instanceof ClipboardImageError) throw error;
      throw new ClipboardImageError("Couldn't Read the Clipboard Image");
    });
    return await importImage(folder, file, cacheDirectory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
