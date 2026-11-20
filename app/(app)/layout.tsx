import { Suspense } from "react";
import { requireBaby, ageLabel } from "@/lib/baby";
import AppShell from "@/components/AppShell";
import BabyAvatar from "@/components/BabyAvatar";
import HeaderAvatar from "./HeaderAvatar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Also the redirect guard: signed out goes to /login and no baby goes to onboarding, before anything streams.
  const { baby } = await requireBaby();
  return (
    <AppShell name={baby.name} ageText={ageLabel(baby.birth_date)} inviteCode={baby.invite_code}
      avatar={(
        <Suspense fallback={<BabyAvatar babyId={baby.id} babyName={baby.name} avatarUrl={null} hasPhoto={Boolean(baby.avatar_path)} />}>
          <HeaderAvatar baby={baby} />
        </Suspense>
      )}>
      {children}
    </AppShell>
  );
}
