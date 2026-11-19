import { requireBaby, ageLabel } from "@/lib/baby";
import NavBar from "@/components/NavBar";
import { Avatar, Icon } from "@/components/icons";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { baby } = await requireBaby();
  return (
    <div className="min-h-dvh pb-28 lg:pb-10 lg:pl-64">
      <div className="mx-auto max-w-xl md:max-w-4xl xl:max-w-5xl">
        <header className="relative flex items-center justify-between px-5 pb-3.5 pt-5 md:px-6 md:pt-8">
          <div className="flex items-center gap-3">
            <Avatar />
            <div>
              <h1 className="font-display text-3xl font-semibold leading-tight">{baby.name}</h1>
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
                <Icon name="heart" size={13} filled strokeWidth={1} className="text-[#f2799c]" />
                {ageLabel(baby.birth_date)}
              </p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="rounded-full border-2 border-dashed border-[#e9c77a] bg-butter px-3 py-1.5 text-xs font-bold text-[#6b4a00]">
              Invite code {baby.invite_code}
            </span>
            <form action="/auth/signout" method="post" className="lg:hidden">
              <button className="px-1 py-1 text-xs font-semibold text-muted underline">Sign out</button>
            </form>
          </div>
          <Icon name="star" size={14} filled strokeWidth={1} className="pointer-events-none absolute left-1/2 top-3.5 text-[#f3c443]" />
        </header>
        {/* 1 column on phones, 2 on tablets/laptops; full-width items add md:col-span-2 */}
        <main className="grid gap-3.5 px-4 md:grid-cols-2 md:items-start md:gap-4 md:px-6">{children}</main>
      </div>
      <NavBar />
    </div>
  );
}
