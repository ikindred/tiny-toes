"use client";
import { useLinkStatus } from "next/link";
import Spinner from "./Spinner";

/** Renders only while its parent <Link> is navigating, so a tap gets feedback before the next page arrives. */
export default function LinkSpinner({ size = 14 }: { size?: number }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size={size} /> : null;
}
