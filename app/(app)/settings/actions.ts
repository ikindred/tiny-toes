"use server";
import { revalidatePath } from "next/cache";
import { requireBabyFresh as requireBaby } from "@/lib/baby";
import { runAction, type ActionResult } from "@/lib/action-result";
import { parsePrefsForm } from "@/lib/notifications/prefs";
import { sendEmail } from "@/lib/email";
import { renderEmail } from "@/lib/email-template";
import { getAppUrl } from "@/lib/app-url";
import { createAdminClient } from "@/lib/supabase/admin";

const MINUTE_MS = 60_000;

/** Saves the signed-in member's own notification preferences (RLS limits the row to them). */
export async function saveNotificationPrefs(f: FormData): Promise<ActionResult> {
  const { supabase, user, baby } = await requireBaby();
  return runAction(async () => {
    const update = parsePrefsForm((name) => {
      const value = f.get(name);
      return typeof value === "string" ? value : null;
    });
    const { data, error } = await supabase.from("notification_prefs")
      .upsert({ user_id: user.id, baby_id: baby.id, ...update }, { onConflict: "user_id,baby_id" })
      .select("user_id");
    if (error || !data?.length) throw new Error("Couldn't save your settings. Please try again.");
    revalidatePath("/settings/notifications");
  });
}

/** Sends a sample email to the signed-in member, at most once per minute. Sent even when notifications are paused. */
export async function sendTestNotification(): Promise<ActionResult> {
  const { user } = await requireBaby();
  return runAction(async () => {
    const to = user.email;
    if (!to) throw new Error("Your account has no email address.");

    // The log's unique key doubles as a throttle: one test row per member per minute.
    const minute = new Date(Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS).toISOString();
    const { data, error } = await createAdminClient().from("notification_log")
      .upsert({ user_id: user.id, kind: "test", ref_id: user.id, scheduled_for: minute },
        { onConflict: "user_id,kind,ref_id,scheduled_for", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error("Couldn't send the test email. Please try again.");
    if (!data?.length) throw new Error("A test email was just sent. Please wait a minute and try again.");

    const appUrl = await getAppUrl();
    const { html, text } = renderEmail({
      title: "Notifications are working",
      preheader: "This is a test notification email.",
      paragraphs: ["This is a test email from Tiny Toes. Reminders for appointments and medications will look like this."],
      ctaLabel: "Open Tiny Toes", ctaUrl: `${appUrl}/`,
      footerLink: { label: "Manage notifications", url: `${appUrl}/settings/notifications` },
    });
    const result = await sendEmail({ to, subject: "Tiny Toes test notification", html, text });
    if (!result.ok) throw new Error(result.error);
  });
}
