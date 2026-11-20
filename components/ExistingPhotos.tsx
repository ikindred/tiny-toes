"use client";
import { useState } from "react";
import { Icon } from "./icons";

const TILT = ["-rotate-[2.5deg]", "rotate-2", "rotate-[1.5deg]", "-rotate-2"];

export interface ExistingPhoto { path: string; url: string }

/** Polaroid thumbnails of already-saved photos with a remove toggle; removed paths go in a hidden input. */
export default function ExistingPhotos({ photos, name, onChange }: { photos: ExistingPhoto[]; name: string; onChange?: (removed: string[]) => void }) {
  const [removed, setRemoved] = useState<string[]>([]);
  if (!photos.length) return <input type="hidden" name={name} value="[]" />;

  const toggle = (path: string) => {
    const next = removed.includes(path) ? removed.filter((x) => x !== path) : [...removed, path];
    setRemoved(next);
    onChange?.(next);
  };

  return (
    <div className="space-y-2">
      <span className="text-xs font-bold text-muted">Current photos</span>
      <div className="grid grid-cols-2 gap-3 px-1.5 pt-1 md:grid-cols-3">
        {photos.map((p, i) => {
          const isRemoved = removed.includes(p.path);
          return (
            <div key={p.path} className={`relative rounded-2xl border-2 border-edge bg-white p-1.5 pb-4 shadow-[0_3px_0_var(--color-lift)] ${TILT[i % 4]}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" className={`aspect-square w-full rounded-[10px] object-cover ${isRemoved ? "opacity-30 grayscale" : ""}`} />
              <button type="button" onClick={() => toggle(p.path)} aria-pressed={isRemoved}
                aria-label={isRemoved ? "Keep this photo" : "Remove this photo"}
                className={`absolute -right-2 -top-2 inline-flex size-11 items-center justify-center rounded-full border-2 shadow-[0_3px_0_var(--color-lift)] ${
                  isRemoved ? "border-berry bg-berry text-white" : "border-edge bg-white text-muted"
                }`}>
                <Icon name={isRemoved ? "check" : "x"} size={18} strokeWidth={2.6} />
              </button>
              {isRemoved && <span className="absolute inset-x-0 bottom-0.5 text-center text-[11px] font-bold text-berry-ink">will be removed</span>}
            </div>
          );
        })}
      </div>
      <input type="hidden" name={name} value={JSON.stringify(removed)} />
    </div>
  );
}
