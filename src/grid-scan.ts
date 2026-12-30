import { basename } from "node:path";
import { scanLibrary, type CollectionItem } from "./library.ts";
import { searchGIFs, type ImageTypeFilter } from "./search.ts";
import { orderByUsage } from "./usage.ts";

export type GridPhase = "initial" | "partial" | "complete";

type GridView = {
  phase: GridPhase;
  query: string;
  favoritesOnly: boolean;
  imageType?: ImageTypeFilter;
  folder: string;
  usage: Readonly<Record<string, unknown>>;
};

/** 新讀到的圖片可能排到最前面。瀏覽時只在掃描完成後排序，避免每一批都換掉整排縮圖。 */
export function visibleGIFs(items: readonly CollectionItem[], view: GridView) {
  const browsing = !view.query.trim();
  if (browsing && view.phase === "initial") return [];
  const matches = searchGIFs(items, view.query, view.favoritesOnly, view.imageType);
  if (!browsing || view.phase === "partial") return matches;
  return orderByUsage(matches, view.folder, view.usage);
}

type GridScanOptions = {
  cacheDirectory: string;
  signal: AbortSignal;
  onBatch: (items: CollectionItem[]) => void;
};

/** 每批送出目前可搜尋的完整清單。取消掃描後不再更新 Grid，也不補送最後一批。 */
export async function scanGrid(folder: string, { cacheDirectory, signal, onBatch }: GridScanOptions) {
  const items = new Map<string, CollectionItem>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstBatch = true;
  let firstSkipped = "";
  let skipped = 0;
  let missingDetails = 0;

  function publish() {
    clearTimeout(timer);
    timer = undefined;
    firstBatch = false;
    if (!signal.aborted) onBatch([...items.values()]);
  }

  try {
    await scanLibrary(folder, {
      cacheDirectory,
      signal,
      onItem(item) {
        items.set(item.hash, item);
        // 三欄 Grid 湊滿四列就先顯示；慢速資料夾和後續更新仍每 80 毫秒送一次。
        if (firstBatch && items.size === 12) publish();
        else timer ??= setTimeout(publish, 80);
      },
      onIssue(path, _error, kind) {
        if (kind === "metadata") {
          missingDetails++;
        } else {
          skipped++;
          firstSkipped ||= basename(path);
        }
      },
    });
    if (timer) publish();
    return { count: items.size, firstSkipped, skipped, missingDetails };
  } finally {
    clearTimeout(timer);
  }
}
