"use client";
import { useSyncExternalStore } from "react";

const TICK_MS = 10_000;

// Date.now() only runs inside these store callbacks, never during render (react-hooks/purity).
const subscribe = (onTick: () => void) => {
  const id = setInterval(onTick, TICK_MS);
  return () => clearInterval(id);
};
// Bucketed so the snapshot is stable between ticks.
const getSnapshot = (): number | null => Math.floor(Date.now() / TICK_MS) * TICK_MS;
const getServerSnapshot = (): number | null => null;

/** Current time in ms, refreshed every 10s; null during server render and hydration. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
