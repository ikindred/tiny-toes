"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";
import Spinner from "./Spinner";
import { useBeginPending } from "./pending";

/**
 * Posts to the existing /auth/signout route, so it works with or without JavaScript.
 * A native form post doesn't drive useFormStatus, so local state disables the button to stop double-submits,
 * and the screen locks until the browser navigates away.
 * `next` (an invite path) sends the user back there after signing out; the route validates it.
 */
export default function SignOutButton({ next, variant = "button", className }: {
  next?: string; variant?: "button" | "link"; className?: string;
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
  const buttonCls = variant === "link"
    ? (className ?? "inline-flex min-h-11 items-center gap-1.5 px-2 text-xs font-semibold text-muted underline disabled:opacity-60")
    : `${ghostBtn} gap-2 disabled:opacity-60`;

  return (
    <form action="/auth/signout" method="post" onSubmit={() => { setIsSigningOut(true); release.current = begin(); }}>
      {next && <input type="hidden" name="next" value={next} />}
      <button disabled={isSigningOut} className={buttonCls}>
        {isSigningOut ? <Spinner /> : variant === "button" && <Icon name="logout" size={18} />}
        {isSigningOut ? "Signing out…" : "Sign out"}
      </button>
    </form>
  );
}
