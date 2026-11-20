"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Icon } from "./icons";
import {
  FLY_OFF_MS, SPRING_BACK_MS, advance, cardPose, deckCounter, dragProgress, dragRotation, flickVelocity, flyOffTransform, isTap, retreat,
  shouldCommitSwipe, visibleCards,
} from "@/lib/photo-deck";
import type { GalleryPhoto } from "./EntryGallery";

const REDUCED_FADE_MS = 120;
const subscribeMotion = (onChange: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Phase = "idle" | "drag" | "fly" | "spring";
interface Pointer { startX: number; lastX: number; lastT: number; velocity: number; moved: number }

const controlBtn = "inline-flex size-11 items-center justify-center rounded-full border-2 border-edge bg-white text-ink shadow-[0_3px_0_var(--color-lift)] active:translate-y-px active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry";

/**
 * A loose deck of photo cards (phones). Drag the top card: it follows the finger and tilts, and the cards behind grow;
 * past about 30% of the width, or on a quick flick, it flies off and goes to the back of the deck, so it loops.
 * A tap opens the full-screen view. Previous and Next buttons and the arrow keys work without a gesture, and under
 * prefers-reduced-motion the tilt and fly-off give way to a quick fade.
 */
export default function PhotoDeck({ photos, title, onOpen }: { photos: GalleryPhoto[]; title: string; onOpen: (index: number) => void }) {
  const count = photos.length;
  const isReduced = useSyncExternalStore(subscribeMotion, prefersReducedMotion, () => false);
  const [top, setTop] = useState(0);
  const [dx, setDx] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [flyDirection, setFlyDirection] = useState<1 | -1>(1);
  const [hasSwiped, setHasSwiped] = useState(false);
  const deckRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<Pointer | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // The deck's width (for the 30% rule, the fly-off distance and the drag progress), kept in state so render never reads a ref.
  const [deckWidth, setDeckWidth] = useState(0);
  useEffect(() => {
    const el = deckRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setDeckWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const cards = visibleCards(count, top);
  const label = (i: number) => `Photo ${i + 1} of ${count}, ${title}`;

  function commit(direction: 1 | -1) {
    if (phase === "fly" || count < 2) return;
    setFlyDirection(direction);
    setPhase("fly");
    setHasSwiped(true);
    timer.current = setTimeout(() => {
      setTop((t) => advance(t, count));
      setDx(0);
      setPhase("idle");
    }, isReduced ? REDUCED_FADE_MS : FLY_OFF_MS);
  }

  function springBack() {
    setPhase("spring");
    setDx(0);
    timer.current = setTimeout(() => setPhase("idle"), SPRING_BACK_MS);
  }

  function onPointerDown(e: React.PointerEvent) {
    if (phase === "fly") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = { startX: e.clientX, lastX: e.clientX, lastT: e.timeStamp, velocity: 0, moved: 0 };
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = pointer.current;
    if (!p || count < 2) return;
    const delta = e.clientX - p.startX;
    const sample = flickVelocity(e.clientX - p.lastX, e.timeStamp - p.lastT);
    if (sample !== 0) p.velocity = sample;
    p.lastX = e.clientX;
    p.lastT = e.timeStamp;
    p.moved = Math.max(p.moved, Math.abs(delta));
    if (!isTap(p.moved)) { setPhase("drag"); setDx(delta); }
  }

  function onPointerUp(e: React.PointerEvent) {
    const p = pointer.current;
    pointer.current = null;
    if (!p) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (isTap(p.moved)) { setDx(0); setPhase("idle"); onOpen(cards[0].index); return; }
    const delta = e.clientX - p.startX;
    if (shouldCommitSwipe({ dx: delta, width: deckWidth, velocity: p.velocity })) commit(delta < 0 ? -1 : 1);
    else springBack();
  }

  function onPointerCancel() {
    pointer.current = null;
    if (phase === "drag") springBack();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") { e.preventDefault(); commit(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); setHasSwiped(true); setTop((t) => retreat(t, count)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(cards[0].index); }
  }

  const progress = phase === "drag" ? dragProgress(dx, deckWidth) : phase === "fly" ? 1 : 0;

  function topStyle(): React.CSSProperties {
    if (phase === "drag") return { transform: `translateX(${dx}px) rotate(${isReduced ? 0 : dragRotation(dx)}deg)`, transition: "none" };
    if (phase === "fly") {
      const off = flyOffTransform(flyDirection, deckWidth);
      return isReduced
        ? { opacity: 0, transition: `opacity ${REDUCED_FADE_MS}ms linear` }
        : { transform: `translateX(${off.x}px) rotate(${off.rotate}deg)`, opacity: off.opacity, transition: `transform ${FLY_OFF_MS}ms ease-in, opacity ${FLY_OFF_MS}ms ease-in` };
    }
    return { transform: "none", opacity: 1, transition: isReduced ? "none" : `transform ${SPRING_BACK_MS}ms ease-out` };
  }

  function behindStyle(depth: number): React.CSSProperties {
    const pose = cardPose(depth, progress);
    return {
      transform: `translateY(${pose.y}px) scale(${pose.scale}) rotate(${isReduced ? 0 : pose.rotate}deg)`,
      transition: phase === "drag" || isReduced ? "none" : `transform ${FLY_OFF_MS}ms ease-out`,
    };
  }

  return (
    <div role="region" aria-roledescription="carousel" aria-label={`${title} photos`} className="space-y-2">
      {/* overflow-clip with padding: the tilted cards peek out at the edges without ever widening the page. */}
      <div className="overflow-clip px-2 pb-6 pt-1">
        <div ref={deckRef} tabIndex={0} onKeyDown={onKeyDown}
          aria-label={count > 1 ? "Photo deck. Arrow keys change photo, Enter opens it full screen." : "Photo. Enter opens it full screen."}
          className="relative mx-auto aspect-[4/5] w-full max-w-sm select-none rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-berry">
          {[...cards].reverse().map((card) => {
            const isTop = card.depth === 0;
            return (
              <div key={card.index} aria-hidden={isTop ? undefined : true}
                onPointerDown={isTop ? onPointerDown : undefined} onPointerMove={isTop ? onPointerMove : undefined}
                onPointerUp={isTop ? onPointerUp : undefined} onPointerCancel={isTop ? onPointerCancel : undefined}
                className="absolute inset-0 rounded-[22px] border-[6px] border-white bg-white shadow-[0_4px_0_var(--color-lift),0_6px_18px_rgba(59,47,58,0.18)]"
                style={{ zIndex: 10 - card.depth, touchAction: "pan-y", willChange: "transform", ...(isTop ? topStyle() : behindStyle(card.depth)) }}>
                <div className="relative size-full overflow-hidden rounded-[16px]">
                  <Image src={photos[card.index].full} alt={isTop ? label(card.index) : ""} fill unoptimized draggable={false}
                    sizes="(max-width: 768px) 100vw, 400px" className="pointer-events-none object-cover"
                    {...(isTop ? { priority: true } : card.depth === 1 ? { loading: "eager" as const } : {})} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {count > 1 && (
        <>
          <p aria-hidden={hasSwiped} className={`text-center text-xs font-bold text-muted transition-opacity ${hasSwiped ? "opacity-0" : "opacity-100"}`}>
            Swipe to see more
          </p>
          <div className="flex items-center justify-center gap-3">
            <button type="button" aria-label="Previous photo" onClick={() => { setHasSwiped(true); setTop((t) => retreat(t, count)); }} className={controlBtn}>
              <Icon name="chevron" size={20} className="rotate-180" />
            </button>
            <div className="flex min-w-24 flex-col items-center gap-1.5">
              <span aria-live="polite" className="text-[13px] font-extrabold text-muted">{deckCounter(top, count)}</span>
              <span aria-hidden="true" className="flex flex-wrap justify-center gap-1.5">
                {photos.map((p, i) => <span key={p.full} className={`size-2 rounded-full ${i === top ? "bg-berry" : "bg-edge"}`} />)}
              </span>
            </div>
            <button type="button" aria-label="Next photo" onClick={() => commit(1)} className={controlBtn}>
              <Icon name="chevron" size={20} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
