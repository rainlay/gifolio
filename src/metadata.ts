import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export type Metadata = {
  version: 1;
  title?: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export const metadataDirectory = join("Gifolio", "metadata");
export const legacyMetadataDirectory = join("Gifmo", "metadata");

type MetadataFolders = { current: string; legacy: string };

// 逐層檢查，避免沿著使用者已有的符號連結，在收藏庫外建立檔案。
export async function prepareMetadataDirectory(root: string): Promise<MetadataFolders> {
  const folder = join(root, metadataDirectory);
  for (const path of [dirname(folder), folder]) {
    try {
      await mkdir(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !(await lstat(path)).isDirectory()) throw error;
    }
  }
  return { current: folder, legacy: join(root, legacyMetadataDirectory) };
}

async function checkDirectory(folder: string) {
  for (const path of [dirname(folder), folder]) {
    if (!(await lstat(path)).isDirectory()) throw new Error("Expected a regular metadata directory");
  }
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
    throw new Error("Invalid or unsupported image metadata");
  }
  return data;
}

// 只有新舊兩處都沒有這筆收藏時，才能建立預設值。舊檔損毀或無法讀取時留待重試。
async function initialMetadata(legacy: string, hash: string) {
  try {
    await checkDirectory(legacy);
    const source = await readSource(join(legacy, hash + ".json"));
    return { metadata: parseMetadata(source), source };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const now = new Date().toISOString();
  const metadata: Metadata = { version: 1, tags: [], favorite: false, createdAt: now, updatedAt: now };
  return { metadata, source: JSON.stringify(metadata, null, 2) + "\n" };
}

/** 新檔優先。首次掃描或重新匯入時，原樣複製同一雜湊的舊版 JSON，保留舊檔。 */
export async function loadOrCreateMetadata(folders: MetadataFolders, hash: string): Promise<Metadata> {
  const path = join(folders.current, hash + ".json");
  try {
    return parseMetadata(await readSource(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const { metadata, source } = await initialMetadata(folders.legacy, hash);
  try {
    await writeFile(path, source, { flag: "wx" });
    return metadata;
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
    super("Image details changed or were removed. Reload before saving.");
  }
}

// 編輯只讀寫既有目錄，不能沿用掃描時會自動建立目錄的流程。
async function existingMetadataPath(root: string, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid image hash");
  const directory = join(root, metadataDirectory);
  await checkDirectory(directory);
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
