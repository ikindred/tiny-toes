"use client";
import { useState, type FormEvent } from "react";
import LogSheet from "./LogSheet";
import { DeferredPhotos, DiaperChangedChip, NoteField, TimeField } from "./LogFields";
import ExistingPhotos, { type ExistingPhoto } from "./ExistingPhotos";
import FeedMilkPicker from "./FeedMilkPicker";
import MilkFields from "./MilkFields";
import MilkHelpSheet from "./MilkHelpSheet";
import ConfirmActionButton from "./ConfirmActionButton";
import { Icon, type IconName } from "./icons";
import { ghostBtn } from "./ui";
import { useGuardedAction } from "./pending";
import { clockLabel, type MilkLocation, type MilkType } from "@/lib/milk";
import { isDiaperTaggable } from "@/lib/diaper";
import {
  buildCreateFields, buildEditFields, buildSleepFields, createSubmitGuard, createUploadSession, editStateOf,
  type DialogKind, type EditKind, type LogFormState,
} from "@/lib/quick-log-form";
import { removePhotos, uploadPhoto } from "@/lib/upload-photo";
import { addMilkLog, deleteQuickLog, updateQuickLog } from "@/app/(app)/actions";
import { createFeed, createPee, createPoop } from "@/app/(app)/logActions";
import { startSleep, wakeUp } from "@/app/(app)/sleepActions";
import type { ActionResult } from "@/lib/action-result";
import type { MilkResult } from "@/lib/milk";

type Action = (f: FormData) => Promise<ActionResult | MilkResult | void>;

const TITLES: Record<EditKind, { title: string; icon: IconName }> = {
  pee: { title: "Pee", icon: "drop" }, poop: { title: "Poop", icon: "poop" }, diaper_change: { title: "Diaper change", icon: "diaper" },
  feed: { title: "Feed", icon: "bottle" }, milk: { title: "New milk", icon: "milk" }, sleep: { title: "Sleep", icon: "moon" },
};
const CREATE_ACTION: Record<Exclude<DialogKind, "sleep">, Action> = {
  pee: createPee, poop: createPoop, feed: createFeed, milk: addMilkLog,
};

export interface EditTarget {
  id: string; kind: string; logged_at: string; note: string | null; diaper_changed?: boolean | null;
  milk_link_summary?: string | null; photos: ExistingPhoto[]; initialTime: string; returnTo: string;
}

export type LogDialogProps = { babyId: string; timeZone: string; onClose: () => void } & (
  | { mode: "create"; kind: DialogKind; initialTime: string; openSleep: { id: string; started_at: string } | null }
  | { mode: "edit"; target: EditTarget }
);

/**
 * One dialog for every log, for creating (tile tap) and editing (row tap). Nothing is written until Save. Photos are
 * held in memory and uploaded on Save, so Cancel, backdrop, swipe-down and Esc leave no row, no file and no batch.
 */
