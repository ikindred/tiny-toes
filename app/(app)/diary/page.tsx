import Link from "next/link";
import { requireBaby, todayStr } from "@/lib/baby";
import { Details, Tag, chipCls, fmtDate, KINDS, type Kind } from "@/components/ui";
import { Icon } from "@/components/icons";
import EmptyNote from "@/components/EmptyNote";
import EntryForm from "@/components/EntryForm";
import PhotoStack from "@/components/PhotoStack";
import { STACK_MAX } from "@/lib/photo-stack";
import { signThumbnails } from "@/lib/photo-urls";

const THUMB_PX = 192;

export default async function Diary({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const { supabase, baby } = await requireBaby();
  let q = supabase.from("entries").select("id,kind,title,body,entry_date,resolved,photo_paths").eq("baby_id", baby.id)
    .order("entry_date", { ascending: false }).order("created_at", { ascending: false });
  if (kind && kind in KINDS) q = q.eq("kind", kind);
  const { data: entries } = await q;
  // Only the first few photos of each entry are needed for its stack, and only as small thumbnails.
  const urls = await signThumbnails(supabase, (entries ?? []).flatMap((e) => (e.photo_paths as string[]).slice(0, STACK_MAX)), THUMB_PX);

  return (
    <>
      <Details summary="New entry">
        <EntryForm babyId={baby.id} initial={{ id: "", kind: "moment", entry_date: todayStr(), title: "", body: "" }} />
      </Details>

      <div className="flex gap-2 overflow-x-auto pb-1 md:col-span-2">
        <Link href="/diary" className={chipCls(!kind)}>All</Link>
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <Link key={k} href={`/diary?kind=${k}`} className={chipCls(kind === k)}>{KINDS[k].label}s</Link>
        ))}
      </div>

      {(entries ?? []).map((e) => {
        const paths = e.photo_paths as string[];
        return (
          <Link key={e.id} href={`/diary/${e.id}`} aria-label={`Open ${e.title}`}
            className="flex min-h-11 items-center gap-3 rounded-[26px] border-2 border-edge bg-white px-4 py-3.5 shadow-[0_4px_0_var(--color-lift)] active:translate-y-px active:shadow-none">
            <span className="block min-w-0 flex-1 space-y-1">
              <span className="block break-words font-display text-lg font-semibold leading-snug">{e.title}</span>
              <span className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
                {fmtDate(e.entry_date)}
                <Tag kind={e.kind as Kind} />
                {e.kind === "concern" && e.resolved && <span className="font-bold text-teal">resolved</span>}
              </span>
              {e.body && <span className="line-clamp-2 block break-words text-[13px] font-semibold leading-snug text-muted">{e.body}</span>}
            </span>
            <PhotoStack urls={paths.slice(0, STACK_MAX).map((p) => urls[p])} seeds={paths.slice(0, STACK_MAX)} total={paths.length}
              label={`${paths.length} ${paths.length === 1 ? "photo" : "photos"}`} />
            <Icon name="chevron" size={20} className="flex-none text-muted" />
          </Link>
        );
      })}
      {!entries?.length && <EmptyNote>{kind ? "No entries of this type yet." : "No entries yet. Add the first memory!"}</EmptyNote>}
    </>
  );
}
