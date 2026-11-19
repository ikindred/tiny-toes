"use client";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { btnCls, ghostBtn } from "./ui";
import Spinner from "./Spinner";

export type ConfirmTone = "danger" | "default";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  /** Work to run on confirm (e.g. a server action). The dialog stays locked until it settles. */
  run?: () => Promise<void>;
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

interface ActiveConfirm { options: ConfirmOptions; resolve: (confirmed: boolean) => void }

const ConfirmContext = createContext<Confirm | null>(null);

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return confirm;
}

const FAILURE_MESSAGE = "Couldn't finish that. Please try again.";

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveConfirm | null>(null);
  const confirm = useCallback<Confirm>(
    (options) => new Promise<boolean>((resolve) => setActive({ options, resolve })),
    [],
  );
  const close = (confirmed: boolean) => {
    active?.resolve(confirmed);
    setActive(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {active && <ConfirmDialog options={active.options} onClose={close} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({ options, onClose }: { options: ConfirmOptions; onClose: (confirmed: boolean) => void }) {
  const { title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "default", run } = options;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const titleId = useId();
  const messageId = useId();
  const isDanger = tone === "danger";

  // Native modal <dialog>: focus trap, inert background, Esc, and focus return to the trigger on close.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    (isDanger ? cancelRef : confirmRef).current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [isDanger]);

  const cancel = () => { if (!isBusy) onClose(false); };

  async function submit() {
    if (!run) { onClose(true); return; }
    setIsBusy(true);
    setError("");
    try {
      await run();
      onClose(true);
    } catch {
      setIsBusy(false);
      setError(FAILURE_MESSAGE);
    }
  }

  return (
    <dialog ref={dialogRef} role="alertdialog" aria-labelledby={titleId} aria-describedby={messageId} aria-busy={isBusy}
      onCancel={(e) => { e.preventDefault(); cancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget) cancel(); }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none bg-transparent p-0 backdrop:bg-[rgb(59_47_58/0.45)] md:inset-0 md:m-auto md:h-fit md:max-w-md">
      <div className="space-y-4 rounded-t-[26px] border-2 border-edge bg-white px-5 pb-6 pt-5 shadow-[0_4px_0_var(--color-lift)] motion-safe:transition motion-safe:duration-200 starting:translate-y-6 starting:opacity-0 md:rounded-[26px]">
        <div className="flex items-start gap-3">
          <span className={`flex size-11 flex-none items-center justify-center rounded-full ${isDanger ? "bg-blush text-berry-ink" : "bg-sky text-[#1f5e8c]"}`}>
            <Icon name={isDanger ? "trash" : "alert"} size={22} />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="font-display text-xl font-semibold text-ink">{title}</h2>
            <p id={messageId} className="text-sm font-semibold leading-relaxed text-muted">{message}</p>
          </div>
        </div>
        {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" onClick={cancel} disabled={isBusy} className={`${ghostBtn} justify-center disabled:opacity-50`}>
            {cancelLabel}
          </button>
          <button ref={confirmRef} type="button" onClick={submit} disabled={isBusy}
            className={`${isDanger ? btnCls : "min-h-11 rounded-full bg-teal px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#1e5443] active:translate-y-px active:shadow-none disabled:opacity-50"} inline-flex items-center justify-center gap-2`}>
            {isBusy && <Spinner />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