export default function LogDialog(props: LogDialogProps) {
  const { babyId, timeZone, onClose } = props;
  const isEdit = props.mode === "edit";
  const kind = (isEdit ? props.target.kind : props.kind) as EditKind;
  const openSleep = props.mode === "create" ? props.openSleep : null;

  const [form, setForm] = useState<LogFormState>(() => isEdit
    ? editStateOf(props.target, () => props.target.initialTime)
    : { kind, loggedAt: props.initialTime, isTimeEdited: false, note: "", isDiaperChanged: false });
  const [files, setFiles] = useState<File[]>([]);
  const [milkType, setMilkType] = useState<MilkType>("breast");
  const [milkLocation, setMilkLocation] = useState<MilkLocation>("room");
  const [guard] = useState(createSubmitGuard);
  const [session] = useState(() => createUploadSession((file) => uploadPhoto(babyId, file), removePhotos));
  const { run, isPending: isSaving, error } = useGuardedAction();
  const [removed, setRemoved] = useState<string[]>([]);

  const patch = (next: Partial<LogFormState>) => setForm((current) => ({ ...current, ...next }));
  const isSleep = kind === "sleep";
  const meta = TITLES[kind] ?? { title: "Log", icon: "heart" as IconName };
  const title = isSleep ? (openSleep ? "Wake up" : "Start sleep") : isEdit ? `Edit ${meta.title.toLowerCase()}` : meta.title;

  function onMilkTypeChange(next: MilkType) {
    setMilkType(next);
    if (next === "formula" && milkLocation === "freezer") setMilkLocation("room");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!guard.tryStart()) return;
    const formElement = e.currentTarget;
    try {
      const isOk = await run(async () => {
        const fields = new FormData(formElement); // the milk choice and milk type come from the form itself
        const photoPaths = isSleep ? [] : await session.uploadAll(files);
        const core = props.mode === "edit"
          ? buildEditFields(props.target.id, form, { added: photoPaths, removed }, props.target.returnTo)
          : isSleep ? buildSleepFields(openSleep?.id ?? null, form.loggedAt, form.isTimeEdited) : buildCreateFields(form, photoPaths);
        for (const [name, value] of Object.entries(core)) fields.set(name, value);
        const action: Action = props.mode === "edit" ? updateQuickLog
          : isSleep ? (openSleep ? wakeUp : startSleep) : CREATE_ACTION[kind as Exclude<DialogKind, "sleep">];
        return action(fields) as Promise<ActionResult>;
      });
      if (!isOk) return;
      await session.confirmSaved().catch(() => undefined);
      onClose();
    } finally {
      guard.finish();
    }
  }

  async function cancel() {
    await session.discard().catch(() => undefined); // only does anything after a failed save that had uploaded photos
    onClose();
  }

  const timeLabel = isSleep ? (openSleep ? "Woke up at" : "Fell asleep at") : kind === "milk" ? clockLabel(milkType, "fresh", "room") : "Time";

  return (
    <LogSheet title={title} icon={<Icon name={isSleep ? "moon" : meta.icon} size={22} />} onClose={() => void cancel()}
      onSubmit={onSubmit} isSaving={isSaving} error={error}>
      {kind === "milk" && !isEdit && <div className="-mt-2 flex justify-end"><MilkHelpSheet /></div>}
      {kind === "milk" && !isEdit && (
        <MilkFields type={milkType} location={milkLocation} onTypeChange={onMilkTypeChange} onLocationChange={setMilkLocation} />
      )}
      <TimeField label={timeLabel} value={form.loggedAt} isEdit={isEdit} timeZone={timeZone}
        onChange={(next) => patch({ loggedAt: next, isTimeEdited: true })} />
      {!isSleep && <NoteField value={form.note} onChange={(note) => patch({ note })} />}
      {isDiaperTaggable(kind) && <DiaperChangedChip isOn={form.isDiaperChanged} onToggle={() => patch({ isDiaperChanged: !form.isDiaperChanged })} />}
      {kind === "feed" && (
        <FeedMilkPicker linkedSummary={props.mode === "edit" ? props.target.milk_link_summary ?? null : null} timeZone={timeZone} />
      )}
      {!isSleep && props.mode === "edit" && (
        <ExistingPhotos photos={props.target.photos} name="removed_unused" onChange={setRemoved} />
      )}
      {!isSleep && <DeferredPhotos files={files} onChange={setFiles} />}
      {props.mode === "edit" && (
        <ConfirmActionButton action={deleteQuickLog} data={{ id: props.target.id }} className={`${ghostBtn} gap-1.5`} ariaLabel={`Delete ${meta.title} log`}
          title={`Delete this ${meta.title.toLowerCase()} log?`}
          message="The log and any photos on it will be removed. This can't be undone.">
          <Icon name="trash" size={16} />Delete
        </ConfirmActionButton>
      )}
    </LogSheet>
  );
}
