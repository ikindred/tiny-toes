"use client";
import { useNow } from "./useNow";

export interface LastLoggedItem {
  kind: string;
  label: string;
  /** UTC ISO timestamp of the latest log, or null if none yet */
  at: string | null;
  /** Pre-formatted wall-clock time in the app timezone */
  timeLabel: string | null;
}

function timeAgo(from: number, now: number): string {
  const mins = Math.max(0, Math.floor((now - from) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m ago`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h ago`;
}

export default function LastLogged({ items }: { items: LastLoggedItem[] }) {
  const now = useNow();
  return (
    <ul className="space-y-1 text-[13px] font-bold">
      {items.map((it) => (
        <li key={it.kind} className="flex flex-wrap items-baseline gap-x-1.5">
          <span>Last {it.label}:</span>
          {it.at && it.timeLabel ? (
            <span className="font-semibold text-muted">
              {now !== null && `${timeAgo(new Date(it.at).getTime(), now)} `}({it.timeLabel})
            </span>
          ) : <span className="font-semibold text-muted">none yet</span>}
        </li>
      ))}
    </ul>
  );
}
