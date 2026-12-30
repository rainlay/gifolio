import { Action, ActionPanel, Form, Icon, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { MetadataConflictError, openMetadata, saveMetadata, type Metadata, type MetadataSnapshot } from "./metadata";

type EditGIFProps = {
  initial: MetadataSnapshot;
  filename: string;
  onChange?: (metadata: Metadata) => void;
};

type Fields = { title: string; tags: string; favorite: boolean };

export function EditGIF({ initial, filename, onChange }: EditGIFProps) {
  const { pop } = useNavigation();
  const [snapshot, setSnapshot] = useState(initial);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const { metadata } = snapshot;

  async function offerReload() {
    const reload = await confirmAlert({
      title: "Image Details Changed or Were Removed",
      message: "Nothing was saved. Reloading replaces your unsaved edits with the latest details on disk.",
      primaryAction: { title: "Reload" },
      dismissAction: { title: "Keep Editing" },
    });
    if (!reload) return;

    try {
      const latest = await openMetadata(snapshot.root, snapshot.hash);
      setSnapshot(latest);
      // 表單的 defaultValue 只在掛載時套用。讀取失敗時保留原表單和草稿。
      setRevision((value) => value + 1);
      onChange?.(latest.metadata);
    } catch {
      await showToast(
        Toast.Style.Failure,
        "Couldn't Reload Image Details",
        "Check the metadata file. Your edits are still here.",
      );
    }
  }

  async function submit(fields: Fields) {
    if (saving) return;
    setSaving(true);
    const tags = fields.tags
      .split(/\r?\n/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    let updated: Metadata;
    try {
      updated = await saveMetadata(snapshot, {
        title: fields.title,
        tags: fields.tags === metadata.tags.join("\n") ? metadata.tags : [...new Set(tags)],
        favorite: fields.favorite,
      });
    } catch (error) {
      if (error instanceof MetadataConflictError) await offerReload();
      else await showFailureToast(error, { title: "Couldn't Save Image Details" });
      return;
    } finally {
      setSaving(false);
    }
    onChange?.(updated);
    pop();
    await showToast(Toast.Style.Success, "Image Details Saved");
  }

  return (
    <Form
      key={revision}
      navigationTitle={`Edit Image — ${filename}`}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Changes" icon={Icon.Checkmark} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Name" defaultValue={metadata.title ?? ""} placeholder={filename} autoFocus />
      <Form.TextArea
        id="tags"
        title="Tags"
        defaultValue={metadata.tags.join("\n")}
        placeholder="One tag per line"
        info="Enter one tag per line. Spaces and commas are part of the tag."
      />
      <Form.Checkbox id="favorite" label="Add to Favorites" defaultValue={metadata.favorite} />
    </Form>
  );
}
