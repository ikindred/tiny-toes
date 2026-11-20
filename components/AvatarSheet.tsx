"use client";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Icon } from "./icons";
import { btnCls, ghostBtn } from "./ui";
import Spinner from "./Spinner";
import { useConfirm } from "./ConfirmDialog";
import { newAvatarPath, prepareAvatar } from "@/lib/avatar-image";
import { removeBabyAvatar, setBabyAvatar } from "@/app/(app)/actions";
import { busyMessage } from "@/lib/busy-messages";

const BUCKET = "baby-media";
const SAVE_FAILURE = "Couldn't save the photo. Check your connection and try again.";

type Busy = "uploading" | "saving" | null;
interface PendingPhoto { path: string; previewUrl: string }

const photoBtn = `${btnCls} inline-flex items-center justify-center gap-2`;
const ghost = `${ghostBtn} justify-center gap-2 disabled:opacity-50`;

/** Best effort: an uploaded-but-unsaved avatar must not linger in Storage, but a failure here never blocks the UI. */
async function discardUpload(path: string): Promise<void> {
  try {
    const { error } = await createClient().storage.from(BUCKET).remove([path]);
    if (error) console.error("AvatarSheet: couldn't delete unsaved upload", path, error.message);
  } catch (err) {
    console.error("AvatarSheet: couldn't delete unsaved upload", path, err);
  }
}

export default function AvatarSheet({ babyId, babyName, currentUrl, hasPhoto, onClose }: {
  babyId: string; babyName: string; currentUrl: string | null; hasPhoto: boolean; onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const ask = useConfirm();
  const [pending, setPending] = useState<PendingPhoto | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [isCurrentBroken, setIsCurrentBroken] = useState(false);

  // Native modal <dialog>: focus trap, Esc, inert background, focus returns to the avatar button on close.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, []);

  const previewUrl = pending?.previewUrl ?? null;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function cancel() {
    if (busy) return;
    if (pending) void discardUpload(pending.path);
    onClose();
  }

  async function onFileChosen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be chosen again
    if (!file) return;
    setBusy("uploading");
    setError("");
    try {
      const prepared = await prepareAvatar(file);
      const path = newAvatarPath(babyId);
      const { error: uploadError } = await createClient().storage.from(BUCKET).upload(path, prepared, { contentType: prepared.type });
      if (uploadError) throw uploadError;
      if (pending) void discardUpload(pending.path); // replaced before saving
      setPending({ path, previewUrl: URL.createObjectURL(prepared) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    }
    setBusy(null);
  }

  async function save() {
    if (!pending) return;
    setBusy("saving");
    setError("");
    try {
      const result = await setBabyAvatar(pending.path);
      if ("error" in result) {
        setError(result.error);
        setBusy(null);
        return;
      }
      onClose(); // committed: the uploaded file is now the avatar, so it must not be discarded
    } catch {
      setError(SAVE_FAILURE);
      setBusy(null);
    }
  }

  async function remove() {
    const isRemoved = await ask({
      title: `Remove ${babyName}'s photo?`,
      message: "The photo will be deleted and the drawn avatar will show instead. This can't be undone.",
      confirmLabel: "Remove", tone: "danger",
      run: async () => {
        const result = await removeBabyAvatar();
        if ("error" in result) throw new Error(result.error);
      },
    });
    if (isRemoved) onClose();
  }

  const isBusy = busy !== null;
  return (
    <dialog ref={dialogRef} aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); cancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget) cancel(); }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none bg-transparent p-0 backdrop:bg-[rgb(59_47_58/0.45)] md:inset-0 md:m-auto md:h-fit md:max-w-sm">
      <div className="space-y-4 rounded-t-[26px] border-2 border-edge bg-white px-5 pb-6 pt-5 shadow-[0_4px_0_var(--color-lift)] motion-safe:transition motion-safe:duration-200 starting:translate-y-6 starting:opacity-0 md:rounded-[26px]">
        <h2 id={titleId} className="font-display text-xl font-semibold text-ink">{pending ? "New photo" : "Profile photo"}</h2>

        <div className="flex justify-center">
          {pending ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pending.previewUrl} alt={`Preview of ${babyName}'s new photo`}
              className="size-32 rounded-full border-4 border-white object-cover shadow-[0_3px_0_var(--color-lift)]" />
          ) : currentUrl && !isCurrentBroken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={currentUrl} alt={`Photo of ${babyName}`} onError={() => setIsCurrentBroken(true)}
              className="size-32 rounded-full border-4 border-white object-cover shadow-[0_3px_0_var(--color-lift)]" />
          ) : <Avatar size={128} />}
        </div>

        {error && <p role="alert" className="text-center text-sm font-bold text-alert">{error}</p>}

        <div className="flex flex-col gap-2">
          {pending ? (
            <>
              <button type="button" onClick={save} disabled={isBusy} className={photoBtn}>
                {busy === "saving" && <Spinner />}
                {busy === "saving" ? busyMessage("save") : "Save"}
              </button>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={isBusy} className={ghost}>
                {busy === "uploading" && <Spinner />}
                {busy === "uploading" ? busyMessage("upload") : "Choose a different photo"}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={isBusy} className={photoBtn}>
                {busy === "uploading" ? <Spinner /> : <Icon name="photo" size={20} />}
                {busy === "uploading" ? busyMessage("upload") : "Choose photo"}
              </button>
              {hasPhoto && (
                <button type="button" onClick={remove} disabled={isBusy} className={ghost}>
                  <Icon name="trash" size={18} />Remove photo
                </button>
              )}
            </>
          )}
          <button type="button" onClick={cancel} disabled={isBusy} className={ghost}>{pending ? "Cancel" : "Close"}</button>
        </div>
        {/* No `capture`: phones offer both the camera and the photo library. */}
        <input ref={fileRef} type="file" accept="image/*" tabIndex={-1} className="sr-only" onChange={onFileChosen} />
      </div>
    </dialog>
  );
}
