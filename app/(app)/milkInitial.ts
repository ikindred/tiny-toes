import { toLocalInput } from "@/lib/baby";
import type { MilkFormInitial, MilkLog } from "@/lib/milk";

/** Prefill values for the milk sheet when editing an existing note. */
export function milkInitial(log: MilkLog, urls: Record<string, string>): MilkFormInitial {
  return {
    id: log.id,
    type: log.milk_type,
    state: log.milk_state,
    location: log.milk_location,
    thawMethod: log.milk_thaw_method,
    time: toLocalInput(log.logged_at),
    note: log.note ?? "",
    photos: log.photo_paths.filter((p) => urls[p]).map((path) => ({ path, url: urls[path] })),
  };
}
