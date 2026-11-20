// Signed URLs for diary photo thumbnails. The list and the grid ask for small images through Supabase's image
// transformation; if that isn't available on the project's plan, it falls back to the normal signed URLs (the page
// still loads them lazily). The check runs once per server process.
import { signUrls } from "./baby";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const BUCKET = "baby-media";
const URL_TTL_SECONDS = 3600;
const PROBE_TIMEOUT_MS = 4000;

let transformsAvailable: boolean | null = null;

async function probe(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}

/** path -> URL of a `size` px square cover thumbnail (or the full-size signed URL when transformations aren't available). */
export async function signThumbnails(supabase: Supabase, paths: string[], size: number): Promise<Record<string, string>> {
  if (!paths.length) return {};
  if (transformsAvailable !== false) {
    const signed = await Promise.all(paths.map(async (path) => {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, URL_TTL_SECONDS, {
        transform: { width: size, height: size, resize: "cover" },
      });
      return [path, data?.signedUrl] as const;
    }));
    const urls = Object.fromEntries(signed.filter((entry): entry is readonly [string, string] => Boolean(entry[1])));
    const first = Object.values(urls)[0];
    if (transformsAvailable === null && first) transformsAvailable = await probe(first);
    if (transformsAvailable) return urls;
  }
  return signUrls(supabase, paths);
}
