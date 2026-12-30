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
import { useEffect, useRef, useState } from "react";
import { cacheDirectory, collectionFolder, FolderPrompt } from "./collection-folder";
import { EditGIF } from "./edit-gif";
import { scanGrid, visibleGIFs, type GridPhase } from "./grid-scan";
import { findShareableFile, type CollectionItem } from "./library";
import { openMetadata, type Metadata } from "./metadata";
import { displayTitle, imageType, type ImageTypeFilter } from "./search";
import { usageKey } from "./usage";

const imageTypes = [
  { type: "All", icon: Icon.AppWindowGrid2x2 },
  { type: "GIF", icon: Icon.FilmStrip },
  { type: "Static", icon: Icon.Image },
] as const;

function itemAccessory(item: CollectionItem) {
  if (!item.metadata) return { icon: Icon.Warning, tooltip: "Metadata unavailable" };
  if (item.metadata.favorite) return { icon: Icon.StarFilled, tooltip: "Favorite" };
}

async function revealImage(item: CollectionItem) {
  const file = await findShareableFile(item);
  if (!file) {
    await showToast(Toast.Style.Failure, "Image Unavailable", "Reopen Search Images to refresh the folder.");
    return;
  }
  try {
    await showInFinder(file);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Show Image in Finder" });
  }
}

function folderError(error: unknown) {
  switch ((error as NodeJS.ErrnoException)?.code) {
    case "ENOENT":
    case "ENOTDIR":
      return "Image Folder was moved or removed. Restore it or choose another folder in Extension Preferences.";
    case "EPERM":
    case "EACCES":
      return "Allow Raycast to read your Image Folder, then reopen Search Images.";
    default:
      return "Check that your Image Folder is available offline and readable, then reopen Search Images.";
  }
}

