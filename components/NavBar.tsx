"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { APP_NAME } from "@/lib/brand";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Today", icon: "home" },
  { href: "/diary", label: "Diary", icon: "diary" },
  { href: "/growth", label: "Growth", icon: "growth" },
  { href: "/health", label: "Health", icon: "health" },
  { href: "/calendar", label: "Calendar", icon: "cal" },
];

/** Mobile + tablet: floating bottom pill bar. Laptop (lg+): fixed left sidebar. */
export default function NavBar() {
  const path = usePathname();
  const isOn = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 px-3.5 pb-3.5 lg:hidden">
        <ul className="mx-auto flex max-w-xl gap-1 rounded-[30px] border-2 border-edge bg-white p-1.5 shadow-[0_4px_0_var(--color-lift)]">
          {TABS.map((t) => {
            const on = isOn(t.href);
            return (
              <li key={t.href} className="flex-1">
                <Link href={t.href} aria-current={on ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[22px] text-[11px] ${
                    on ? "bg-blush font-bold text-berry-ink" : "font-semibold text-muted"}`}>
                  <Icon name={t.icon} />
                  {t.label}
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
                    <Icon name={t.icon} />
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <form action="/auth/signout" method="post" className="mt-auto px-3">
          <button className="min-h-11 text-sm font-semibold text-muted underline">Sign out</button>
        </form>
      </aside>
    </>
  );
}
