import { requireBaby, signUrls, type Baby } from "@/lib/baby";
import BabyAvatar from "@/components/BabyAvatar";

/**
 * The header avatar with its photo. Signing the URL is a network call, so the layout renders this inside Suspense
 * (with the drawn avatar as the fallback) instead of making the whole page shell wait for it.
 */
export default async function HeaderAvatar({ baby }: { baby: Baby }) {
  const { supabase } = await requireBaby();
  // Private bucket: sign the photo on every request. A failed signing falls back to the drawn avatar.
  const avatarUrl = baby.avatar_path ? (await signUrls(supabase, [baby.avatar_path]))[baby.avatar_path] ?? null : null;
  return <BabyAvatar babyId={baby.id} babyName={baby.name} avatarUrl={avatarUrl} hasPhoto={Boolean(baby.avatar_path)} />;
}
