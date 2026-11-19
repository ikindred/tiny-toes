import { Icon, type IconName } from "./icons";

const BAR = "rounded-full bg-edge motion-safe:animate-pulse";

/**
 * A card-shaped placeholder that matches components/ui Card (same radius, border, shadow and header), so the page
 * doesn't jump when the real card streams in. Decorative: the route's real content replaces it.
 */
export function CardSkeleton({ icon = "heart", rows = 2, wide = false }: { icon?: IconName; rows?: number; wide?: boolean }) {
  return (
    <section aria-hidden="true"
      className={`space-y-3 rounded-[26px] border-2 border-edge bg-white px-4 pb-4 pt-3.5 shadow-[0_4px_0_var(--color-lift)] ${wide ? "md:col-span-2" : ""}`}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-blush text-berry-ink">
          <Icon name={icon} size={20} />
        </span>
        <span className={`${BAR} h-4 w-32`} />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className={`${BAR} block h-11 w-full rounded-[20px]`} />
      ))}
    </section>
  );
}

/** Announces the loading state once for assistive tech; the card placeholders themselves are hidden from it. */
export function LoadingStatus({ children }: { children: React.ReactNode }) {
  return (
    <>
      <p role="status" className="sr-only">Loading</p>
      {children}
    </>
  );
}
