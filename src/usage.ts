import { resolve } from "node:path";
import type { CollectionItem } from "./library.ts";

/** 每筆收藏各存一個毫秒時間戳，避免寫入時覆蓋其他 GIF 的使用紀錄。 */
export function usageKey(folder: string, hash: string): string {
  return `lastUsedAt:${resolve(folder)}:${hash}`;
}

export function orderByUsage(
  items: readonly CollectionItem[],
  folder: string,
  values: Readonly<Record<string, unknown>>,
): CollectionItem[] {
  const ranked = items.map((item) => {
    const value = values[usageKey(folder, item.hash)];
    const lastUsedAt = typeof value === "number" && Number.isFinite(value) ? value : undefined;
    const createdAt = item.metadata ? Date.parse(item.metadata.createdAt) : -Infinity;
    return { item, lastUsedAt, createdAt };
  });

  ranked.sort((a, b) => {
    if (a.lastUsedAt !== b.lastUsedAt) {
      if (a.lastUsedAt === undefined) return 1;
      if (b.lastUsedAt === undefined) return -1;
      return b.lastUsedAt - a.lastUsedAt;
    }
    // 掃描完成順序不固定，時間相同時用雜湊維持每次開啟的相對順序。
    return b.createdAt - a.createdAt || a.item.hash.localeCompare(b.item.hash);
  });
  return ranked.map(({ item }) => item);
}
