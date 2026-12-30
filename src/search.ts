import { basename } from "node:path";
import { imageFormat } from "./image-format.ts";
import type { CollectionItem } from "./library.ts";

export type ImageTypeFilter = "All" | "GIF" | "Static";

export function imageType(item: CollectionItem): "GIF" | "Static" {
  return imageFormat(item.files[0]) === "gif" ? "GIF" : "Static";
}

export function displayTitle(item: CollectionItem): string {
  return item.metadata?.title?.trim() || basename(item.files[0]);
}

function normalize(text: string): string {
  return text.normalize("NFC").toLowerCase();
}

/** 輸入已按內容合併。關鍵字可分別命中同一筆收藏的不同欄位，副本不另列結果。 */
export function searchGIFs(
  items: readonly CollectionItem[],
  query: string,
  favoritesOnly: boolean,
  typeFilter: ImageTypeFilter = "All",
): CollectionItem[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);

  return items.filter((item) => {
    const { files, metadata } = item;
    if (favoritesOnly && !metadata?.favorite) return false;
    if (typeFilter !== "All" && imageType(item) !== typeFilter) return false;
    if (!terms.length) return true;

    const fields = [metadata?.title ?? "", ...(metadata?.tags ?? []), ...files.map((file) => basename(file))];
    const values = fields.map(normalize);
    return terms.every((term) => values.some((value) => value.includes(term)));
  });
}
