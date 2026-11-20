// What the Analytics tabs show when data is thin: a card appears only when its metric has data, and a tab with nothing
// at all shows one friendly note instead of a page of zero cards.
import type { FeedingStats, MilkStats, Overview, SleepTab } from "./analytics.ts";

export const NO_DATA_MESSAGE = "No data for this period yet.";

export interface OverviewVisibility { pee: boolean; poop: boolean; feeds: boolean; diaperChanges: boolean; sleep: boolean; isEmpty: boolean }

export function overviewVisibility(o: Overview): OverviewVisibility {
  const v = {
    pee: o.pee.total > 0, poop: o.poop.total > 0, feeds: o.feeds.total > 0,
    diaperChanges: o.diaperChanges.total > 0, sleep: o.sleep.totalMinutes > 0,
  };
  return { ...v, isEmpty: !Object.values(v).some(Boolean) };
}

export interface FeedingVisibility {
  feeds: boolean; gap: boolean; linked: boolean; pumped: boolean; milkOutcomes: boolean; isEmpty: boolean;
}

export function feedingVisibility(f: FeedingStats, m: MilkStats): FeedingVisibility {
  const v = {
    feeds: f.feeds.total > 0,
    gap: f.averageGapMinutes !== null,
    linked: f.feeds.total > 0,
    pumped: m.pumped.total > 0,
    milkOutcomes: m.finished + m.leftover + m.discarded + m.firstUseCount > 0,
  };
  return { ...v, isEmpty: !Object.values(v).some(Boolean) };
}

export const sleepVisibility = (s: SleepTab): { isEmpty: boolean } => ({ isEmpty: !s.hasData });
