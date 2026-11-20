import { stackLayout } from "@/lib/photo-stack";
import { stackTransform } from "@/lib/stack-transform";

/**
 * Up to three small prints loosely stacked on a diary card, with a "+N" badge when there are more. Each print's tilt
 * and offset are seeded from its photo (`seeds`, the storage paths), so the pile looks random per entry but is identical
 * on every render and matches the entry's own deck. The images load lazily and at this small size.
 */
export default function PhotoStack({ urls, seeds, total, label }: { urls: string[]; seeds: string[]; total: number; label: string }) {
  const layout = stackLayout(total);
  if (!layout.items.length) return null;
  return (
    <span role="img" aria-label={label} className="relative block size-24 flex-none">
      {layout.items.map((item) => {
        const pose = stackTransform(seeds[item.index] ?? String(item.index), item.index);
        return (
          <span key={item.index} className="absolute inset-1.5 rounded-xl border-[3px] border-white bg-white shadow-[0_3px_0_var(--color-lift),0_1px_6px_rgba(59,47,58,0.18)]"
            style={{ transform: `translate(${pose.x}px, ${pose.y}px) rotate(${pose.rotate}deg) scale(${pose.scale})`, zIndex: item.z, opacity: pose.opacity }}>
            {urls[item.index] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[item.index]} alt="" loading="lazy" decoding="async" width={96} height={96} className="size-full rounded-[7px] object-cover" />
            )}
          </span>
        );
      })}
      {layout.badge && (
        <span className="absolute -bottom-1 -right-1 z-10 rounded-full bg-berry px-2 py-0.5 text-xs font-extrabold text-white shadow-[0_2px_0_#8f1f4c]">{layout.badge}</span>
      )}
    </span>
  );
}
