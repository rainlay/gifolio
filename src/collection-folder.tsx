import { Action, ActionPanel, Grid, environment, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { join, resolve } from "node:path";

export const cacheDirectory = join(environment.supportPath, "hash-cache");

export function collectionFolder() {
  const { gifFolder } = getPreferenceValues<Preferences>();
  if (!gifFolder || resolve(gifFolder) === join(environment.assetsPath, "demo")) return undefined;
  return gifFolder;
}

export function FolderPrompt({
  title = "Choose Your Image Folder",
  description = "Set Image Folder in Extension Preferences. If it’s a synced folder, keep it available offline.",
  children,
}: {
  title?: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <Grid.EmptyView
      title={title}
      description={description}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          {children}
        </ActionPanel>
      }
    />
  );
}
