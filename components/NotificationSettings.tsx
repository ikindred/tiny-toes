"use client";
import { useId, useState } from "react";
import GuardedForm from "./GuardedForm";
import SubmitButton from "./SubmitButton";
import { useGuardedAction } from "./pending";
import { ghostBtn, inputCls } from "./ui";
import { saveNotificationPrefs, sendTestNotification } from "@/app/(app)/settings/actions";
import {
  LEAD_PRESETS, MISSED_DELAY_OPTIONS, NOTIFICATION_ROWS, type PrefFlag,
} from "@/lib/notifications/prefs";

export interface NotificationSettingsInitial {
  emailEnabled: boolean;
  flags: Record<PrefFlag, boolean>;
  leadPresetId: string;
  missedDelayMinutes: number;
}

const PAUSED_MESSAGE = "All notification emails are paused.";

/** Notification settings: a master switch, one row per kind (data-driven), two selects, Save and a test email. */
export default function NotificationSettings({ initial, email }: { initial: NotificationSettingsInitial; email: string }) {
  const [isEnabled, setIsEnabled] = useState(initial.emailEnabled);
  const [flags, setFlags] = useState(initial.flags);
  const [leadPresetId, setLeadPresetId] = useState(initial.leadPresetId);
  const [delay, setDelay] = useState(initial.missedDelayMinutes);
  const isPaused = !isEnabled;

  return (
    <div className="space-y-4">
      <GuardedForm action={saveNotificationPrefs} resetOnSuccess={false} className="space-y-3">
        {isEnabled && <input type="hidden" name="email_enabled" value="on" />}
        <input type="hidden" name="lead_preset" value={leadPresetId} />
        <input type="hidden" name="missed_delay" value={delay} />
        {NOTIFICATION_ROWS.map((row) => flags[row.flag] && <input key={row.field} type="hidden" name={row.field} value="on" />)}

        <SwitchRow title="Email notifications" description="The master switch for reminder emails." isOn={isEnabled} onChange={setIsEnabled} />
        {isPaused && <p role="status" className="rounded-2xl bg-butter px-3.5 py-2.5 text-[13px] font-bold text-[#6b4a00]">{PAUSED_MESSAGE}</p>}

        <div className={`space-y-3 ${isPaused ? "opacity-50" : ""}`}>
          {NOTIFICATION_ROWS.map((row) => (
            <div key={row.field} className="space-y-2">
              <SwitchRow title={row.title} description={row.description} isOn={flags[row.flag]} isDisabled={isPaused}
                onChange={(next) => setFlags((current) => ({ ...current, [row.flag]: next }))} />
              {row.field === "appointment_reminders" && (
                <SelectRow label="Remind me" value={leadPresetId} isDisabled={isPaused || !flags[row.flag]} onChange={setLeadPresetId}>
                  {LEAD_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </SelectRow>
              )}
              {row.field === "missed_med_alerts" && (
                <SelectRow label="Wait" value={String(delay)} isDisabled={isPaused || !flags[row.flag]} onChange={(v) => setDelay(Number(v))}>
                  {MISSED_DELAY_OPTIONS.map((m) => <option key={m} value={m}>{m} minutes after the dose is due</option>)}
                </SelectRow>
              )}
            </div>
          ))}
        </div>

        <p className="text-xs font-semibold text-muted">
          Invitation and sign-in emails always send, even when notifications are off.
        </p>
        <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
      </GuardedForm>

      <TestEmail email={email} />
    </div>
  );
}

function SwitchRow({ title, description, isOn, onChange, isDisabled = false }: {
  title: string; description: string; isOn: boolean; onChange: (next: boolean) => void; isDisabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 rounded-[20px] bg-[#fff9f5] py-1.5 pl-3.5 pr-2">
      <div className="min-w-0">
        <p id={`${id}-label`} className="text-sm font-extrabold">{title}</p>
        <p id={`${id}-desc`} className="text-[13px] font-semibold leading-snug text-muted">{description}</p>
      </div>
      <div className="flex flex-none items-center gap-1">
        <span aria-hidden="true" className="w-7 text-right text-xs font-extrabold text-muted">{isOn ? "On" : "Off"}</span>
        <button type="button" role="switch" aria-checked={isOn} aria-labelledby={`${id}-label`} aria-describedby={`${id}-desc`}
          disabled={isDisabled} onClick={() => onChange(!isOn)}
          className="inline-flex h-11 w-14 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry disabled:cursor-not-allowed">
          <span className={`relative h-7 w-12 rounded-full border-2 motion-safe:transition-colors ${isOn ? "border-berry bg-berry" : "border-edge bg-ground"}`}>
            <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow motion-safe:transition-transform ${isOn ? "translate-x-5" : ""}`} />
          </span>
        </button>
      </div>
    </div>
  );
}

function SelectRow({ label, value, onChange, isDisabled, children }: {
  label: string; value: string; onChange: (value: string) => void; isDisabled: boolean; children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 pl-3.5">
      <label htmlFor={id} className="w-16 flex-none text-xs font-bold text-muted">{label}</label>
      <select id={id} value={value} disabled={isDisabled} onChange={(e) => onChange(e.target.value)} className={`${inputCls} min-h-11 flex-1`}>
        {children}
      </select>
    </div>
  );
}

function TestEmail({ email }: { email: string }) {
  const { run, isPending, error } = useGuardedAction();
  const [notice, setNotice] = useState("");

  async function onClick() {
    setNotice("");
    const isOk = await run(() => sendTestNotification());
    if (isOk) setNotice(`Test email sent to ${email}.`);
  }

  return (
    <div className="space-y-2 border-t-2 border-edge pt-3">
      <button type="button" onClick={onClick} disabled={isPending} className={`${ghostBtn} disabled:opacity-60`}>
        {isPending ? "Sending…" : "Send test email"}
      </button>
      {notice && <p role="status" className="text-sm font-bold text-teal">{notice}</p>}
      {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
    </div>
  );
}
