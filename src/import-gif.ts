import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, lstat, unlink } from "node:fs/promises";
import { basename, join, parse, resolve } from "node:path";
import { findShareableFile, hashFile, scanLibrary, type CollectionItem } from "./library.ts";
import { loadOrCreateMetadata, openMetadata, prepareMetadataDirectory, type MetadataSnapshot } from "./metadata.ts";

type ImportResult = {
  status: "saved" | "duplicate";
  file: string;
  hash: string;
  /** GIF 已在收藏庫內，但沒有可供編輯的 JSON 時，保留副本，讓使用者重試。 */
  snapshot?: MetadataSnapshot;
};

/** 依現存的 GIF 判斷是否已收藏。只剩 JSON 時仍要複製檔案，並沿用原本的收藏資訊。 */
export async function importGIF(folder: string, source: string, cacheDirectory?: string): Promise<ImportResult> {
  const root = resolve(folder);
  if (!(await lstat(source)).isFile()) throw new Error("Choose a local GIF file.");
  const hash = await hashFile(source);
  let match: CollectionItem | undefined;
  await scanLibrary(root, {
    cacheDirectory,
    onItem(item) {
      if (item.hash === hash) match = item;
    },
    onIssue() {
      // 單檔讀取失敗不阻擋其他收藏。目標 JSON 是否可用，以開啟編輯器時的讀取結果為準。
    },
  });

  const existing = match && (await findShareableFile(match));
  const result = existing ? { status: "duplicate" as const, file: existing } : await copyNewGIF(root, source, hash);
  try {
    if (!match) await loadOrCreateMetadata(await prepareMetadataDirectory(root), hash);
    const snapshot = await openMetadata(root, hash);
    return { ...result, hash, snapshot };
  } catch {
    return { ...result, hash };
  }
}

async function copyNewGIF(root: string, source: string, hash: string): Promise<Pick<ImportResult, "status" | "file">> {
  // 掃描可能耗時。先核對暫存副本，避免把已被替換的來源檔配到舊雜湊的 JSON。
  const temporary = join(root, `.gifolio-${randomUUID()}.tmp`);
  await copyFile(source, temporary, constants.COPYFILE_EXCL);
  try {
    if ((await hashFile(temporary)) !== hash) throw new Error("The source GIF changed. Choose it again.");
    const visible = basename(source).replace(/^\.+/, "") || "GIF";
    const { name, ext } = parse(/\.gif$/i.test(visible) ? visible : `${visible}.gif`);
    for (let number = 1; ; number++) {
      const file = join(root, number === 1 ? `${name}${ext}` : `${name} (${number})${ext}`);
      try {
        await copyFile(temporary, file, constants.COPYFILE_EXCL);
        return { status: "saved", file };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        // 另一個匯入動作可能在掃描後先寫入同一份內容。
        if (await findShareableFile({ hash, files: [file] })) return { status: "duplicate", file };
      }
    }
  } finally {
    await unlink(temporary);
  }
}
