import LoginForm from "./LoginForm";
import { isValidEmail } from "@/lib/email-text";
import { safeNextPath } from "@/lib/safe-next";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ mode?: string; email?: string; next?: string }>;
}) {
  const { mode, email, next } = await searchParams;
  return (
    <LoginForm
      initialMode={mode === "signup" ? "signup" : "signin"}
      defaultEmail={email && isValidEmail(email) ? email : ""}
      next={safeNextPath(next) ?? ""}
    />
  );
}
