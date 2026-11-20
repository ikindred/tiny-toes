import Link from "next/link";
import { notFound } from "next/navigation";
import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import EntryGallery from "@/components/EntryGallery";
import EntryDelete from "@/components/EntryDelete";
import { Icon } from "@/components/icons";
import { Tag, fmtDate, ghostBtn, type Kind } from "@/components/ui";
import { requireBaby, signUrls } from "@/lib/baby";
import { signThumbnails } from "@/lib/photo-urls";
import { toggleResolved } from "../../actions";

const GRID_THUMB_PX = 480;

/** One diary entry: its text, all its photos (a grid on desktop, a swipe carousel on phones), Edit, and Delete behind a confirm. */
export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireBaby();
  const { data: entry } = await supabase.from("entries").select("*").eq("id", id).maybeSingle();
  if (!entry) notFound();

  const paths = (entry.photo_paths ?? []) as string[];
  const [full, thumbs] = await Promise.all([signUrls(supabase, paths), signThumbnails(supabase, paths, GRID_THUMB_PX)]);
  const photos = paths.filter((p) => full[p]).map((p) => ({ id: p, full: full[p], thumb: thumbs[p] ?? full[p] }));

  return (
    <div className="space-y-4 md:col-span-2">
      <Link href="/diary" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-muted">
        <Icon name="chevron" size={18} className="rotate-180" />Diary
      </Link>

      <article className="space-y-4 rounded-[26px] border-2 border-edge bg-white px-4 pb-5 pt-4 shadow-[0_4px_0_var(--color-lift)]">
        <header className="space-y-1.5">
          <h1 className="break-words font-display text-2xl font-semibold leading-tight">{entry.title}</h1>
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-muted">
            {fmtDate(entry.entry_date)}
            <Tag kind={entry.kind as Kind} />
            {entry.kind === "concern" && entry.resolved && <span className="font-bold text-teal">resolved</span>}
          </p>
        </header>
        {entry.body && <p className="whitespace-pre-wrap break-words text-sm font-semibold leading-relaxed">{entry.body}</p>}
        <EntryGallery photos={photos} title={entry.title} />

        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/diary/${entry.id}/edit`} className={`${ghostBtn} gap-1.5`}><Icon name="edit" size={16} />Edit</Link>
          {entry.kind === "concern" && (
            <GuardedForm action={toggleResolved} busy="save">
              <input type="hidden" name="id" value={entry.id} /><input type="hidden" name="resolved" value={String(entry.resolved)} />
              <SubmitButton busy="save" className={ghostBtn}>{entry.resolved ? "Reopen" : "Mark resolved"}</SubmitButton>
            </GuardedForm>
          )}
        </div>
        <EntryDelete id={entry.id} />
      </article>
    </div>
  );
}
