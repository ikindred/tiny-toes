"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { LazyMotion, animate, m, useMotionValue, useReducedMotion, useTransform, type MotionValue, type PanInfo } from "motion/react";
import {
  dragProgress, dragRotation, flyOffDistance, isTap, photoAnnouncement, revealIndex, shouldCommitSwipe, swipeSide, visibleCards, type Side,
} from "@/lib/photo-deck";
import { stackTransform } from "@/lib/stack-transform";
import type { GalleryPhoto } from "./EntryGallery";

// The drag features load only when the deck does (the entry page), so the rest of the app doesn't pay for them.
const loadFeatures = () => import("./motionFeatures").then((module) => module.default);

const FLY_SPRING = { type: "spring", stiffness: 320, damping: 36 } as const;
const SNAP_SPRING = { type: "spring", stiffness: 520, damping: 36 } as const;
const FADE_SECONDS = 0.25;
const REDUCED_FADE_SECONDS = 0.12;
const OPEN_GUARD_MS = 400;

/**
 * A loose pile of photo prints (phones), built on `motion`. Swipe left for the next photo, right for the previous one;
 * the card flies off with a tilt, the photo it reveals becomes the top, and the deck loops. The cards behind move toward
 * their next places as you drag. A tap opens the full-screen view. Arrow keys do the same as swipes.
 */
export default function PhotoDeck(props: { photos: GalleryPhoto[]; title: string; onOpen: (index: number) => void }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <Deck {...props} />
    </LazyMotion>
  );
}

function Deck({ photos, title, onOpen }: { photos: GalleryPhoto[]; title: string; onOpen: (index: number) => void }) {
  const count = photos.length;
  const isReduced = useReducedMotion() ?? false;
  const [top, setTop] = useState(0);
  // Which neighbour a drag is heading toward: left reveals the next photo, right reveals the previous one.
  const [side, setSide] = useState<Side>("left");
  const [hasSwiped, setHasSwiped] = useState(false);
  const [departed, setDeparted] = useState<{ index: number; epoch: number } | null>(null);
  const [deckWidth, setDeckWidth] = useState(0);
  const deckRef = useRef<HTMLDivElement>(null);
  const widthRef = useRef(0);
  const isBusy = useRef(false);
  const justOpened = useRef(false);

  const dragX = useMotionValue(0);
  const topOpacity = useMotionValue(1);
  const progress = useTransform(dragX, (x) => dragProgress(x, deckWidth));
  const tilt = useTransform(dragX, (x) => (isReduced ? 0 : dragRotation(x)));

  useEffect(() => {
    const el = deckRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { widthRef.current = el.clientWidth; setDeckWidth(el.clientWidth); });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // After the top changes, the old drag offset is cleared before the next paint and input is unlocked again.
  useLayoutEffect(() => {
    dragX.set(0);
    topOpacity.set(1);
    isBusy.current = false;
  }, [top, dragX, topOpacity]);

  const openTop = () => {
    if (justOpened.current) return; // a tap can be reported twice
    justOpened.current = true;
    setTimeout(() => { justOpened.current = false; }, OPEN_GUARD_MS);
    onOpen(top);
  };

  /** The one path for every change of photo (a swipe or an arrow key). Input is locked until the card has gone. */
  async function flyOff(direction: Side) {
    if (isBusy.current || count < 2) return;
    isBusy.current = true;
    setHasSwiped(true);
    setSide(direction);
    if (isReduced) {
      await animate(topOpacity, 0, { duration: REDUCED_FADE_SECONDS });
    } else {
      await Promise.all([
        animate(dragX, flyOffDistance(direction, widthRef.current), FLY_SPRING),
        animate(topOpacity, 0, { duration: FADE_SECONDS, ease: "easeIn" }),
      ]);
    }
    setDeparted((d) => ({ index: top, epoch: (d?.epoch ?? 0) + 1 }));
    setTop(revealIndex(top, count, direction));
    setSide("left");
  }

  function onDrag(_: unknown, info: PanInfo) {
    const next = swipeSide(info.offset.x);
    if (next) setSide(next);
  }

  function onDragEnd(_: unknown, info: PanInfo) {
    if (isBusy.current) return;
    const dx = info.offset.x;
    if (isTap(Math.abs(dx))) { void animate(dragX, 0, SNAP_SPRING); openTop(); return; }
    // velocity from motion is px per second; the rule is in px per ms
    if (shouldCommitSwipe({ dx, width: widthRef.current, velocity: info.velocity.x / 1000 })) void flyOff(dx < 0 ? "left" : "right");
    else void animate(dragX, 0, SNAP_SPRING);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowLeft") { e.preventDefault(); void flyOff("left"); }
    else if (e.key === "ArrowRight") { e.preventDefault(); void flyOff("right"); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!isBusy.current) openTop(); }
  }

  // The resting cards are the next photos in order. Dragging right shows the previous photo behind the top card instead.
  const resting = visibleCards(count, top);
  const reveal = count > 1 && side === "right" ? revealIndex(top, count, "right") : null;
  const cardIds = reveal !== null && !resting.includes(reveal) ? [...resting, reveal] : resting;
  const isStacked = count > 1;

  return (
    <div role="region" aria-roledescription="carousel" aria-label={`${title} photos`} className="space-y-2">
      <p className="sr-only" aria-live="polite">{photoAnnouncement(top, count)}</p>
      {/* Room for the tilted edges (14px at the sides, 28px below); overflow-clip here, not on the page, so they never widen it. */}
      <div className="overflow-clip px-3.5 pb-7 pt-1">
        <div ref={deckRef} tabIndex={0} onKeyDown={onKeyDown}
          aria-label={isStacked ? "Photo deck. Left and right arrow keys change photo, Enter opens it full screen." : "Photo. Enter opens it full screen."}
          className="relative mx-auto aspect-[4/5] w-full max-w-sm select-none rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-berry">
          {cardIds.map((index) => {
            const depth = index === top ? 0 : resting.includes(index) ? resting.indexOf(index) : 1;
            const isReveal = index === reveal;
            const isTop = index === top;
            const isDeparted = departed !== null && departed.index === index && count <= 3;
            return (
              <DeckCard key={isDeparted ? `${index}-${departed.epoch}` : index}
                photo={photos[index]} label={`Photo ${index + 1} of ${count}, ${title}`}
                restDepth={isReveal ? 1 : depth}
                // Cards move toward the place in front of them as the top card is dragged away, except when the previous photo is the one coming.
                aheadDepth={isTop ? 0 : isReveal ? 0 : side === "left" ? depth - 1 : depth}
                zIndex={isTop ? 30 : isReveal ? 25 : 20 - depth}
                fadesFromNothing={isReveal && !resting.includes(index)} fadesIn={hasSwiped && !isTop}
                isReduced={isReduced} progress={progress}
                dragProps={isTop ? { x: dragX, rotate: tilt, opacity: topOpacity, onDrag, onDragEnd, onTap: () => { if (!isBusy.current) openTop(); } } : null} />
            );
          })}
        </div>
      </div>
      {isStacked && (
        <p aria-hidden={hasSwiped} className={`text-center text-xs font-bold text-muted transition-opacity ${hasSwiped ? "opacity-0" : "opacity-100"}`}>
          Swipe to see more
        </p>
      )}
    </div>
  );
}

