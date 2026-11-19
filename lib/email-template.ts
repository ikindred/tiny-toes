import { APP_NAME } from "./brand.ts";
import { escapeHtml, htmlToText } from "./email-text.ts";

export { escapeHtml };

export interface RenderEmailOptions {
  title: string;
  /** Short inbox preview text (hidden in the body). */
  preheader: string;
  /** Plain paragraphs. Escaped automatically: use this for anything a user typed. */
  paragraphs?: string[];
  /** Trusted markup only. Callers must escapeHtml() any user-supplied value they interpolate. */
  bodyHtml?: string;
  ctaLabel?: string;
  /** Must be an absolute http(s) URL. */
  ctaUrl?: string;
  footerNote?: string;
  /** A plain link under the card (e.g. "Manage notifications"). Must be an absolute http(s) URL. */
  footerLink?: { label: string; url: string };
}

// Colors mirror the app's tokens in globals.css.
const COLOR = { ground: "#fff7f2", ink: "#3b2f3a", muted: "#6f6070", edge: "#f6e1d8", berry: "#c9356b", berryInk: "#a3204f" };
const FONT_BODY = "Nunito,'Segoe UI',Helvetica,Arial,sans-serif";
const FONT_DISPLAY = "Fredoka,Nunito,'Segoe UI',Helvetica,Arial,sans-serif";

function checkedUrl(url: string): string {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) throw new Error("ctaUrl must be an absolute http(s) URL");
  return trimmed;
}

/** Branded, table-based email (inline CSS, no images, no tracking) plus its plain-text twin. */
export function renderEmail(options: RenderEmailOptions): { html: string; text: string } {
  const { title, preheader, paragraphs = [], bodyHtml = "", ctaLabel, ctaUrl, footerNote, footerLink } = options;
  const url = ctaUrl ? checkedUrl(ctaUrl) : null;
  const paragraphStyle = `margin:0 0 14px;font-family:${FONT_BODY};font-size:16px;line-height:1.55;color:${COLOR.ink};`;

  const body = [
    ...paragraphs.map((p) => `<p style="${paragraphStyle}">${escapeHtml(p)}</p>`),
    bodyHtml,
  ].join("\n");

  const cta = url && ctaLabel ? `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 10px;">
          <tr><td align="center" bgcolor="${COLOR.berry}" style="border-radius:999px;">
            <a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:14px 28px;border-radius:999px;background:${COLOR.berry};font-family:${FONT_BODY};font-size:16px;font-weight:800;color:#ffffff;text-decoration:none;">${escapeHtml(ctaLabel)}</a>
          </td></tr>
        </table>
        <p style="margin:0;font-family:${FONT_BODY};font-size:13px;line-height:1.5;color:${COLOR.muted};word-break:break-all;">Or paste this link into your browser:<br><a href="${escapeHtml(url)}" target="_blank" style="color:${COLOR.berryInk};">${escapeHtml(url)}</a></p>` : "";

  const footerLinkUrl = footerLink ? checkedUrl(footerLink.url) : null;
  const footerContent = [
    footerNote ? escapeHtml(footerNote) : "",
    footerLink && footerLinkUrl
      ? `<a href="${escapeHtml(footerLinkUrl)}" style="color:${COLOR.berryInk};">${escapeHtml(footerLink.label)}</a>`
      : "",
  ].filter(Boolean).join("<br>");
  const footer = footerContent
    ? `<tr><td style="padding:16px 8px 0;font-family:${FONT_BODY};font-size:12px;line-height:1.5;color:${COLOR.muted};">${footerContent}</td></tr>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.ground};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOR.ground};">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
      <tr><td style="padding:0 8px 16px;font-family:${FONT_DISPLAY};font-size:26px;font-weight:600;color:${COLOR.berryInk};">${escapeHtml(APP_NAME)}</td></tr>
      <tr><td style="background:#ffffff;border:2px solid ${COLOR.edge};border-radius:26px;padding:28px 24px;">
        <h1 style="margin:0 0 16px;font-family:${FONT_DISPLAY};font-size:24px;line-height:1.25;font-weight:600;color:${COLOR.ink};">${escapeHtml(title)}</h1>
        ${body}${cta}
      </td></tr>
      ${footer}
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const textParts = [
    APP_NAME, title, ...paragraphs, htmlToText(bodyHtml),
    url && ctaLabel ? `${ctaLabel}: ${url}` : "", footerNote ?? "",
    footerLink && footerLinkUrl ? `${footerLink.label}: ${footerLinkUrl}` : "",
  ].filter(Boolean);

  return { html, text: textParts.join("\n\n") };
}
