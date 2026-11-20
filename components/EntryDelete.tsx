"use client";
import { useRouter } from "next/navigation";
import InlineDelete from "./InlineDelete";
import { deleteRow } from "@/app/(app)/actions";
import { DELETE_ENTRY_QUESTION } from "@/lib/delete-flow";

/** Delete on the entry page, behind the confirm step; afterwards back to the list. */
export default function EntryDelete({ id }: { id: string }) {
  const router = useRouter();
  return <InlineDelete busy="delete" action={deleteRow} data={{ table: "entries", id }} question={DELETE_ENTRY_QUESTION} onDeleted={() => router.push("/diary")} />;
}
