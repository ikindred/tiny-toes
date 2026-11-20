"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import Image from "next/image";
import { Icon } from "./icons";
import {
  ENTER_FROM, FLY_OFF_MS, SPRING_BACK_MS, animatedCards, cardPose, deckCounter, dragProgress, dragRotation, flickVelocity, flyOffTransform,
  isLocked, isTap, shouldCommitSwipe, targetTop, visibleCards, type AnimatedCard, type CardPose, type Direction,
} from "@/lib/photo-deck";
import type { GalleryPhoto } from "./EntryGallery";

const REDUCED_FADE_MS = 120;
const subscribeMotion = (onChange: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One running animation. It starts in "start" (cards where they are), then "run" (cards move to where they are going). */
interface Animation { direction: Direction; flyDirection: 1 | -1; stage: "start" | "run" }
interface Pointer { startX: number; lastX: number; lastT: number; velocity: number; moved: number }

const controlBtn = "inline-flex size-11 items-center justify-center rounded-full border-2 border-edge bg-white text-ink shadow-[0_3px_0_var(--color-lift)] active:translate-y-px active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry";

/**
 * A loose deck of photo cards (phones). Next flies the top card off (to the back of the deck); Previous brings the card
 * from the back sliding in over the deck. Both run through the same animation, and input is locked while it runs.
 * Dragging the top card makes the cards behind move toward their next places; past about 30% of the width, or on a
 * flick, the swipe commits (always as Next). A tap opens the full-screen view. Reduced motion: a quick fade.
 */
export default function PhotoDeck({ photos, title, onOpen }: { photos: GalleryPhoto[]; title: string; onOpen: (index: number) => void }) {
  const count = photos.length;
  const isReduced = useSyncExternalStore(subscribeMotion, prefersReducedMotion, () => false);
  const [top, setTop] = useState(0);
  const [animation, setAnimation] = useState<Animation | null>(null);
  const [dx, setDx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [hasSwiped, setHasSwiped] = useState(false);
  // The card that just left, so a small deck can fade it back in at the back instead of popping it in.
  const [departed, setDeparted] = useState<{ index: number; epoch: number } | null>(null);
  const [deckWidth, setDeckWidth] = useState(0);
  const deckRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<Pointer | null>(null);

  // The deck's width (for the 30% rule, the fly-off distance and the drag progress), kept in state so render never reads a ref.
  useEffect(() => {
    const el = deckRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setDeckWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // "start" lasts two frames so the cards are painted where they are before they move.
  useEffect(() => {
    if (animation?.stage !== "start") return;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setAnimation((a) => (a ? { ...a, stage: "run" } : a))); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [animation]);

  // The one place the index changes: when an animation ends.
  useEffect(() => {
    if (animation?.stage !== "run") return;
    const id = setTimeout(() => {
      if (animation.direction === "next") setDeparted((d) => ({ index: top, epoch: (d?.epoch ?? 0) + 1 }));
      setTop(targetTop(top, count, animation.direction));
      setAnimation(null);
    }, isReduced ? REDUCED_FADE_MS : FLY_OFF_MS);
    return () => clearTimeout(id);
  }, [animation, top, count, isReduced]);

  const locked = isLocked(animation);

  /** Starts Next or Previous. Ignored while another animation runs or when there is nothing to move to. */
  function go(direction: Direction, flyDirection: 1 | -1 = -1) {
    if (isLocked(animation) || count < 2) return;
    setHasSwiped(true);
    setIsDragging(false);
    setDx(0);
    setAnimation({ direction, flyDirection, stage: "start" });
  }

  // The top card's own transition eases it back to rest.
  function springBack() {
    setIsDragging(false);
    setDx(0);
  }

  function onPointerDown(e: React.PointerEvent) {
    if (locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = { startX: e.clientX, lastX: e.clientX, lastT: e.timeStamp, velocity: 0, moved: 0 };
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = pointer.current;
    if (!p || locked || count < 2) return;
    const delta = e.clientX - p.startX;
    const sample = flickVelocity(e.clientX - p.lastX, e.timeStamp - p.lastT);
    if (sample !== 0) p.velocity = sample;
    p.lastX = e.clientX;
    p.lastT = e.timeStamp;
    p.moved = Math.max(p.moved, Math.abs(delta));
    if (!isTap(p.moved)) { setIsDragging(true); setDx(delta); }
  }

  function onPointerUp(e: React.PointerEvent) {
    const p = pointer.current;
    pointer.current = null;
    if (!p || locked) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (isTap(p.moved)) { setIsDragging(false); setDx(0); onOpen(top); return; }
    const delta = e.clientX - p.startX;
    // A swipe either way advances; Previous exists only as the button and the Left arrow.
    if (shouldCommitSwipe({ dx: delta, width: deckWidth, velocity: p.velocity })) go("next", delta < 0 ? -1 : 1);
    else springBack();
  }

  function onPointerCancel() {
    pointer.current = null;
    if (isDragging) springBack();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") { e.preventDefault(); go("next"); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go("prev"); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!locked) onOpen(top); }
  }

  // ---- Styles ----

  const transformOf = (pose: CardPose, x = 0, extraRotate = 0): string =>
    `translateX(${x}px) translateY(${pose.y}px) scale(${pose.scale}) rotate(${isReduced ? 0 : pose.rotate + extraRotate}deg)`;
  const dragged = isDragging ? dragProgress(dx, deckWidth) : 0;

  function styleFor(card: AnimatedCard | { index: number; depth: number }): CSSProperties {
    if (!("role" in card)) {
      // Resting (possibly being dragged): the top card follows the finger, the others lean toward their next places.
      if (card.depth === 0) {
        return {
          transform: `translateX(${dx}px) rotate(${isReduced ? 0 : dragRotation(dx)}deg)`, opacity: 1, zIndex: 10,
          transition: isDragging ? "none" : isReduced ? "none" : `transform ${SPRING_BACK_MS}ms ease-out`,
        };
      }
      const pose = cardPose(card.depth, dragged);
      return { transform: transformOf(pose), opacity: pose.opacity, zIndex: 10 - card.depth, transition: isDragging || isReduced ? "none" : `transform ${SPRING_BACK_MS}ms ease-out, opacity ${SPRING_BACK_MS}ms ease-out` };
    }

    const stage = animation?.stage ?? "run";
    const runTransition = isReduced ? `opacity ${REDUCED_FADE_MS}ms linear` : `transform ${FLY_OFF_MS}ms ease-out, opacity ${FLY_OFF_MS}ms ease-out`;
    if (card.role === "leaving") {
      const off = flyOffTransform(animation?.flyDirection ?? -1, deckWidth);
      if (stage === "start") return { transform: transformOf(cardPose(0)), opacity: 1, zIndex: 20, transition: "none" };
      return isReduced
        ? { transform: transformOf(cardPose(0)), opacity: 0, zIndex: 20, transition: runTransition }
        : { transform: `translateX(${off.x}px) rotate(${off.rotate}deg)`, opacity: 0, zIndex: 20, transition: `transform ${FLY_OFF_MS}ms ease-in, opacity ${FLY_OFF_MS}ms ease-in` };
    }
    if (card.role === "returning") {
      if (stage === "start") {
        return isReduced
          ? { transform: transformOf(cardPose(0)), opacity: 0, zIndex: 20, transition: "none" }
          : { transform: `translateX(${ENTER_FROM.xShare * deckWidth}px) rotate(${ENTER_FROM.rotate}deg)`, opacity: ENTER_FROM.opacity, zIndex: 20, transition: "none" };
      }
      return { transform: transformOf(cardPose(0)), opacity: 1, zIndex: 20, transition: runTransition };
    }
    // Everyone else moves from the place they were in to the place they are going.
    const depth = stage === "start" ? card.fromDepth ?? 3 : card.toDepth;
    const pose = cardPose(depth);
    return { transform: transformOf(pose), opacity: pose.opacity, zIndex: 10 - Math.min(depth, 3), transition: stage === "start" ? "none" : runTransition };
  }

  const cards: (AnimatedCard | { index: number; depth: number })[] = animation ? animatedCards(count, top, animation.direction) : visibleCards(count, top);
  const shownTop = animation ? targetTop(top, count, animation.direction) : top;
  const label = (i: number) => `Photo ${i + 1} of ${count}, ${title}`;
  const isStacked = count > 1;

  return (
    <div role="region" aria-roledescription="carousel" aria-label={`${title} photos`} className="space-y-2">
      {/* Room for the peek: 14px at the sides and 28px below, so the tilted edges and the lower cards are never cut off.
          overflow-clip on this wrapper (not on the page) keeps them from ever widening the page. */}
      <div className="overflow-clip px-3.5 pb-7 pt-1">
        <div ref={deckRef} tabIndex={0} onKeyDown={onKeyDown}
          aria-label={isStacked ? "Photo deck. Left and right arrow keys change photo, Enter opens it full screen." : "Photo. Enter opens it full screen."}
          className="relative mx-auto aspect-[4/5] w-full max-w-sm select-none rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-berry">
          {cards.map((card) => {
            const depth = "role" in card ? card.toDepth : card.depth;
            const isInteractive = !animation && depth === 0;
            const isDeparted = departed !== null && departed.index === card.index && count <= 3 && !animation;
            return (
              <div key={isDeparted ? `${card.index}-${departed.epoch}` : card.index}
                aria-hidden={isInteractive ? undefined : true}
                onPointerDown={isInteractive ? onPointerDown : undefined} onPointerMove={isInteractive ? onPointerMove : undefined}
                onPointerUp={isInteractive ? onPointerUp : undefined} onPointerCancel={isInteractive ? onPointerCancel : undefined}
                className={`absolute inset-0 rounded-[22px] border-[6px] border-white bg-white shadow-[0_3px_0_var(--color-lift),0_6px_16px_rgba(59,47,58,0.22)] ${isDeparted ? "deck-fade-in" : ""}`}
                style={{ touchAction: "pan-y", willChange: "transform", ...styleFor(card) }}>
                <div className="relative size-full overflow-hidden rounded-[16px]">
                  <Image src={photos[card.index].full} alt={isInteractive ? label(card.index) : ""} fill unoptimized draggable={false}
                    sizes="(max-width: 768px) 100vw, 400px" className="pointer-events-none object-cover"
                    {...(depth === 0 ? { priority: true } : depth <= 2 ? { loading: "eager" as const } : {})} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {isStacked && (
        <>
          <p aria-hidden={hasSwiped} className={`text-center text-xs font-bold text-muted transition-opacity ${hasSwiped ? "opacity-0" : "opacity-100"}`}>
            Swipe to see more
          </p>
          <div className="flex items-center justify-center gap-3">
            <button type="button" aria-label="Previous photo" disabled={locked} onClick={() => go("prev")} className={`${controlBtn} disabled:opacity-60`}>
              <Icon name="chevron" size={20} className="rotate-180" />
            </button>
            <div className="flex min-w-24 flex-col items-center gap-1.5">
              <span aria-live="polite" className="text-[13px] font-extrabold text-muted">{deckCounter(shownTop, count)}</span>
              <span aria-hidden="true" className="flex flex-wrap justify-center gap-1.5">
                {photos.map((p, i) => <span key={p.full} className={`size-2 rounded-full ${i === shownTop ? "bg-berry" : "bg-edge"}`} />)}
              </span>
            </div>
            <button type="button" aria-label="Next photo" disabled={locked} onClick={() => go("next")} className={`${controlBtn} disabled:opacity-60`}>
              <Icon name="chevron" size={20} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
