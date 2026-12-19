import { Action, ActionPanel, Form, Grid, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { basename } from "node:path";
import { useRef, useState } from "react";
import { cacheDirectory, collectionFolder, FolderPrompt } from "./collection-folder";
import { EditGIF } from "./edit-gif";
import { importGIF } from "./import-gif";

export default function Command() {
  const folder = collectionFolder();
  if (!folder) {
    return (
      <Grid>
        <FolderPrompt />
      </Grid>
    );
  }
  return <SaveGIF key={folder} folder={folder} />;
}

function SaveGIF({ folder }: { folder: string }) {
  const { push } = useNavigation();
  const importing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState<string>();

  async function submit({ files }: { files: string[] }) {
    if (importing.current) return;
    if (files.length !== 1) {
      setError("Choose one GIF file.");
      return;
    }
    importing.current = true;
    setBusy(true);
    try {
      const { status, file, snapshot } = await importGIF(folder, files[0], cacheDirectory);
      if (!snapshot) {
        await showToast(
          Toast.Style.Failure,
          status === "saved" ? "GIF Saved Without Details" : "GIF Already Saved, Details Unavailable",
          "Check Gifolio/metadata and retry. Gifolio will reuse the existing GIF.",
        );
        return;
      }
      const filename = basename(file);
      setFiles([]);
      push(<EditGIF initial={snapshot} filename={filename} />);
      await showToast(Toast.Style.Success, status === "duplicate" ? "GIF Already Saved" : "GIF Saved", filename);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't Save GIF" });
    } finally {
      importing.current = false;
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save GIF" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="GIF File"
        allowMultipleSelection={false}
        value={files}
        error={error}
        onChange={(selection) => {
          setFiles(selection);
          setError(undefined);
        }}
      />
      <Form.Description title="Save to" text={folder} />
      <Form.Description text="Save a copy, then edit its name, tags, and favorite status. If this GIF is already saved, only its details will open." />
    </Form>
  );
}
