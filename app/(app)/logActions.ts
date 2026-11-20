"use server";
import { revalidatePath } from "next/cache";
import { requireBabyFresh as requireBaby, TZ_OFFSET } from "@/lib/baby";
import { runAction, type ActionResult } from "@/lib/action-result";
import { isOwnPath } from "@/lib/photos";
import { parseFeedMilkForm } from "@/lib/feed-milk";
import { saveFeedMilk } from "@/lib/feed-milk-server";
import { localInputToDate } from "@/lib/sleep";
import { planQuickLogCreate, type CreateKind } from "@/lib/quick-log-form";

const field = (f: FormData, name: string): string | null => {
  const value = f.get(name);
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

const pathList = (f: FormData): string[] => {
  try {
    const value = JSON.parse(field(f, "photos") ?? "[]");
    return Array.isArray(value) ? value.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
};

/**
 * One create for every one-tap kind. Everything is validated first (kind, time not in the future, this baby's photo
 * paths); a feed that also picked milk is saved with its milk step, and if that step is refused the new feed is
 * removed again, so a failed Save leaves nothing behind.
 */
async function createLog(kind: CreateKind, f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const { row, at } = planQuickLogCreate({
      kind, loggedAtLocal: field(f, "logged_at"), note: field(f, "note"), isDiaperChanged: field(f, "diaper_changed") === "1",
      photoPaths: pathList(f).filter((p) => isOwnPath(baby.id, p)), now: new Date(), utcOffset: TZ_OFFSET,
    });
    const milk = kind === "feed" ? parseFeedMilkForm((name) => field(f, name)) : { mode: "untouched" as const };

    const { data, error } = await supabase.from("quick_logs").insert({ baby_id: baby.id, ...row }).select("id").single();
    if (error) throw new Error(error.message);

    if (milk.mode !== "untouched") {
      try {
        await saveFeedMilk(supabase, data.id, milk, at, (local) => localInputToDate(local, TZ_OFFSET));
      } catch (e) {
        await supabase.from("quick_logs").delete().eq("id", data.id);
        throw e;
      }
    }
    revalidatePath("/");
    revalidatePath("/quick");
  });
}

export async function createPee(f: FormData): Promise<ActionResult> { return createLog("pee", f); }
export async function createPoop(f: FormData): Promise<ActionResult> { return createLog("poop", f); }
export async function createFeed(f: FormData): Promise<ActionResult> { return createLog("feed", f); }
