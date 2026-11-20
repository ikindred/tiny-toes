"use client";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { btnCls, ghostBtn } from "./ui";
import Spinner from "./Spinner";
import { busyMessage } from "@/lib/busy-messages";

const SWIPE_CLOSE_PX = 90;
/** Share of the visible height the sheet may use, so the keyboard never leaves it taller than what is on screen. */
const MAX_HEIGHT_SHARE = 0.92;

function subscribeViewport(onChange: () => void) {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", onChange);
  return () => viewport?.removeEventListener("resize", onChange);
}
const viewportHeight = () => Math.round(window.visualViewport?.height ?? window.innerHeight);

/**
 * The shell for every log dialog: a bottom sheet on phones (drag handle, swipe down, backdrop tap or Esc to close),
 * a centred dialog from md up. The Save and Cancel buttons stay pinned at the bottom of the sheet, and the sheet's
 * height follows the visual viewport, so the on-screen keyboard never covers them.
 */
export default function LogSheet({ title, icon, onClose, onSubmit, isSaving, error, saveLabel = "Save", footerExtra, headerAction, children }: {
  title: string; icon: ReactNode; onClose: () => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  isSaving: boolean; error: string; saveLabel?: string; footerExtra?: ReactNode;
  /** Optional control on the right of the title row (an info button); no space is reserved when absent. */
  headerAction?: ReactNode; children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);
  const visibleHeight = useSyncExternalStore(subscribeViewport, viewportHeight, () => 0);

  // Native modal <dialog>: focus trap, inert background, Esc, and focus returns to the tapped button on close.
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

  const cancel = () => { if (!isSaving) onClose(); };

  const onPointerDown = (e: React.PointerEvent) => {
    startY.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (startY.current !== null) setDragY(Math.max(0, e.clientY - startY.current));
  };
  const onPointerUp = () => {
    const shouldClose = dragY > SWIPE_CLOSE_PX;
    startY.current = null;
    setDragY(0);
    if (shouldClose) cancel();
  };

  const maxHeight = visibleHeight > 0 ? `${Math.floor(visibleHeight * MAX_HEIGHT_SHARE)}px` : `${MAX_HEIGHT_SHARE * 100}dvh`;

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} aria-modal="true"
      onCancel={(e) => { e.preventDefault(); cancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget) cancel(); }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none bg-transparent p-0 backdrop:bg-[rgb(59_47_58/0.45)] md:inset-0 md:m-auto md:h-fit md:max-w-lg">
      <form onSubmit={onSubmit} style={{ maxHeight, transform: dragY ? `translateY(${dragY}px)` : undefined }}
        className="flex flex-col overflow-hidden rounded-t-[26px] border-2 border-edge bg-white shadow-[0_4px_0_var(--color-lift)] motion-safe:transition-transform motion-safe:duration-200 starting:translate-y-6 md:rounded-[26px]">
        <div onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          className="flex-none cursor-grab touch-none px-5 pb-1 pt-2.5 md:cursor-default">
          <span aria-hidden="true" className="mx-auto mb-2 block h-1.5 w-11 rounded-full bg-edge md:hidden" />
          <div className="flex items-center gap-3">
            <span className="flex size-11 flex-none items-center justify-center rounded-full bg-blush text-berry-ink">{icon}</span>
            <h2 id={titleId} className="min-w-0 flex-1 font-display text-xl font-semibold text-ink">{title}</h2>
            {headerAction && <div className="flex-none" onPointerDown={(e) => e.stopPropagation()}>{headerAction}</div>}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pb-4 pt-2">{children}</div>

        <div className="flex-none space-y-2 border-t-2 border-edge bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
          {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
          <button type="submit" disabled={isSaving} className={`${btnCls} flex w-full items-center justify-center gap-2`}>
            {isSaving && <Spinner size={18} />}{isSaving ? busyMessage("save") : saveLabel}
          </button>
          <button type="button" onClick={cancel} disabled={isSaving} className={`${ghostBtn} w-full justify-center disabled:opacity-50`}>Cancel</button>
          {footerExtra && <div className="pt-1">{footerExtra}</div>}
        </div>
      </form>
    </dialog>
  );
}
