import {
  Action,
  ActionPanel,
  Clipboard,
  Grid,
  Icon,
  Keyboard,
  LocalStorage,
  showHUD,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { useEffect, useState } from "react";
import { cacheDirectory, collectionFolder, FolderPrompt } from "./collection-folder";
import { EditGIF } from "./edit-gif";
import { scanGrid, visibleGIFs, type GridPhase } from "./grid-scan";
import { findShareableFile, type CollectionItem } from "./library";
import { openMetadata, type Metadata } from "./metadata";
import { displayTitle } from "./search";
import { usageKey } from "./usage";

function itemAccessory(item: CollectionItem) {
  if (!item.metadata) return { icon: Icon.Warning, tooltip: "Metadata unavailable" };
  if (item.metadata.favorite) return { icon: Icon.StarFilled, tooltip: "Favorite" };
}

async function revealGIF(item: CollectionItem) {
  const file = await findShareableFile(item);
  if (!file) {
    await showToast(Toast.Style.Failure, "GIF Unavailable", "Reopen Search GIFs to refresh the folder.");
    return;
  }
  try {
    await showInFinder(file);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Show GIF in Finder" });
  }
}

function folderError(error: unknown) {
  switch ((error as NodeJS.ErrnoException)?.code) {
    case "ENOENT":
    case "ENOTDIR":
      return "GIF Folder was moved or removed. Restore it or choose another folder in Extension Preferences.";
    case "EPERM":
    case "EACCES":
      return "Allow Raycast to read your GIF Folder, then reopen Search GIFs.";
    default:
      return "Check that your GIF Folder is available offline and readable, then reopen Search GIFs.";
  }
}

function LibraryGrid({ folder }: { folder: string }) {
  const { push } = useNavigation();
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [edits, setEdits] = useState<Record<string, Metadata>>({});
  const [query, setQuery] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [usage, setUsage] = useState<LocalStorage.Values>({});
  const [phase, setPhase] = useState<GridPhase>("initial");
  const loading = phase !== "complete";
  const [error, setError] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // 短掃描直接顯示排好的結果。較慢時才逐批顯示，輸入關鍵字不必等這段時間。
    const previewTimer = setTimeout(() => setPhase("partial"), 400);

    async function load() {
      try {
        const values = await LocalStorage.allItems();
        if (!signal.aborted) setUsage(values);
      } catch (error) {
        if (!signal.aborted) void showFailureToast(error, { title: "Couldn't Load Recent GIFs" });
      }
      if (signal.aborted) return;

      try {
        const { count, skipped, firstSkipped, missingDetails } = await scanGrid(folder, {
          cacheDirectory,
          signal,
          onBatch: setItems,
        });
        if (signal.aborted) return;
        if (skipped && !count) {
          setError(`Couldn't read ${firstSkipped}. Check the file format, permissions, and offline availability.`);
        } else if (skipped || missingDetails) {
          const message = [
            skipped && `Skipped ${firstSkipped}${skipped > 1 ? ` and ${skipped - 1} more` : ""}.`,
            missingDetails && `Details unavailable for ${missingDetails}. Search by filename instead.`,
          ]
            .filter(Boolean)
            .join(" ");
          void showToast(Toast.Style.Failure, "Some GIFs or Details Couldn't Be Loaded", message);
        }
      } catch (error) {
        if (!signal.aborted) setError(folderError(error));
      } finally {
        clearTimeout(previewTimer);
        if (!signal.aborted) setPhase("complete");
      }
    }

    void load();
    return () => {
      clearTimeout(previewTimer);
      controller.abort();
    };
  }, [folder]);

  // 原生 Action 會在成功回呼前解析路徑，檔案失效時無法在回呼攔截錯誤。
  async function shareGIF(item: CollectionItem, action: "paste" | "copy") {
    const file = await findShareableFile(item);
    if (!file) {
      await showToast(Toast.Style.Failure, "GIF Unavailable", "Reopen Search GIFs to refresh the folder.");
      return;
    }

    try {
      if (action === "paste") await Clipboard.paste({ file });
      else await Clipboard.copy({ file });
    } catch {
      const title = action === "paste" ? "Couldn't Paste GIF" : "Couldn't Copy GIF";
      await showToast(Toast.Style.Failure, title, "Check that the file is available and try again.");
      return;
    }

    const lastUsedAt = Date.now();
    const key = usageKey(folder, item.hash);
    try {
      await LocalStorage.setItem(key, lastUsedAt);
      setUsage((previous) => ({ ...previous, [key]: lastUsedAt }));
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't Save GIF Usage" });
      return;
    }
    if (action === "copy") await showHUD("Copied GIF");
  }

  async function editGIF(item: CollectionItem) {
    try {
      const initial = await openMetadata(folder, item.hash);
      push(
        <EditGIF
          initial={initial}
          filename={basename(item.files[0])}
          onChange={(metadata) => setEdits((previous) => ({ ...previous, [item.hash]: metadata }))}
        />,
      );
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't Open GIF Details" });
    }
  }

  // 掃描可能在編輯後才找到其他副本。保留新路徑，但別用掃描時的舊資料蓋掉編輯結果。
  const current = items.map((item) => (edits[item.hash] ? { ...item, metadata: edits[item.hash] } : item));
  const visibleItems = visibleGIFs(current, { phase, query, favoritesOnly, folder, usage });

  return (
    <Grid
      searchBarPlaceholder="Search by name, tag, or filename"
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Filter GIFs"
          value={favoritesOnly ? "favorites" : "all"}
          onChange={(value) => setFavoritesOnly(value === "favorites")}
        >
          <Grid.Dropdown.Item title="All GIFs" value="all" icon={Icon.Image} />
          <Grid.Dropdown.Item title="Favorites" value="favorites" icon={Icon.StarFilled} />
        </Grid.Dropdown>
      }
      columns={3}
      aspectRatio="4/3"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Zero}
      isLoading={loading}
    >
      {phase === "partial" && !visibleItems.length && (
        <Grid.EmptyView title="Scanning GIF Folder…" description="You can search while GIFs load." />
      )}
      {!loading && !items.length && (
        <FolderPrompt
          title={error ? "Can't Read GIFs" : "No GIFs in This Folder"}
          description={error || "Use Save GIF or add GIF files in Finder, then reopen Search GIFs."}
        />
      )}
      {!loading &&
        items.length > 0 &&
        !visibleItems.length &&
        (favoritesOnly && !query.trim() ? (
          <Grid.EmptyView
            icon={Icon.Star}
            title="No Favorites Yet"
            description="Switch to All GIFs, open Edit GIF, and select Add to Favorites."
          />
        ) : (
          <Grid.EmptyView
            title={favoritesOnly ? "No Matching Favorites" : "No Matching GIFs"}
            description={
              favoritesOnly ? "Switch to All GIFs or try another search." : "Try another name, tag, or filename."
            }
            icon={Icon.MagnifyingGlass}
          />
        ))}
      {visibleItems.map((item) => {
        const file = item.files[0];
        return (
          <Grid.Item
            key={item.hash}
            id={item.hash}
            title={displayTitle(item)}
            content={{ source: pathToFileURL(file).href }}
            accessory={itemAccessory(item)}
            actions={
              <ActionPanel>
                <Action title="Paste GIF" icon={Icon.Clipboard} onAction={() => shareGIF(item, "paste")} />
                <Action title="Copy GIF" icon={Icon.CopyClipboard} onAction={() => shareGIF(item, "copy")} />
                <ActionPanel.Section>
                  <Action
                    title="Edit GIF"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={() => editGIF(item)}
                  />
                  <Action
                    title="Show in Finder"
                    icon={Icon.Finder}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "f" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                    }}
                    onAction={() => revealGIF(item)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </Grid>
  );
}

export default function Command() {
  const gifFolder = collectionFolder();
  if (!gifFolder) {
    return (
      <Grid>
        <FolderPrompt />
      </Grid>
    );
  }
  return <LibraryGrid key={gifFolder} folder={gifFolder} />;
}
