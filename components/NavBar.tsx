"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { APP_NAME } from "@/lib/brand";
import SignOutButton from "./SignOutButton";
import Spinner from "./Spinner";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Today", icon: "home" },
  { href: "/quick", label: "Quick notes", icon: "quick" },
  { href: "/diary", label: "Diary", icon: "diary" },
  { href: "/growth", label: "Growth", icon: "growth" },
  { href: "/health", label: "Health", icon: "health" },
  { href: "/calendar", label: "Calendar", icon: "cal" },
];

/** The tab icon, swapped for a spinner the moment its link is tapped (it must render inside the <Link>). */
function NavIcon({ name }: { name: IconName }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size={22} /> : <Icon name={name} />;
}

// Links use Next's default prefetch ("auto"): in production a dynamic route is prefetched down to its loading.tsx
// skeleton, so a tap shows the page frame at once. prefetch={true} would pull every tab's full data on each load.
/** Mobile + tablet: floating bottom pill bar. Laptop (lg+): fixed left sidebar. */
export default function NavBar() {
  const path = usePathname();
  const isOn = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 px-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] lg:hidden">
        {/* Six tabs don't fit at 360px with labels: below md only the active tab shows its label (inactive
            ones keep it for screen readers) and is wider; from md up every tab shows its label. */}
        <ul className="mx-auto flex max-w-xl gap-0.5 rounded-[30px] border-2 border-edge bg-white p-1.5 shadow-[0_4px_0_var(--color-lift)] md:gap-1">
          {TABS.map((t) => {
            const on = isOn(t.href);
            return (
              <li key={t.href} className={on ? "min-w-[4.5rem] flex-[2] basis-0 md:min-w-0 md:flex-1" : "min-w-11 flex-1 basis-0"}>
                <Link href={t.href} aria-current={on ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[22px] px-1 text-[11px] ${
                    on ? "bg-blush font-bold text-berry-ink" : "font-semibold text-muted"}`}>
                  <NavIcon name={t.icon} />
                  <span className={on ? undefined : "sr-only md:not-sr-only"}>{t.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <aside className="fixed inset-y-0 left-0 z-10 hidden w-64 flex-col gap-6 border-r-2 border-edge bg-white px-4 py-6 lg:flex">
        <p className="flex items-center gap-2 px-3 font-display text-2xl font-semibold text-berry-ink">
          <Icon name="heart" size={22} filled strokeWidth={1} className="text-[#f2799c]" />
          {APP_NAME}
        </p>
        <nav aria-label="Main">
          <ul className="space-y-1.5">
            {TABS.map((t) => {
              const on = isOn(t.href);
              return (
                <li key={t.href}>
                  <Link href={t.href} aria-current={on ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] ${
                      on ? "bg-blush font-extrabold text-berry-ink" : "font-bold text-muted hover:bg-ground"}`}>
                    <NavIcon name={t.icon} />
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-auto space-y-1.5">
          <Link href="/family" aria-current={isOn("/family") ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] ${
              isOn("/family") ? "bg-blush font-extrabold text-berry-ink" : "font-bold text-muted hover:bg-ground"}`}>
            <NavIcon name="family" />
            Family
          </Link>
          <Link href="/analytics" aria-current={isOn("/analytics") ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] ${
              isOn("/analytics") ? "bg-blush font-extrabold text-berry-ink" : "font-bold text-muted hover:bg-ground"}`}>
            <NavIcon name="chart" />
            Analytics
          </Link>
          <Link href="/settings/notifications" aria-current={isOn("/settings/notifications") ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] ${
              isOn("/settings/notifications") ? "bg-blush font-extrabold text-berry-ink" : "font-bold text-muted hover:bg-ground"}`}>
            <NavIcon name="bell" />
            Notifications
          </Link>
        </div>
        {/* Below a divider, apart from the navigation links, so it can't be hit by accident while moving around. */}
        <div className="border-t-2 border-edge pt-4">
          <SignOutButton variant="outline" />
        </div>
      </aside>
    </>
  );
}
