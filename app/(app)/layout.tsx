import Link from "next/link";
import { Suspense } from "react";
import { requireBaby, ageLabel } from "@/lib/baby";
import NavBar from "@/components/NavBar";
import { Icon } from "@/components/icons";
import BabyAvatar from "@/components/BabyAvatar";
import HeaderAvatar from "./HeaderAvatar";
import LinkSpinner from "@/components/LinkSpinner";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import SignOutButton from "@/components/SignOutButton";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Also the redirect guard: signed out goes to /login and no baby goes to onboarding, before anything streams.
  const { baby } = await requireBaby();
  return (
    <ConfirmProvider>
    <div className="min-h-dvh pb-28 lg:pb-10 lg:pl-64">
      <div className="mx-auto max-w-xl md:max-w-4xl xl:max-w-5xl">
        {/* Phones: name row, then invite code + sign out on their own row so a long name has room. */}
        <header className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pb-3.5 pt-5 md:px-6 md:pt-8">
          <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-0">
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
          <div className="flex flex-none basis-full items-center justify-between gap-1 sm:basis-auto sm:flex-col sm:items-end">
            <span className="rounded-full border-2 border-dashed border-[#e9c77a] bg-butter px-3 py-1.5 text-xs font-bold text-[#6b4a00]">
              Invite code {baby.invite_code}
            </span>
            <div className="flex flex-wrap items-center gap-1 lg:hidden">
              <Link href="/analytics" className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-muted underline">Analytics<LinkSpinner /></Link>
              <Link href="/family" className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-muted underline">Family<LinkSpinner /></Link>
              <Link href="/settings/notifications" className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-muted underline">Notifications<LinkSpinner /></Link>
              <SignOutButton variant="link" />
            </div>
          </div>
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
