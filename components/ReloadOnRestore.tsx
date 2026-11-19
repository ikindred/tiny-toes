"use client";
import { useEffect } from "react";

/**
 * After sign-out, Back can restore this page from the browser's back/forward cache without asking the
 * server. Reloading on a restored page makes the proxy run again, which sends signed-out users to /login.
 */
export default function ReloadOnRestore() {
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  return null;
}
