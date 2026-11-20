"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";
import { slideCounter, slideFromScroll, stepIndex } from "@/lib/photo-stack";

export interface GalleryPhoto { thumb: string; full: string }

/**
 * An entry's photos. From md up: a tidy grid; click opens the lightbox. On phones: one photo at a time in a swipeable
 * carousel (scroll-snap) with a counter and dots, and a tap opens the full-screen view. The alt text is the entry's title.
 */
export default function EntryGallery({ photos, title }: { photos: GalleryPhoto[]; title: string }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [slide, setSlide] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const alt = (i: number) => `${title}, photo ${i + 1} of ${photos.length}`;
  if (!photos.length) return null;

  return (
    <div className="space-y-2">
      {/* Phones: swipe carousel */}
      <div className="md:hidden" role="region" aria-roledescription="carousel" aria-label={`${title} photos`}>
        <div ref={trackRef} tabIndex={0}
          onScroll={(e) => { const el = e.currentTarget; setSlide(slideFromScroll(el.scrollLeft, el.clientWidth, photos.length)); }}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-[22px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.map((p, i) => (
            <button key={p.full} type="button" onClick={() => setOpenIndex(i)} aria-label={`Open ${alt(i)} full screen`}
              className="aspect-[4/3] w-full flex-none snap-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.full} alt={alt(i)} loading={i === 0 ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
            </button>
          ))}
        </div>
        {photos.length > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <span aria-live="polite" className="text-[13px] font-extrabold text-muted">{slideCounter(slide, photos.length)}</span>
            <span aria-hidden="true" className="flex gap-1.5">
              {photos.map((p, i) => <span key={p.full} className={`size-2 rounded-full ${i === slide ? "bg-berry" : "bg-edge"}`} />)}
            </span>
          </div>
        )}
      </div>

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
