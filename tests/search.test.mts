import test from "node:test";
import assert from "node:assert/strict";
import type { CollectionItem } from "../src/library.ts";
import { displayTitle, searchGIFs } from "../src/search.ts";

function collection(): CollectionItem[] {
  const time = "2026-01-01T00:00:00Z";
  const metadata = { version: 1 as const, createdAt: time, updatedAt: time, favorite: true, tags: [] };
  return [
    {
      hash: "a",
      files: ["/Work/Cat-wave.gif", "/Archive/Cat-hello.gif"],
      metadata: { ...metadata, title: "Welcome", tags: ["問候", "Friendly"] },
    },
    { hash: "b", files: ["/Work/dog.gif"], metadata },
    { hash: "c", files: ["/Work/nap-cat.gif"], metadata: { ...metadata, title: "   ", favorite: false } },
    { hash: "d", files: ["/Work/bird.gif"] },
  ];
}

test("D: title, tags and either filename find the same GIF once, ignoring case", () => {
  const items = collection();
  const [greeting] = items;
  assert.equal(displayTitle(greeting), "Welcome");
  for (const query of ["WELCOME", "friendly", "WAVE", "hello", "cat-"]) {
    assert.deepEqual(searchGIFs(items, query, false), [greeting], query);
  }
  assert.deepEqual(searchGIFs(items, "Archive", false), []);
});

test("D: every word must match the same GIF, even across fields", () => {
  const items = collection();
  assert.deepEqual(searchGIFs(items, "  welcome  問候\thello  ", false), [items[0]]);
  assert.deepEqual(searchGIFs(items, "welcome dog", false), []);
});

test("D: Favorites narrows the current search without changing the collection", () => {
  const items = collection();
  const [greeting, dog, nap] = items;
  assert.deepEqual(new Set(searchGIFs(items, "", true)), new Set([greeting, dog]));
  assert.deepEqual(searchGIFs(items, "cat", true), [greeting]);
  assert.deepEqual(searchGIFs(items, "nap", true), []);
  assert.deepEqual(new Set(searchGIFs(items, "cat", false)), new Set([greeting, nap]));
  assert.deepEqual(items, collection());
});

test("D: a blank title or missing metadata leaves the filename visible and searchable", () => {
  const items = collection();
  const [, , nap, bird] = items;
  assert.equal(displayTitle(bird), "bird.gif");
  assert.equal(displayTitle(nap), "nap-cat.gif");
  assert.deepEqual(searchGIFs(items, "bird", false), [bird]);
  assert.deepEqual(searchGIFs(items, "nap", false), [nap]);
});
