"use client";
import { useNow } from "./useNow";
import { formatSleepDuration } from "@/lib/sleep";

/** "1h 20m" for a finished session; for one still open it ticks, counting up to now. */
export default function SleepDuration({ startedAt, endedAt }: { startedAt: string; endedAt: string | null }) {
  const now = useNow();
  const end = endedAt ? new Date(endedAt).getTime() : now;
  if (end === null) return <span>…</span>;
  return <span>{formatSleepDuration(end - new Date(startedAt).getTime())}</span>;
}
