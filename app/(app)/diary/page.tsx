import Link from "next/link";
import { requireBaby, signUrls, todayStr } from "@/lib/baby";
import { Card, Details, Field, Tag, Polaroids, btnCls, chipCls, ghostBtn, inputCls, fmtDate, KINDS, type Kind, type Tone } from "@/components/ui";
import PhotoPicker from "@/components/PhotoPicker";
import { addEntry, deleteRow, toggleResolved } from "../actions";

const TONE: Record<Kind, Tone> = { milestone: "mint", concern: "butter", moment: "blush" };

export default async function Diary({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const { supabase, baby } = await requireBaby();
  let q = supabase.from("entries").select("*").eq("baby_id", baby.id)
    .order("entry_date", { ascending: false }).order("created_at", { ascending: false });
  if (kind && kind in KINDS) q = q.eq("kind", kind);
  const { data: entries } = await q;
  const urls = await signUrls(supabase, (entries ?? []).flatMap((e) => e.photo_paths));

  return (
    <>
      <Details summary="New entry">
        <form action={addEntry} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select name="kind" className={inputCls}>
                {(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
              </select>
            </Field>
            <Field label="Date"><input type="date" name="entry_date" defaultValue={todayStr()} className={inputCls} /></Field>
          </div>
          <Field label="Title"><input name="title" required className={inputCls} placeholder="First smile, rolled over, fever at night…" /></Field>
          <Field label="Description"><textarea name="body" rows={4} className={inputCls} /></Field>
          <PhotoPicker babyId={baby.id} name="photos" />
          <button className={btnCls}>Save entry</button>
        </form>
      </Details>

      <div className="flex gap-2 overflow-x-auto pb-1 md:col-span-2">
        <Link href="/diary" className={chipCls(!kind)}>All</Link>
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <Link key={k} href={`/diary?kind=${k}`} className={chipCls(kind === k)}>{KINDS[k].label}s</Link>
        ))}
      </div>

      {(entries ?? []).map((e) => (
        <Card key={e.id} title={e.title} icon="diary" tone={TONE[e.kind as Kind]}
          right={<span className="text-xs font-semibold text-muted">{fmtDate(e.entry_date)}</span>}>
          <div className="flex items-center gap-2">
            <Tag kind={e.kind as Kind} />
            {e.kind === "concern" && e.resolved && <span className="text-xs font-bold text-teal">resolved</span>}
          </div>
          {e.body && <p className="whitespace-pre-wrap text-sm font-semibold leading-relaxed">{e.body}</p>}
          <Polaroids urls={e.photo_paths.map((p: string) => urls[p]).filter(Boolean)} />
          <div className="flex gap-2">
            {e.kind === "concern" && (
              <form action={toggleResolved}>
                <input type="hidden" name="id" value={e.id} /><input type="hidden" name="resolved" value={String(e.resolved)} />
                <button className={ghostBtn}>{e.resolved ? "Reopen" : "Mark resolved"}</button>
              </form>
            )}
            <form action={deleteRow}>
              <input type="hidden" name="table" value="entries" /><input type="hidden" name="id" value={e.id} />
              <button className={ghostBtn}>Delete</button>
            </form>
          </div>
        </Card>
      ))}
      {!entries?.length && <p className="py-8 text-center md:col-span-2 text-sm font-semibold text-muted">No entries yet. Add the first memory!</p>}
    </>
  );
}
