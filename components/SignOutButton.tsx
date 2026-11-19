"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";
import Spinner from "./Spinner";

/**
 * Posts to the existing /auth/signout route, so it works with or without JavaScript.
 * A native form post doesn't drive useFormStatus, so local state disables the button to stop double-submits.
 * `next` (an invite path) sends the user back there after signing out; the route validates it.
 */
export default function SignOutButton({ next }: { next?: string }) {
  const [isSigningOut, setIsSigningOut] = useState(false);
  return (
    <form action="/auth/signout" method="post" onSubmit={() => setIsSigningOut(true)}>
      {next && <input type="hidden" name="next" value={next} />}
      <button disabled={isSigningOut} className={`${ghostBtn} gap-2 disabled:opacity-60`}>
        {isSigningOut ? <Spinner /> : <Icon name="logout" size={18} />}
        {isSigningOut ? "Signing out…" : "Sign out"}
      </button>
    </form>
  );
}
