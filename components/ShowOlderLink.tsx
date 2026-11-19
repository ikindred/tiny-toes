"use client";
import Link, { useLinkStatus } from "next/link";
import { ghostBtn } from "./ui";
import Spinner from "./Spinner";

function Label() {
  const { pending } = useLinkStatus();
  return (
    <>
      {pending && <Spinner />}
      {pending ? "Loading…" : "Show older"}
    </>
  );
}

/** Loads the next 7 days of history (a link to ?pages=N+1) and shows a spinner while it loads. */
export default function ShowOlderLink({ href }: { href: string }) {
  return (
    <Link href={href} scroll={false} className={`${ghostBtn} justify-center gap-2`}>
      <Label />
    </Link>
  );
}
