import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, lstat, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { imageFormat } from "./image-format.ts";

async function fingerprint(file: string): Promise<string> {
  const stat = await lstat(file, { bigint: true });
  if (!stat.isFile()) throw new Error("Expected a regular image file");
  // 複製或替換檔案可能保留大小與修改時間，另比對檔案身分和狀態變更時間。
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

async function readHashes(path: string): Promise<Record<string, unknown>> {
  try {
    const data = JSON.parse(await readFile(path, "utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {
    // 快取不存在或無法解析時，從圖片原檔重建。
  }
  return {};
}

/** 每次掃描各自建立快照，只收錄本次成功辨識的檔案。快取讀寫失敗不影響收藏。 */
export async function openHashCache(
  directory: string,
  root: string,
  hashFile: (file: string, signal?: AbortSignal) => Promise<string>,
) {
  const id = createHash("sha256").update(root).digest("hex");
  const path = join(directory, `${id}.json`);
  const previous = await readHashes(path);
  const current: Record<string, string> = {};
  let changed = false;

  async function identify(file: string, signal?: AbortSignal): Promise<string> {
    const before = await fingerprint(file);
    // 舊版的靜態圖快取可能包含結構損壞的圖片。只讓靜態圖重新驗證，沿用 GIF 的快取。
    const version = imageFormat(file) === "gif" ? "" : "static-v2:";
    const key = `${version}${before}:${relative(root, file)}`;
    const cached = previous[key];
    if (typeof cached === "string" && /^[a-f0-9]{64}$/.test(cached)) {
      await access(file, constants.R_OK);
      current[key] = cached;
      return cached;
    }

    const hash = await hashFile(file, signal);
    if (before !== (await fingerprint(file))) throw new Error("Image changed while scanning");
    current[key] = hash;
    changed = true;
    return hash;
  }

  async function save() {
    if (!changed && Object.keys(previous).length === Object.keys(current).length) return;
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await mkdir(directory, { recursive: true });
      await writeFile(temporary, JSON.stringify(current), { flag: "wx", mode: 0o600 });
      await rename(temporary, path);
    } catch {
      await unlink(temporary).catch(() => {});
    }
  }

  return { identify, save };
}
