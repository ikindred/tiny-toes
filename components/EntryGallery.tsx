"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";
import dynamic from "next/dynamic";
import { slideCounter, stepIndex } from "@/lib/photo-stack";

/** `id` is the photo's storage path: stable across reloads, so it seeds the pile's look. */
export interface GalleryPhoto { id: string; thumb: string; full: string }

// The swipe deck pulls in the animation library, so it loads on demand (and only on the entry page).
const PhotoDeck = dynamic(() => import("./PhotoDeck"), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="mx-auto aspect-[4/5] w-full max-w-sm" />,
});

/**
 * An entry's photos. From md up: a tidy grid; click opens the lightbox. On phones: a swipeable deck of cards (PhotoDeck)
 * whose tap opens the full-screen view. The alt text is the entry's title.
 */
export default function EntryGallery({ photos, title }: { photos: GalleryPhoto[]; title: string }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const alt = (i: number) => `${title}, photo ${i + 1} of ${photos.length}`;
  if (!photos.length) return null;

  return (
    <div className="space-y-2">
      {/* Phones: a swipeable deck of cards */}
      <div className="md:hidden"><PhotoDeck photos={photos} title={title} onOpen={setOpenIndex} /></div>

      {/* Desktop: grid */}
      <ul className="hidden grid-cols-3 gap-3 md:grid lg:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.full}>
            <button type="button" onClick={() => setOpenIndex(i)} aria-label={`Open ${alt(i)}`}
              className="block aspect-square w-full overflow-hidden rounded-2xl border-2 border-edge bg-white shadow-[0_3px_0_var(--color-lift)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb} alt={alt(i)} loading="lazy" decoding="async" className="size-full object-cover" />
            </button>
          </li>
        ))}
      </ul>

      {openIndex !== null && <Lightbox photos={photos} start={openIndex} title={title} onClose={() => setOpenIndex(null)} />}
    </div>
  );
}

function Lightbox({ photos, start, title, onClose }: { photos: GalleryPhoto[]; start: number; title: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [index, setIndex] = useState(start);
  const count = photos.length;

  // Native modal dialog: focus is trapped, Esc closes, and focus goes back to the photo that was tapped.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; if (dialog.open) dialog.close(); };
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") { e.preventDefault(); setIndex((i) => stepIndex(i, 1, count)); }
    if (e.key === "ArrowLeft") { e.preventDefault(); setIndex((i) => stepIndex(i, -1, count)); }
  }

  const control = "inline-flex size-12 items-center justify-center rounded-full bg-white/90 text-ink shadow-[0_3px_0_rgba(0,0,0,0.25)] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} aria-modal="true" onKeyDown={onKeyDown}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 backdrop:bg-[rgb(20_14_20/0.92)]">
      <h2 id={titleId} className="sr-only">{title}, photo {index + 1} of {count}</h2>
      <div className="flex h-full flex-col items-center justify-center gap-3 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos[index].full} alt={`${title}, photo ${index + 1} of ${count}`} className="max-h-[78dvh] max-w-full rounded-2xl object-contain" />
        <p aria-live="polite" className="text-sm font-extrabold text-white">{slideCounter(index, count)}</p>
      </div>
      <button type="button" onClick={onClose} aria-label="Close" autoFocus className={`${control} absolute right-3 top-3`}><Icon name="x" size={22} /></button>
      {count > 1 && (
        <>
          <button type="button" onClick={() => setIndex((i) => stepIndex(i, -1, count))} aria-label="Previous photo" className={`${control} absolute left-3 top-1/2 -translate-y-1/2`}>
            <Icon name="chevron" size={22} className="rotate-180" />
          </button>
          <button type="button" onClick={() => setIndex((i) => stepIndex(i, 1, count))} aria-label="Next photo" className={`${control} absolute right-3 top-1/2 -translate-y-1/2`}>
            <Icon name="chevron" size={22} />
          </button>
        </>
      )}
    </dialog>
  );
}
