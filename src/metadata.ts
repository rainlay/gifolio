import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Metadata = {
  version: 1;
  title?: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export const metadataDirectory = join("Gifmo", "metadata");

// 逐層檢查，避免沿著使用者已有的符號連結，在收藏庫外建立檔案。
export async function prepareMetadataDirectory(root: string) {
  const folder = join(root, metadataDirectory);
  for (const path of [join(root, "Gifmo"), folder]) {
    try {
      await mkdir(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !(await lstat(path)).isDirectory()) throw error;
    }
  }
  return folder;
}

async function readSource(path: string) {
  if (!(await lstat(path)).isFile()) throw new Error("Expected a regular metadata file");
  return readFile(path);
}

function parseMetadata(source: Buffer): Metadata {
  const data = JSON.parse(source.toString("utf8"));
  if (
    data?.version !== 1 ||
    (data.title !== undefined && typeof data.title !== "string") ||
    !Array.isArray(data.tags) ||
    !data.tags.every((tag: unknown) => typeof tag === "string") ||
    typeof data.favorite !== "boolean" ||
    typeof data.createdAt !== "string" ||
    !Number.isFinite(Date.parse(data.createdAt)) ||
    typeof data.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(data.updatedAt))
  ) {
    throw new Error("Invalid or unsupported GIF metadata");
  }
  return data;
}

/** 只初始化缺少的收藏資訊。讀取失敗時保留原檔，交由呼叫端提示使用者。 */
export async function loadOrCreateMetadata(folder: string, hash: string): Promise<Metadata> {
  const path = join(folder, hash + ".json");
  try {
    return parseMetadata(await readSource(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const now = new Date().toISOString();
  const initial: Metadata = { version: 1, tags: [], favorite: false, createdAt: now, updatedAt: now };
  try {
    await writeFile(path, JSON.stringify(initial, null, 2) + "\n", { flag: "wx" });
    return initial;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return parseMetadata(await readSource(path));
  }
}

export type MetadataSnapshot = {
  root: string;
  hash: string;
  metadata: Metadata;
  source: Buffer;
};

export class MetadataConflictError extends Error {
  constructor() {
    super("GIF details changed or were removed. Reload before saving.");
  }
}

// 編輯只讀寫既有目錄，不能沿用掃描時會自動建立目錄的流程。
async function existingMetadataPath(root: string, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid GIF hash");
  const directory = join(root, metadataDirectory);
  for (const path of [join(root, "Gifmo"), directory]) {
    if (!(await lstat(path)).isDirectory()) throw new Error("Expected a regular metadata directory");
  }
  return join(directory, `${hash}.json`);
}

/** 在開啟或重新載入表單時取得比對基準，不使用掃描時的舊資料。 */
export async function openMetadata(root: string, hash: string): Promise<MetadataSnapshot> {
  const source = await readSource(await existingMetadataPath(root, hash));
  return { root, hash, source, metadata: parseMetadata(source) };
}

/** 只替換內容仍與快照相同的 JSON。這不是跨程序鎖，最後比對到重新命名之間仍可能有其他寫入。 */
export async function saveMetadata(
  snapshot: MetadataSnapshot,
  changes: Pick<Metadata, "title" | "tags" | "favorite">,
): Promise<Metadata> {
  const updated: Metadata = {
    ...snapshot.metadata,
    tags: changes.tags,
    favorite: changes.favorite,
    updatedAt: new Date().toISOString(),
  };
  const title = changes.title?.trim();
  if (title) updated.title = title;
  else delete updated.title;

  let temporary: string | undefined;
  try {
    const path = await existingMetadataPath(snapshot.root, snapshot.hash);
    const original = await lstat(path);
    if (!original.isFile()) throw new MetadataConflictError();

    temporary = `${path}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(updated, null, 2) + "\n", { flag: "wx", mode: original.mode & 0o777 });
    if (!(await readSource(path)).equals(snapshot.source)) throw new MetadataConflictError();
    await rename(temporary, path);
    return updated;
  } catch (error) {
    if (temporary && (error as NodeJS.ErrnoException).code !== "EEXIST") await unlink(temporary).catch(() => {});
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new MetadataConflictError();
    throw error;
  }
}
