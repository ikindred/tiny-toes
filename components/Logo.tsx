import Image from "next/image";

/**
 * The Tiny Toes badge (app/icon.svg, the same artwork as the favicon and app icon). Decorative by default,
 * since the app name is written next to it on every screen that uses it; pass `alt` where it stands alone.
 */
export default function Logo({ size = 56, alt = "" }: { size?: number; alt?: string }) {
  return <Image src="/icon.svg" alt={alt} width={size} height={size} unoptimized priority className="flex-none" />;
}