interface DragProps {
  x: MotionValue<number>; rotate: MotionValue<number>; opacity: MotionValue<number>;
  onDrag: (event: unknown, info: PanInfo) => void; onDragEnd: (event: unknown, info: PanInfo) => void; onTap: () => void;
}

/** One print in the pile: its pose comes from the seeded transform for its depth, and eases toward its next place as the top card is dragged. */
function DeckCard({ photo, label, restDepth, aheadDepth, zIndex, fadesFromNothing, fadesIn, isReduced, progress, dragProps }: {
  photo: GalleryPhoto; label: string; restDepth: number; aheadDepth: number; zIndex: number; fadesFromNothing: boolean; fadesIn: boolean;
  isReduced: boolean; progress: MotionValue<number>; dragProps: DragProps | null;
}) {
  const rest = stackTransform(photo.id, restDepth);
  const ahead = stackTransform(photo.id, aheadDepth);
  const x = useTransform(progress, [0, 1], [rest.x, ahead.x]);
  const y = useTransform(progress, [0, 1], [rest.y, ahead.y]);
  const rotate = useTransform(progress, [0, 1], isReduced ? [0, 0] : [rest.rotate, ahead.rotate]);
  const scale = useTransform(progress, [0, 1], [rest.scale, ahead.scale]);
  const opacity = useTransform(progress, [0, 1], [fadesFromNothing ? 0 : rest.opacity, ahead.opacity]);
  const isTop = dragProps !== null;

  return (
    <m.div className="absolute inset-0" style={{ zIndex, x, y, rotate, scale, opacity }}>
      <m.div className="size-full" {...(fadesIn ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: FADE_SECONDS } } : {})}>
        <m.div
          drag={isTop ? "x" : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={1} dragMomentum={false}
          onDrag={dragProps?.onDrag} onDragEnd={dragProps?.onDragEnd} onTap={dragProps?.onTap}
          style={isTop ? { x: dragProps.x, rotate: dragProps.rotate, opacity: dragProps.opacity } : undefined}
          aria-hidden={isTop ? undefined : true}
          className="size-full rounded-[22px] border-[6px] border-white bg-white shadow-[0_4px_0_var(--color-lift),0_6px_16px_rgba(59,47,58,0.22)]">
          <div className="relative size-full overflow-hidden rounded-[16px]">
            <Image src={photo.full} alt={isTop ? label : ""} fill unoptimized draggable={false}
              sizes="(max-width: 768px) 100vw, 400px" className="pointer-events-none object-cover"
              {...(isTop ? { priority: true } : restDepth <= 1 ? { loading: "eager" as const } : {})} />
          </div>
        </m.div>
      </m.div>
    </m.div>
  );
}
