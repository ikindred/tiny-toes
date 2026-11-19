/** Server actions return this instead of throwing, so the message survives production error masking. */
export type ActionResult = { ok: true } | { error: string };

const CONTROL_FLOW_DIGEST = /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/;

/** True for the errors Next throws for redirect()/notFound(): they must propagate, never be reported as failures. */
export function isControlFlowError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) return false;
  const { digest } = error as { digest: unknown };
  return typeof digest === "string" && CONTROL_FLOW_DIGEST.test(digest);
}

export const errorText = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : "Something went wrong. Please try again.";

/** Runs a mutation and turns a thrown failure into { error }. Redirects and notFound() pass through. */
export async function runAction(task: () => Promise<void>): Promise<ActionResult> {
  try {
    await task();
    return { ok: true };
  } catch (error) {
    if (isControlFlowError(error)) throw error;
    return { error: errorText(error) };
  }
}
