import { requireBaby } from "@/lib/baby";
import NotificationSettings from "@/components/NotificationSettings";
import { leadPresetIdFor, resolvePrefs } from "@/lib/notifications/prefs";

export default async function Settings() {
  const { supabase, user, baby } = await requireBaby();
  const { data } = await supabase.from("notification_prefs").select("*")
    .eq("user_id", user.id).eq("baby_id", baby.id).maybeSingle();
  const prefs = resolvePrefs(data);

  return (
    <div className="space-y-3.5 md:col-span-2">
      <p className="px-1 text-sm font-semibold leading-relaxed text-muted">
        Choose which emails you get about {baby.name}. These settings are just for you; each parent sets their own.
      </p>
      <NotificationSettings
        email={user.email ?? "your email"}
        initial={{
          emailEnabled: prefs.emailEnabled,
          flags: {
            appointmentReminders: prefs.appointmentReminders,
            medicationReminders: prefs.medicationReminders,
            missedMedAlerts: prefs.missedMedAlerts,
            birthdayMonthly: prefs.birthdayMonthly,
            birthdayYearly: prefs.birthdayYearly,
            milkExpiring: prefs.milkExpiring,
          },
          leadPresetId: leadPresetIdFor(prefs.appointmentLeadMinutes),
          missedDelayMinutes: prefs.missedMedDelayMinutes,
        }}
      />
    </div>
  );
}
