import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { openHashCache } from "./hash-cache.ts";
import {
  legacyMetadataDirectory,
  loadOrCreateMetadata,
  metadataDirectory,
  prepareMetadataDirectory,
  type Metadata,
} from "./metadata.ts";

export type CollectionItem = {
  hash: string;
  files: string[];
  metadata?: Metadata;
};

type ScanOptions = {
  onItem: (item: CollectionItem) => void;
  onIssue: (path: string, error: unknown, kind: "folder" | "gif" | "metadata") => void;
  signal?: AbortSignal;
  /** 指定收藏庫以外的本機目錄；省略時每次都從原檔計算雜湊。 */
  cacheDirectory?: string;
  hashFile?: typeof hashFile;
};

export async function hashFile(file: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash("sha256");
  let header = "";
  for await (const chunk of createReadStream(file, { signal })) {
    if (header.length < 6) header += chunk.toString("latin1", 0, 6 - header.length);
    hash.update(chunk);
  }
  if (header !== "GIF87a" && header !== "GIF89a") throw new Error("Invalid GIF header");
  return hash.digest("hex");
}

/** 掃描後檔案可能被移走或替換。分享前重新核對原檔，不沿用掃描快取。 */
export async function findShareableFile(item: CollectionItem): Promise<string | undefined> {
  for (const file of item.files) {
    try {
      if ((await lstat(file)).isFile() && (await hashFile(file)) === item.hash) return file;
    } catch {
      // 這份已無法讀取，繼續找同一筆收藏的其他副本。
    }
  }
}

async function* gifPaths(root: string, { signal, onIssue }: ScanOptions): AsyncGenerator<string> {
  const reserved = [metadataDirectory, legacyMetadataDirectory].map((path) => join(root, path).toLowerCase());
  const pending = [root];
  while (pending.length && !signal?.aborted) {
    const folder = pending.pop()!;
    let entries;
    try {
      entries = await readdir(folder, { withFileTypes: true });
    } catch (error) {
      if (folder === root) throw error;
      onIssue(folder, error, "folder");
      continue;
    }
    for (const entry of entries) {
      if (signal?.aborted) return;
      const path = join(folder, entry.name);
      if (entry.isDirectory() && !reserved.includes(path.toLowerCase())) pending.push(path);
      if (entry.isFile() && !entry.name.startsWith(".") && /\.gif$/i.test(entry.name)) yield path;
    }
  }
}

/**
 * 每發現一份副本就送出該雜湊的最新快照。根目錄無法讀取時拒絕整次掃描；
 * 個別檔案失敗只通知 onIssue，收藏資訊讀不到時仍回傳可用的 GIF。
 */
export async function scanLibrary(folder: string, options: ScanOptions): Promise<void> {
  const root = resolve(folder);
  const { onItem, onIssue, signal, cacheDirectory, hashFile: computeHash = hashFile } = options;
  const cache = cacheDirectory ? await openHashCache(cacheDirectory, root, computeHash) : undefined;
  const identify = cache?.identify ?? computeHash;
  const paths = gifPaths(root, options);
  const items = new Map<string, Promise<CollectionItem>>();
  let directory: ReturnType<typeof prepareMetadataDirectory> | undefined;

  async function initialize(hash: string): Promise<CollectionItem> {
    try {
      directory ??= prepareMetadataDirectory(root);
      const metadata = await loadOrCreateMetadata(await directory, hash);
      return { hash, files: [], metadata };
    } catch (error) {
      onIssue(join(root, metadataDirectory, hash + ".json"), error, "metadata");
      return { hash, files: [] };
    }
  }

  async function worker() {
    while (!signal?.aborted) {
      const next = await paths.next();
      if (next.done || signal?.aborted) return;
      const file = next.value;
      let hash: string;
      try {
        hash = await identify(file, signal);
      } catch (error) {
        if (!signal?.aborted) onIssue(file, error, "gif");
        continue;
      }
      if (signal?.aborted) return;
      // 先共用初始化中的 Promise，避免同一批副本各自建立 JSON。
      const pending = items.get(hash) ?? initialize(hash);
      items.set(hash, pending);
      const item = await pending;
      if (signal?.aborted) return;
      item.files = [...item.files, file];
      onItem({ ...item });
    }
  }

  await Promise.all(Array.from({ length: 4 }, worker));
  if (!signal?.aborted) await cache?.save();
}