function LibraryGrid({ folder }: { folder: string }) {
  const { push } = useNavigation();
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [edits, setEdits] = useState<Record<string, Metadata>>({});
  const [query, setQuery] = useState("");
  const afterFilter = useRef(false);
  const [typeFilter, setTypeFilter] = useState<ImageTypeFilter>("All");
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
        if (!signal.aborted) void showFailureToast(error, { title: "Couldn't Load Recent Images" });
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
          void showToast(Toast.Style.Failure, "Some Images or Details Couldn't Be Loaded", message);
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
  async function shareImage(item: CollectionItem, action: "paste" | "copy") {
    const file = await findShareableFile(item);
    if (!file) {
      await showToast(Toast.Style.Failure, "Image Unavailable", "Reopen Search Images to refresh the folder.");
      return;
    }

    try {
      if (action === "paste") await Clipboard.paste({ file });
      else await Clipboard.copy({ file });
    } catch {
      const title = action === "paste" ? "Couldn't Paste Image" : "Couldn't Copy Image";
      await showToast(Toast.Style.Failure, title, "Check that the file is available and try again.");
      return;
    }

    const lastUsedAt = Date.now();
    const key = usageKey(folder, item.hash);
    try {
      await LocalStorage.setItem(key, lastUsedAt);
      setUsage((previous) => ({ ...previous, [key]: lastUsedAt }));
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't Save Image Usage" });
      return;
    }
    if (action === "copy") await showHUD("Copied Image");
  }

  async function editImage(item: CollectionItem) {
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
      await showFailureToast(error, { title: "Couldn't Open Image Details" });
    }
  }

  // 掃描可能在編輯後才找到其他副本。保留新路徑，但別用掃描時的舊資料蓋掉編輯結果。
  const current = items.map((item) => (edits[item.hash] ? { ...item, metadata: edits[item.hash] } : item));
  const visibleItems = visibleGIFs(current, { phase, query, imageType: typeFilter, favoritesOnly, folder, usage });

  function changeQuery(text: string) {
    // Raycast 在選單關閉後會全選搜尋文字。若以空白接續下一個詞，保留被取代的原查詢。
    const append = afterFilter.current && /^\s/.test(text) && !text.includes(query);
    afterFilter.current = false;
    setQuery(append ? query + text : text);
  }

  function selectFilter(value: string) {
    if (value === "toggle-favorites") {
      setFavoritesOnly((previous) => !previous);
    } else {
      const option = imageTypes.find(({ type }) => type === value);
      if (!option) return;
      setTypeFilter(option.type);
    }
    afterFilter.current = true;
  }

  const favoritesTitle = favoritesOnly ? "Turn Off Favorites Filter" : "Show Favorites Only";
  const favoritesIcon = favoritesOnly ? Icon.StarFilled : Icon.Star;
  const filterActions = (
    <ActionPanel.Section>
      {imageTypes.map(({ type, icon }) => (
        <Action
          key={type}
          title={type}
          icon={type === typeFilter ? Icon.Checkmark : icon}
          onAction={() => selectFilter(type)}
        />
      ))}
      <Action title={favoritesTitle} icon={favoritesIcon} onAction={() => selectFilter("toggle-favorites")} />
    </ActionPanel.Section>
  );
  const emptyActions = <ActionPanel>{filterActions}</ActionPanel>;

  return (
    <Grid
      searchBarPlaceholder="Search by name, tag, or filename"
      filtering={false}
      searchText={query}
      onSearchTextChange={changeQuery}
      searchBarAccessory={
        // 切換最愛只換標題。若選項值也改變，Raycast 會改選第一項。
        <Grid.Dropdown tooltip="Filter Images" value={typeFilter} onChange={selectFilter} storeValue={false}>
          <Grid.Dropdown.Section title="Image Type">
            {imageTypes.map(({ type, icon }) => (
              <Grid.Dropdown.Item
                key={type}
                title={favoritesOnly ? `${type} · Favorites` : type}
                value={type}
                icon={icon}
              />
            ))}
          </Grid.Dropdown.Section>
          <Grid.Dropdown.Section>
            <Grid.Dropdown.Item title={favoritesTitle} value="toggle-favorites" icon={favoritesIcon} />
          </Grid.Dropdown.Section>
        </Grid.Dropdown>
      }
      columns={3}
      aspectRatio="4/3"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Zero}
      isLoading={loading}
    >
      {phase === "partial" && !visibleItems.length && (
        <Grid.EmptyView
          title="Scanning Image Folder…"
          description="You can search while images load."
          actions={emptyActions}
        />
      )}
      {!loading && !items.length && (
        <FolderPrompt
          title={error ? "Can't Read Images" : "No Images in This Folder"}
          description={error || "Use Save Image or add images in Finder, then reopen Search Images."}
        >
          {filterActions}
        </FolderPrompt>
      )}
      {!loading &&
        items.length > 0 &&
        !visibleItems.length &&
        (favoritesOnly && typeFilter === "All" && !query.trim() ? (
          <Grid.EmptyView
            icon={Icon.Star}
            title="No Favorites Yet"
            description="Turn off the favorites filter, open Edit Image, and select Add to Favorites."
            actions={emptyActions}
          />
        ) : (
          <Grid.EmptyView
            title={favoritesOnly ? "No Matching Favorites" : "No Matching Images"}
            description="Change the filters or try another name, tag, or filename."
            icon={Icon.MagnifyingGlass}
            actions={emptyActions}
          />
        ))}
      {visibleItems.map((item) => {
        const file = item.files[0];
        return (
          <Grid.Item
            key={item.hash}
            id={item.hash}
            title={displayTitle(item)}
            subtitle={imageType(item)}
            content={{ source: pathToFileURL(file).href }}
            accessory={itemAccessory(item)}
            actions={
              <ActionPanel>
                <Action title="Paste Image" icon={Icon.Clipboard} onAction={() => shareImage(item, "paste")} />
                <Action title="Copy Image" icon={Icon.CopyClipboard} onAction={() => shareImage(item, "copy")} />
                {filterActions}
                <ActionPanel.Section>
                  <Action
                    title="Edit Image"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={() => editImage(item)}
                  />
                  <Action
                    title="Show in Finder"
                    icon={Icon.Finder}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "f" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                    }}
                    onAction={() => revealImage(item)}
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
