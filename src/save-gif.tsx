import { Action, ActionPanel, Clipboard, Form, Grid, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { basename } from "node:path";
import { useRef, useState } from "react";
import { ClipboardImageError, importClipboardImage } from "./clipboard-image";
import { cacheDirectory, collectionFolder, FolderPrompt } from "./collection-folder";
import { EditGIF } from "./edit-gif";
import { importImage } from "./import-gif";

export default function Command() {
  const folder = collectionFolder();
  if (!folder) {
    return (
      <Grid>
        <FolderPrompt />
      </Grid>
    );
  }
  return <SaveImage key={folder} folder={folder} />;
}

type FileSelection = { files: string[] };

function SaveImage({ folder }: { folder: string }) {
  const { push } = useNavigation();
  const importing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState<string>();

  async function submit(input: FileSelection | "clipboard") {
    if (importing.current) return;
    if (input !== "clipboard" && input.files.length !== 1) {
      setError("Choose one local image file.");
      return;
    }
    importing.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const { status, file, snapshot } =
        input === "clipboard"
          ? await importClipboardImage(folder, () => Clipboard.read(), cacheDirectory)
          : await importImage(folder, input.files[0], cacheDirectory);
      if (!snapshot) {
        await showToast(
          Toast.Style.Failure,
          status === "saved" ? "Image Saved, Details Not Saved" : "Image Already Saved, Details Unavailable",
          "Check Gifolio/metadata and retry. Gifolio will reuse the existing file.",
        );
        return;
      }
      const filename = basename(file);
      setFiles([]);
      push(<EditGIF initial={snapshot} filename={filename} />);
      await showToast(Toast.Style.Success, status === "duplicate" ? "Image Already Saved" : "Image Saved", filename);
    } catch (error) {
      if (error instanceof ClipboardImageError) {
        await showToast(Toast.Style.Failure, error.message, "Choose a file and use Save Image instead.");
      } else if (input === "clipboard") {
        await showToast(Toast.Style.Failure, "Couldn't Save Clipboard Image", "Check Image Folder or choose a file.");
      } else {
        await showFailureToast(error, { title: "Couldn't Save Image" });
      }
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
          <Action.SubmitForm<FileSelection> title="Save Image" icon={Icon.Plus} onSubmit={submit} />
          <Action title="Save from Clipboard" icon={Icon.Clipboard} onAction={() => submit("clipboard")} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Image File"
        allowMultipleSelection={false}
        value={files}
        error={error}
        onChange={(selection) => {
          setFiles(selection);
          setError(undefined);
        }}
      />
      <Form.Description title="Save to" text={folder} />
      <Form.Description title="Formats" text="GIF, PNG, JPEG (.jpg/.jpeg), and static WebP" />
      <Form.Description
        title="Clipboard"
        text="For a static image, open Actions and choose Save from Clipboard. For GIFs, select a file above."
      />
      <Form.Description text="Save a copy, then edit its name, tags, and favorite status. If already saved, the image opens for editing without another copy." />
    </Form>
  );
}
