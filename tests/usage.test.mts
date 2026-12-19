import test from "node:test";
import assert from "node:assert/strict";
import { visibleGIFs } from "../src/grid-scan.ts";
import type { CollectionItem } from "../src/library.ts";
import { orderByUsage, usageKey } from "../src/usage.ts";

function item(hash: string, createdAt: string): CollectionItem {
  return {
    hash,
    files: [`/Work/${hash}.gif`],
    metadata: { version: 1, createdAt, updatedAt: createdAt, favorite: false, tags: [] },
  };
}

test("E: browsing lists recently used GIFs first, then newest additions, without changing either input", () => {
  const recent = item("a", "2026-01-01T00:00:00Z");
  const previous = item("b", "2026-01-02T00:00:00Z");
  const older = item("c", "2026-01-05T00:00:00Z");
  const newer = item("d", "2026-01-06T00:00:00Z");
  const undated = { hash: "e", files: ["/Work/e.gif"] };
  const items = [undated, older, previous, newer, recent];
  const values = {
    [usageKey("/Work", previous.hash)]: Date.parse("2026-01-03T00:00:00Z"),
    [usageKey("/Work", recent.hash)]: Date.parse("2026-01-04T00:00:00Z"),
  };
  const before = structuredClone({ items, values });

  assert.deepEqual(orderByUsage(items, "/Work", values), [recent, previous, newer, older, undated]);
  assert.deepEqual({ items, values }, before);

  values[usageKey("/Work", previous.hash)] = Date.parse("2026-01-07T00:00:00Z");
  assert.deepEqual(orderByUsage(items, "/Work", values), [previous, recent, newer, older, undated]);
});

test("J: browsing avoids provisional rankings while typed searches can use the first batch", () => {
  const first = item("first", "2026-01-01T00:00:00Z");
  const newest = item("newest", "2026-01-03T00:00:00Z");
  const recent = item("recent", "2026-01-02T00:00:00Z");
  const view = { folder: "/Work", usage: { [usageKey("/Work", recent.hash)]: 1 }, query: "", favoritesOnly: false };
  const initial = { ...view, phase: "initial" as const };
  const partial = { ...view, phase: "partial" as const };

  assert.deepEqual(visibleGIFs([first], initial), []);
  assert.deepEqual(visibleGIFs([first], { ...initial, query: "first" }), [first]);
  assert.deepEqual(visibleGIFs([first, newest], partial), [first, newest]);
  const all = [first, newest, recent];
  assert.deepEqual(visibleGIFs(all, partial), all);
  assert.deepEqual(visibleGIFs(all, { ...view, phase: "complete" }), [recent, newest, first]);
});

test("E: using a GIF in another library does not move it ahead of newer additions here", () => {
  const older = item("a", "2026-01-01T00:00:00Z");
  const newer = item("b", "2026-01-02T00:00:00Z");
  const values = { [usageKey("/Personal", older.hash)]: Date.parse("2026-01-03T00:00:00Z") };

  assert.deepEqual(orderByUsage([older, newer], "/Work", values), [newer, older]);
});
