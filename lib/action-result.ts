/** Server actions return this instead of throwing, so the message survives production error masking. */
export type ActionResult = { ok: true } | { error: string };
