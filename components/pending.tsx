"use client";
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode,
} from "react";
import Spinner from "./Spinner";
import { errorText, isControlFlowError, type ActionResult } from "@/lib/action-result";
import { BUSY_TIMEOUT_MESSAGE, BUSY_TIMEOUT_MS, busyMessage, usesOverlay, type BusyKey } from "@/lib/busy-messages";

interface UploadState { active: number; done: number; total: number }
const NO_UPLOADS: UploadState = { active: 0, done: 0, total: 0 };

export interface UploadHandle { step: () => void; end: () => void }

interface PendingApi {
  isBusy: boolean;
  isUploading: boolean;
  /** Registers a running operation under its message key; call the returned function when it settles. Safe to call twice. */
  begin: (key: BusyKey) => () => void;
  beginUpload: (total: number) => UploadHandle;
}

const PendingContext = createContext<PendingApi | null>(null);
/** True inside a GuardedForm while its action runs; lets SubmitButton show its spinner without useFormStatus. */
export const FormPendingContext = createContext(false);

const usePendingApi = (): PendingApi => {
  const api = useContext(PendingContext);
  if (!api) throw new Error("Pending hooks must be used inside <PendingProvider>");
  return api;
};

interface ActiveOperation { id: number; key: BusyKey }

export function PendingProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveOperation[]>([]);
  const [upload, setUpload] = useState<UploadState>(NO_UPLOADS);
  // "stuck": held too long, so the overlay is replaced by the notice; "dismissed": the person closed the notice.
  const [phase, setPhase] = useState<"normal" | "stuck" | "dismissed">("normal");
  const nextId = useRef(0);

  const begin = useCallback((key: BusyKey) => {
    let isReleased = false;
    const id = (nextId.current += 1);
    setActive((list) => [...list, { id, key }]);
    return () => {
      if (isReleased) return;
      isReleased = true;
      setActive((list) => list.filter((op) => op.id !== id));
    };
  }, []);

  const beginUpload = useCallback((total: number): UploadHandle => {
    let isEnded = false;
    setUpload((u) => (u.active === 0 ? { active: 1, done: 0, total } : { active: u.active + 1, done: u.done, total: u.total + total }));
    return {
      step: () => setUpload((u) => ({ ...u, done: Math.min(u.total, u.done + 1) })),
      end: () => {
        if (isEnded) return;
        isEnded = true;
        setUpload((u) => (u.active <= 1 ? NO_UPLOADS : { ...u, active: u.active - 1 }));
      },
    };
  }, []);

  const isUploading = upload.active > 0;
  const isBusy = active.length > 0 || isUploading;

  // A reload or tab close mid-upload would orphan files, so ask first.
  useEffect(() => {
    if (!isUploading) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isUploading]);

  // Safety net: if something holds the overlay for too long it is dismissed and the person is told, never left stuck.
  useEffect(() => {
    if (!isBusy) return;
    const timer = setTimeout(() => setPhase("stuck"), BUSY_TIMEOUT_MS);
    return () => { clearTimeout(timer); setPhase("normal"); };
  }, [isBusy]);

  const api = useMemo(() => ({ isBusy, isUploading, begin, beginUpload }), [isBusy, isUploading, begin, beginUpload]);
  // The message of what is running now: a photo upload with its count, otherwise the latest operation's own message.
  const latest = active[active.length - 1];
  const label = isUploading
    ? busyMessage("upload", { current: upload.done + 1, total: upload.total })
    : latest ? busyMessage(latest.key) : "";

  return (
    <PendingContext.Provider value={api}>
      {children}
      <PendingOverlay isBusy={isBusy && phase !== "dismissed"} isStuck={phase === "stuck"} label={label} onDismissStuck={() => setPhase("dismissed")} />
    </PendingContext.Provider>
  );
}

/**
 * Full-screen layer that blocks taps while a write, upload or similar runs: a dimmed backdrop with the message in a pill
 * centred on the viewport, never inside a card. It is a manual popover so it lands in the top layer, above the bottom
 * pill, the sidebar and any open <dialog> sheet. If it has been up for too long it turns into a short "took too long"
 * notice with an OK button. The message is also announced politely to screen readers.
 */
function PendingOverlay({ isBusy, isStuck, label, onDismissStuck }: { isBusy: boolean; isStuck: boolean; label: string; onDismissStuck: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const isShown = isBusy || isStuck;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const isOpen = el.matches(":popover-open");
    if (isShown && !isOpen) el.showPopover();
    if (!isShown && isOpen) el.hidePopover();
  }, [isShown]);

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">{isStuck ? BUSY_TIMEOUT_MESSAGE : isBusy ? label : ""}</p>
      <div ref={ref} popover="manual"
        className="fixed inset-0 m-0 h-dvh w-dvw max-w-none items-center justify-center border-0 bg-ink/35 p-0 text-ink [&:popover-open]:flex">
        <div className="flex items-center gap-3 rounded-[26px] border-2 border-edge bg-white px-5 py-4 shadow-[0_4px_0_var(--color-lift)]">
          {isStuck ? (
            <>
              <span className="text-sm font-extrabold">{BUSY_TIMEOUT_MESSAGE}</span>
              <button type="button" onClick={onDismissStuck}
                className="inline-flex min-h-11 items-center rounded-full bg-berry px-4 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c]">OK</button>
            </>
          ) : (
            <>
              <span className="text-berry"><Spinner size={26} /></span>
              <span aria-hidden="true" className="text-sm font-extrabold">{label}</span>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function usePending(): { isBusy: boolean; isUploading: boolean } {
  const { isBusy, isUploading } = usePendingApi();
  return { isBusy, isUploading };
}

export const useBeginPending = () => usePendingApi().begin;
export const useUploadTracker = () => usePendingApi().beginUpload;

type GuardedTask = () => Promise<ActionResult | void>;

/**
 * Runs one operation at a time: re-entrant calls are ignored, the overlay (with the message for `busy`) is held until it
 * settles (success, failure or throw: it is released at once), and the failure message is kept in `error`. Resolves true
 * when it succeeded. Pass null to skip the overlay.
 */
export function useGuardedAction(busy: BusyKey | null): { run: (task: GuardedTask) => Promise<boolean>; isPending: boolean; error: string; clearError: () => void } {
  const begin = useBeginPending();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const isInFlight = useRef(false);

  const run = useCallback((task: GuardedTask) => new Promise<boolean>((resolve) => {
    if (isInFlight.current) { resolve(false); return; }
    isInFlight.current = true;
    setError("");
    // `busy` null (auth) skips the overlay: the form disables itself and its button shows the state.
    const release = usesOverlay(busy) ? begin(busy) : () => undefined;
    startTransition(async () => {
      let isOk = false;
      try {
        const result = await task();
        if (result && "error" in result) setError(result.error);
        else isOk = true;
      } catch (e) {
        // A redirect from the action means success: Next performs the navigation itself.
        if (isControlFlowError(e)) isOk = true;
        else setError(errorText(e));
      } finally {
        release();
        isInFlight.current = false;
        resolve(isOk);
      }
    });
  }), [begin, busy]);

  return { run, isPending, error, clearError: () => setError("") };
}
