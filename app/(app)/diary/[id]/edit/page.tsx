import { notFound } from "next/navigation";
import { requireBaby } from "@/lib/baby";
import { Card } from "@/components/ui";
import EntryForm from "@/components/EntryForm";
import { signThumbnails } from "@/lib/photo-urls";

export default async function EditEntry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, baby } = await requireBaby();
  const { data: entry } = await supabase.from("entries").select("*").eq("id", id).maybeSingle();
  if (!entry) notFound();

  const paths = (entry.photo_paths ?? []) as string[];
  const urls = await signThumbnails(supabase, paths, 240);
  const photos = paths.filter((path) => urls[path]).map((path) => ({ path, url: urls[path] }));

  return (
    <div className="md:col-span-2">
      <Card title="Edit entry" icon="diary">
        <EntryForm babyId={baby.id} cancelHref={`/diary/${entry.id}`} photos={photos}
          initial={{ id: entry.id, kind: entry.kind, entry_date: entry.entry_date, title: entry.title, body: entry.body ?? "" }} />
      </Card>
    </div>
  );
}
