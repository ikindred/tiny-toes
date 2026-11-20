"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";
import Spinner from "./Spinner";
import { useBeginPending } from "./pending";
import { busyMessage } from "@/lib/busy-messages";

/**
 * Posts to the existing /auth/signout route, so it works with or without JavaScript.
 * A native form post doesn't drive useFormStatus, so local state disables the button to stop double-submits,
 * and the screen locks until the browser navigates away.
 * `next` (an invite path) sends the user back there after signing out; the route validates it.
 */
export default function SignOutButton({ next, variant = "button", className }: {
  next?: string; variant?: "button" | "outline"; className?: string;
}) {
  const [isSigningOut, setIsSigningOut] = useState(false);
  const begin = useBeginPending();
  const release = useRef<(() => void) | null>(null);

  // Coming back from the back/forward cache must not leave the screen locked.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      release.current?.();
      release.current = null;
      setIsSigningOut(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  // "outline" is the navigation one: a clear secondary button (no underline, visible hover and keyboard focus).
  const buttonCls = variant === "outline"
    ? `inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border-2 border-edge bg-white px-4 text-sm font-bold text-ink transition-colors hover:border-[#e6c3b6] hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry disabled:opacity-60 ${className ?? ""}`
    : `${ghostBtn} gap-2 disabled:opacity-60`;

  return (
    <form action="/auth/signout" method="post" onSubmit={() => { setIsSigningOut(true); release.current = begin("signOut"); }}>
      {next && <input type="hidden" name="next" value={next} />}
      <button disabled={isSigningOut} className={buttonCls}>
        {isSigningOut ? <Spinner /> : <Icon name="logout" size={18} />}
        {isSigningOut ? busyMessage("signOut") : "Sign out"}
      </button>
    </form>
  );
}
