import { redirect } from "next/navigation";

// Notification emails link to the old /settings address too, so keep it pointing at the real page.
export default function SettingsIndex(): never {
  redirect("/settings/notifications");
}
