import type { ReactNode } from "react";

/**
 * The one empty state: a short friendly line of plain text. A section with no data shows this instead of a card with
 * empty tiles, charts or zero-value stats.
 */
export default function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="px-1.5 py-2 text-sm font-semibold text-muted md:col-span-2">{children}</p>;
}
