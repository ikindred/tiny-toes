import type { ReactNode } from "react";

const PATHS: Record<string, ReactNode> = {
  home: <><path d="M3.5 11L12 3.5 20.5 11" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5h4v5" /></>,
  diary: <><path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3V4z" /><path d="M9 9h6M9 12.5h4" /></>,
  growth: <path d="M4 20V10M10 20V5M16 20v-7M22 20H2" />,
  health: <><rect x="4" y="4" width="16" height="16" rx="6" /><path d="M12 8.5v7M8.5 12h7" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15" rx="5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  photo: <><rect x="3.5" y="5" width="17" height="14" rx="4" /><circle cx="9" cy="10.5" r="1.6" /><path d="M4 17l5-4 4 3 3-2 4 3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  clip: <path d="M20 11l-8 8a5 5 0 01-7-7l8-8a3.5 3.5 0 015 5l-8 8a2 2 0 01-3-3l7-7" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  pill: <><rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)" /><path d="M9.2 7.7l5.6 8.6" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  ruler: <><path d="M4 20V4M4 20h16" /><path d="M8 16l4-5 3 3 5-6" /></>,
  star: <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />,
  dot: <circle cx="12" cy="12" r="8" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name, size = 22, strokeWidth = 2, filled = false, className,
}: { name: IconName; size?: number; strokeWidth?: number; filled?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      {PATHS[name]}
    </svg>
  );
}

/** Original cartoon baby face used as the profile avatar. */
export function Avatar({ size = 56 }: { size?: number }) {
  return (
    <svg role="img" aria-label="Baby avatar" width={size} height={size} viewBox="0 0 56 56">
      <circle cx="28" cy="28" r="26" fill="#FFD9C7" stroke="#FFFFFF" strokeWidth="3" />
      <path d="M23 8c3-3 9-3 11 1-3 0-5 1-6 3-1-3-3-4-5-4z" fill="#8A5A44" />
      <circle cx="20.5" cy="29" r="2.2" fill="#3B2F3A" /><circle cx="35.5" cy="29" r="2.2" fill="#3B2F3A" />
      <circle cx="15" cy="35" r="3.6" fill="#FF9DB3" opacity="0.75" /><circle cx="41" cy="35" r="3.6" fill="#FF9DB3" opacity="0.75" />
      <path d="M23.5 36c2.5 3.4 6.5 3.4 9 0" fill="none" stroke="#3B2F3A" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
