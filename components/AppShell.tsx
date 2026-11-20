import type { ReactNode } from "react";
import NavBar from "./NavBar";
import { Icon } from "./icons";
import { ConfirmProvider } from "./ConfirmDialog";
import HeaderMenu from "./HeaderMenu";
import CopyButton from "./CopyButton";

/**
 * The page frame shared by every signed-in page: header (avatar, name, age, menu), the content grid, and the bottom nav.
 * The layout supplies the data; the overflow check renders the same frame with fixtures, so what it measures is what ships.
 */
export default function AppShell({ avatar, name, ageText, inviteCode, children }: {
  avatar: ReactNode; name: string; ageText: string; inviteCode: string; children: ReactNode;
}) {
  return (
    <ConfirmProvider>
      {/* Bottom padding = the floating nav's height (about 5.4rem) plus a little air, plus the device's safe area. */}
      <div className="min-h-dvh pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-10 lg:pl-64">
        <div className="mx-auto max-w-xl md:max-w-4xl xl:max-w-5xl">
          <header className="relative flex items-center justify-between gap-3 px-5 pb-3.5 pt-5 md:px-6 md:pt-8">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {avatar}
              <div className="min-w-0">
                <h1 className="line-clamp-2 break-words font-display text-2xl font-semibold leading-tight sm:text-3xl">{name}</h1>
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
                  <Icon name="heart" size={13} filled strokeWidth={1} className="flex-none text-[#f2799c]" />
                  {ageText}
                </p>
              </div>
            </div>
            {/* Desktop keeps the invite code here (the sidebar holds the links); below lg everything lives in the menu. */}
            <span className="hidden items-center gap-1 rounded-full border-2 border-dashed border-[#e9c77a] bg-butter py-0.5 pl-3 pr-0.5 text-xs font-bold text-[#6b4a00] lg:inline-flex">
              Invite code {inviteCode}
              <CopyButton text={inviteCode} label="Copy" ariaLabel="Copy invite code" className="border-transparent bg-white/60" />
            </span>
            <HeaderMenu inviteCode={inviteCode} />
            <Icon name="star" size={14} filled strokeWidth={1} className="pointer-events-none absolute left-1/2 top-3.5 text-[#f3c443]" />
          </header>
          {/* One column on phones (an explicit minmax(0,1fr) track, so a wide child can never stretch it past the screen),
              two on tablets and laptops; full-width items add md:col-span-2. Every child may shrink: min-w-0. */}
          <main className="grid grid-cols-1 gap-3.5 px-4 *:min-w-0 md:grid-cols-2 md:items-start md:gap-4 md:px-6">{children}</main>
        </div>
        <NavBar />
      </div>
    </ConfirmProvider>
  );
}
