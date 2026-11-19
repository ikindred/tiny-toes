import { requireBaby } from "@/lib/baby";
import { Card } from "@/components/ui";
import NotificationSettings from "@/components/NotificationSettings";
import { leadPresetIdFor, resolvePrefs } from "@/lib/notifications/prefs";

export default async function Settings() {
  const { supabase, user, baby } = await requireBaby();
  const { data } = await supabase.from("notification_prefs").select("*")
    .eq("user_id", user.id).eq("baby_id", baby.id).maybeSingle();
  const prefs = resolvePrefs(data);

  return (
    <div className="md:col-span-2">
      <Card title="Notifications" icon="bell" tone="blush">
        <p className="text-sm font-semibold leading-relaxed text-muted">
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
            },
            leadPresetId: leadPresetIdFor(prefs.appointmentLeadMinutes),
            missedDelayMinutes: prefs.missedMedDelayMinutes,
          }}
        />
      </Card>
    </div>
  );
}
