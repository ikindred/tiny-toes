"use client";
import { useActionState, useState } from "react";
import { authenticate } from "./actions";
import { btnCls, inputCls } from "@/components/ui";
import { Avatar } from "@/components/icons";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

export default function Login() {
  const [msg, action, pending] = useActionState(authenticate, undefined);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <Avatar size={88} />
        <h1 className="font-display text-3xl font-semibold">{APP_NAME}</h1>
        <p className="text-sm font-semibold text-muted">{APP_TAGLINE}</p>
      </div>
      <form action={action} className="space-y-3 rounded-[26px] border-2 border-edge bg-white p-4 shadow-[0_4px_0_var(--color-lift)]">
        <input type="hidden" name="mode" value={mode} />
        <input name="email" type="email" required placeholder="Email" aria-label="Email" className={inputCls} />
        <input name="password" type="password" required minLength={6} placeholder="Password" aria-label="Password" className={inputCls} />
        {msg && <p className="text-sm font-bold text-berry-ink">{msg}</p>}
        <button disabled={pending} className={btnCls + " w-full"}>{mode === "signin" ? "Sign in" : "Create account"}</button>
      </form>
      <button onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="min-h-11 text-sm font-bold text-muted underline">
        {mode === "signin" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </main>
  );
}
