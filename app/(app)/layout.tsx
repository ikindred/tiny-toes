import { Suspense } from "react";
import { requireBaby, ageLabel } from "@/lib/baby";
import NavBar from "@/components/NavBar";
import { Icon } from "@/components/icons";
import BabyAvatar from "@/components/BabyAvatar";
import HeaderAvatar from "./HeaderAvatar";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import HeaderMenu from "@/components/HeaderMenu";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Also the redirect guard: signed out goes to /login and no baby goes to onboarding, before anything streams.
  const { baby } = await requireBaby();
  return (
    <ConfirmProvider>
    <div className="min-h-dvh pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-10 lg:pl-64">
      <div className="mx-auto max-w-xl md:max-w-4xl xl:max-w-5xl">
        <header className="relative flex items-center justify-between gap-3 px-5 pb-3.5 pt-5 md:px-6 md:pt-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Suspense fallback={<BabyAvatar babyId={baby.id} babyName={baby.name} avatarUrl={null} hasPhoto={Boolean(baby.avatar_path)} />}>
              <HeaderAvatar baby={baby} />
            </Suspense>
            <div className="min-w-0">
              <h1 className="line-clamp-2 break-words font-display text-2xl font-semibold leading-tight sm:text-3xl">{baby.name}</h1>
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
                <Icon name="heart" size={13} filled strokeWidth={1} className="flex-none text-[#f2799c]" />
                {ageLabel(baby.birth_date)}
              </p>
            </div>
          </div>
          {/* Desktop keeps the invite code here (the sidebar holds the links); below lg everything lives in the menu. */}
          <span className="hidden rounded-full border-2 border-dashed border-[#e9c77a] bg-butter px-3 py-1.5 text-xs font-bold text-[#6b4a00] lg:inline-flex">
            Invite code {baby.invite_code}
          </span>
          <HeaderMenu inviteCode={baby.invite_code} />
          <Icon name="star" size={14} filled strokeWidth={1} className="pointer-events-none absolute left-1/2 top-3.5 text-[#f3c443]" />
        </header>
        {/* 1 column on phones, 2 on tablets/laptops; full-width items add md:col-span-2 */}
        <main className="grid gap-3.5 px-4 md:grid-cols-2 md:items-start md:gap-4 md:px-6">{children}</main>
      </div>
      <NavBar />
    </div>
    </ConfirmProvider>
  );
}
