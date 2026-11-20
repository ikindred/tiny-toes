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
  edit: <><path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  milk: <><path d="M6.5 4h11l-1.4 15.2a2 2 0 01-2 1.8h-4.2a2 2 0 01-2-1.8L6.5 4z" /><path d="M7.4 10h9.2" /></>,
  quick: <><rect x="4.5" y="3.5" width="15" height="17" rx="4" /><path d="M13 7.5l-3.5 5H13l-1.5 5 4.5-6.5h-3.5L13 7.5z" /></>,
  logout: <><path d="M9.5 4.5H7a2.5 2.5 0 00-2.5 2.5v10A2.5 2.5 0 007 19.5h2.5" /><path d="M14 8l4 4-4 4M18 12H9.5" /></>,
  eye: <><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  eyeOff: <><path d="M4 4l16 16" /><path d="M9.9 5.7A9.4 9.4 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 01-3 3.7M6.3 7.6A16 16 0 002.5 12S6 18.5 12 18.5c1.4 0 2.7-.3 3.8-.8" /><path d="M10 10a2.8 2.8 0 003.9 3.9" /></>,
  family: <><circle cx="9" cy="8.5" r="3" /><circle cx="17" cy="9.5" r="2.4" /><path d="M3.5 19c.5-3.2 2.7-5 5.5-5s5 1.8 5.5 5" /><path d="M15.2 14.3c.6-.2 1.2-.3 1.8-.3 2.2 0 3.6 1.4 4 4.2" /></>,
  trash: <><path d="M4.5 7h15M9.5 7V4.5h5V7" /><path d="M6.5 7l.8 12a1.5 1.5 0 001.5 1.4h6.4a1.5 1.5 0 001.5-1.4L17.5 7" /><path d="M10 11v5M14 11v5" /></>,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>,
  bell: <><path d="M6.5 16.5V11a5.5 5.5 0 0111 0v5.5l1.5 1.5H5l1.5-1.5z" /><path d="M10 20.5a2 2 0 004 0" /></>,
  diaper: <><path d="M4 6h16v4.5c0 4.3-3.4 7.5-8 7.5s-8-3.2-8-7.5V6z" /><path d="M4.5 10c2.3 1.6 4.8 2.2 7.5 2.2s5.2-.6 7.5-2.2" /><path d="M9 6V4.5M15 6V4.5" /></>,
  fridge: <><rect x="6" y="3" width="12" height="18" rx="3" /><path d="M6 10.5h12M9.5 6.5V8M9.5 13v2.5" /></>,
  flame: <path d="M12 3c.5 3-3.5 5-3.5 9a3.5 3.5 0 007 0c0-1.5-.8-2.6-1.6-3.6.2 1.4-.6 2.2-1.4 2.2.5-2.7-.3-5-.5-7.6z" />,
  filter: <path d="M4 5.5h16l-6.2 7.2v5.6l-3.6 2v-7.6L4 5.5z" />,
  chevron: <path d="M9.5 6l6 6-6 6" />,
  menu: <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />,
  chart: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><path d="M8 16v-3M12 16V8M16 16v-5" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" />,
  undo: <><path d="M9 7L4.5 11.5 9 16" /><path d="M5 11.5h8.5a5 5 0 010 10H11" transform="translate(0 -3)" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></>,
  snow: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.8L12 7l2.5-2.2M9.5 19.2L12 17l2.5 2.2" />,
  drop: <path d="M12 3.5s6 6.2 6 10.5a6 6 0 01-12 0c0-4.3 6-10.5 6-10.5z" />,
  poop: <><path d="M6.5 20h11a2.5 2.5 0 000-5h-11a2.5 2.5 0 000 5z" /><path d="M8.5 15a2.2 2.2 0 012.2-4h2.6a2.2 2.2 0 012.2 4" /><path d="M10.5 11c0-2 1.5-2.5 2-4 .3-1 .2-2-.5-3 2 .3 3.5 2 3.5 4" /></>,
  bottle: <><path d="M10.5 3h3v2.5h-3z" /><path d="M9 7.5h6A1.5 1.5 0 0116.5 9v10a2 2 0 01-2 2h-5a2 2 0 01-2-2V9A1.5 1.5 0 019 7.5z" /><path d="M9.5 13h3M9.5 16.5h3" /></>,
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
