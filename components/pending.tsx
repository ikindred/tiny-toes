"use client";
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode,
} from "react";
import Spinner from "./Spinner";
import { errorText, isControlFlowError, type ActionResult } from "@/lib/action-result";

interface UploadState { active: number; done: number; total: number }
const NO_UPLOADS: UploadState = { active: 0, done: 0, total: 0 };

interface UploadHandle { step: () => void; end: () => void }

interface PendingApi {
  isBusy: boolean;
  isUploading: boolean;
  /** Registers a running mutation; call the returned function when it settles. Safe to call twice. */
  begin: () => () => void;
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

export function PendingProvider({ children }: { children: ReactNode }) {
  const [busyCount, setBusyCount] = useState(0);
  const [upload, setUpload] = useState<UploadState>(NO_UPLOADS);

  const begin = useCallback(() => {
    let isReleased = false;
    setBusyCount((count) => count + 1);
    return () => {
      if (isReleased) return;
      isReleased = true;
      setBusyCount((count) => Math.max(0, count - 1));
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
  const isBusy = busyCount > 0 || isUploading;

  // A reload or tab close mid-upload would orphan files, so ask first.
  useEffect(() => {
    if (!isUploading) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isUploading]);

  const api = useMemo(() => ({ isBusy, isUploading, begin, beginUpload }), [isBusy, isUploading, begin, beginUpload]);
  const label = isUploading ? `Uploading ${Math.min(upload.done + 1, upload.total)} of ${upload.total}…` : "Saving…";

  return (
    <PendingContext.Provider value={api}>
      {children}
      <PendingOverlay isBusy={isBusy} label={label} />
    </PendingContext.Provider>
  );
}

/**
 * Full-screen layer that blocks taps while any mutation runs. It is a manual popover so it lands in the top
 * layer: above the bottom pill, the sidebar and any open <dialog> sheet, which a plain z-index can't beat.
 */
function PendingOverlay({ isBusy, label }: { isBusy: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const isOpen = el.matches(":popover-open");
    if (isBusy && !isOpen) el.showPopover();
    if (!isBusy && isOpen) el.hidePopover();
  }, [isBusy]);

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">{isBusy ? label : ""}</p>
      <div ref={ref} popover="manual" aria-hidden="true"
        className="fixed inset-0 m-0 h-dvh w-dvw max-w-none items-center justify-center border-0 bg-ground/60 p-0 text-ink [&:popover-open]:flex">
        <div className="flex items-center gap-3 rounded-[26px] border-2 border-edge bg-white px-5 py-4 shadow-[0_4px_0_var(--color-lift)]">
          <span className="text-berry"><Spinner size={26} /></span>
          <span className="text-sm font-extrabold">{label}</span>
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
 * Runs one mutation at a time: re-entrant calls are ignored, the overlay is held until it settles (success,
 * failure or throw), and the failure message is kept in `error`. Resolves true when it succeeded.
 */
export function useGuardedAction(): { run: (task: GuardedTask) => Promise<boolean>; isPending: boolean; error: string; clearError: () => void } {
  const begin = useBeginPending();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const isInFlight = useRef(false);

  const run = useCallback((task: GuardedTask) => new Promise<boolean>((resolve) => {
    if (isInFlight.current) { resolve(false); return; }
    isInFlight.current = true;
    setError("");
    const release = begin();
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
  }), [begin]);

  return { run, isPending, error, clearError: () => setError("") };
}
