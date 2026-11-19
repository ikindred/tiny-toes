// Email sending via Resend. No `server-only` guard here so scripts and tests can import it;
// app code must import "@/lib/email" instead (which adds the guard). Never import this from client code.
import { Resend } from "resend";
import { htmlToText, isValidEmail } from "./email-text.ts";

export { isValidEmail };

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  /** Plain-text part; derived from `html` when omitted. */
  text?: string;
  replyTo?: string;
}

export type EmailResult = { ok: true; id: string } | { ok: false; error: string };

/** The slice of the Resend client we use, so tests can pass a fake. */
export interface EmailClient {
  emails: {
    send(payload: {
      from: string; to: string[]; subject: string; html: string; text: string; replyTo?: string;
    }): Promise<{ data: { id: string } | null; error: { name?: string; message?: string } | null }>;
  };
}

export const NOT_CONFIGURED = "Email is not configured";
export const INVALID_ADDRESS = "That email address doesn't look right.";
const GENERIC_FAILURE = "Email couldn't be sent. Please try again.";
const MAX_RECIPIENTS = 50;

/** Maps a Resend error to text that is safe to show in the UI (never the raw message, never a key). */
export function describeSendError(error: { name?: string; message?: string }): string {
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("testing emails to your own") || message.includes("verify a domain")) {
    return "Email can only be sent to the account owner until a domain is verified in Resend.";
  }
  switch (error.name) {
    case "missing_api_key":
    case "invalid_api_key":
    case "restricted_api_key":
      return "Email isn't set up correctly. Check the Resend API key.";
    case "invalid_from_address":
      return "The sender address isn't valid or verified in Resend. Check EMAIL_FROM.";
    case "rate_limit_exceeded":
      return "Too many emails were sent just now. Please try again in a moment.";
    case "daily_quota_exceeded":
    case "monthly_quota_exceeded":
      return "The email sending limit has been reached. Please try again later.";
    case "validation_error":
    case "invalid_parameter":
    case "missing_required_field":
      return "The email address or content was rejected.";
    default:
      return GENERIC_FAILURE;
  }
}

/** Validates and sends through `client` with a fixed sender. Never throws. */
export async function deliverEmail(client: EmailClient, from: string, options: EmailOptions): Promise<EmailResult> {
  const recipients = Array.isArray(options.to) ? options.to : [options.to];
  const hasBadAddress = !recipients.length || recipients.length > MAX_RECIPIENTS || !recipients.every(isValidEmail);
  if (hasBadAddress || (options.replyTo !== undefined && !isValidEmail(options.replyTo))) {
    return { ok: false, error: INVALID_ADDRESS };
  }
  const subject = options.subject.replace(/[\r\n]+/g, " ").trim();
  if (!subject) return { ok: false, error: GENERIC_FAILURE };

  try {
    const { data, error } = await client.emails.send({
      from, to: recipients, subject, html: options.html, text: options.text ?? htmlToText(options.html),
      ...(options.replyTo ? { replyTo: options.replyTo } : {}),
    });
    if (error || !data) {
      console.error("sendEmail failed:", error?.name ?? "unknown", error?.message ?? "");
      return { ok: false, error: describeSendError(error ?? {}) };
    }
    return { ok: true, id: data.id };
  } catch (err) {
    console.error("sendEmail threw:", err instanceof Error ? err.name : "unknown error");
    return { ok: false, error: GENERIC_FAILURE };
  }
}

let cachedClient: { apiKey: string; client: Resend } | null = null;

function getClient(apiKey: string): Resend {
  if (!cachedClient || cachedClient.apiKey !== apiKey) cachedClient = { apiKey, client: new Resend(apiKey) };
  return cachedClient.client;
}

/**
 * Sends one email from EMAIL_FROM (callers can't override the sender). Returns { ok: false } with a
 * UI-safe message instead of throwing, including when the env vars are missing.
 */
export async function sendEmail(options: EmailOptions): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    // Names only, never values, so the server log says what to fix without leaking anything.
    if (!apiKey) console.error("email not configured: RESEND_API_KEY missing");
    if (!from) console.error("email not configured: EMAIL_FROM missing");
    return { ok: false, error: NOT_CONFIGURED };
  }
  return deliverEmail(getClient(apiKey), from, options);
}
