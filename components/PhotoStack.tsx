import { stackLayout } from "@/lib/photo-stack";

/**
 * Up to three small prints loosely stacked (the top one clear, the others peeking out behind it), with a "+N" badge
 * when there are more. `urls` are thumbnails of the first photos; the images load lazily and at this small size.
 */
export default function PhotoStack({ urls, total, label }: { urls: string[]; total: number; label: string }) {
  const layout = stackLayout(total);
  if (!layout.items.length) return null;
  return (
    <span role="img" aria-label={label} className="relative block size-24 flex-none">
      {layout.items.map((item) => (
        <span key={item.index} className="absolute inset-1.5 rounded-xl border-2 border-white bg-white shadow-[0_3px_0_var(--color-lift),0_1px_6px_rgba(59,47,58,0.18)]"
          style={{ transform: `translate(${item.x}px, ${item.y}px) rotate(${item.rotate}deg)`, zIndex: item.z }}>
          {urls[item.index] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urls[item.index]} alt="" loading="lazy" decoding="async" width={96} height={96} className="size-full rounded-[8px] object-cover" />
          )}
        </span>
      ))}
      {layout.badge && (
        <span className="absolute -bottom-1 -right-1 z-10 rounded-full bg-berry px-2 py-0.5 text-xs font-extrabold text-white shadow-[0_2px_0_#8f1f4c]">{layout.badge}</span>
      )}
    </span>
  );
}
