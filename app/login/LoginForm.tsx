"use client";
import { useState } from "react";
import { authenticate } from "./actions";
import { btnCls, inputCls } from "@/components/ui";
import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import { Icon } from "@/components/icons";
import Logo from "@/components/Logo";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

/** `next` is already validated by the server page (only "/" or an invite path); the action validates it again. */
export default function LoginForm({ initialMode, defaultEmail, next }: {
  initialMode: "signin" | "signup"; defaultEmail: string; next: string;
}) {
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <Logo size={88} />
        <h1 className="font-display text-3xl font-semibold">{APP_NAME}</h1>
        <p className="text-sm font-semibold text-muted">{APP_TAGLINE}</p>
      </div>
      {next && (
        <p className="rounded-2xl bg-butter px-4 py-3 text-center text-sm font-bold text-[#6b4a00]">
          Sign in or create an account to accept your invitation.
        </p>
      )}
      <GuardedForm action={authenticate} resetOnSuccess={false} className="space-y-3 rounded-[26px] border-2 border-edge bg-white p-4 shadow-[0_4px_0_var(--color-lift)]">
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="next" value={next} />
        <input name="email" type="email" required defaultValue={defaultEmail} placeholder="Email" aria-label="Email" className={inputCls} />
        <div className="relative">
          <input name="password" type={isPasswordShown ? "text" : "password"} required minLength={6} placeholder="Password"
            aria-label="Password" className={`${inputCls} pr-12`} />
          <button type="button" onClick={() => setIsPasswordShown((shown) => !shown)} aria-pressed={isPasswordShown}
            aria-label={isPasswordShown ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-muted hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-berry">
            <Icon name={isPasswordShown ? "eyeOff" : "eye"} size={20} />
          </button>
        </div>
        <SubmitButton className={btnCls + " w-full"} pendingLabel={mode === "signin" ? "Signing in…" : "Creating account…"}>{mode === "signin" ? "Sign in" : "Create account"}</SubmitButton>
      </GuardedForm>
      <button onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="min-h-11 text-sm font-bold text-muted underline">
        {mode === "signin" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </main>
  );
}
