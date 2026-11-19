import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, renderEmail } from "./email-template.ts";
import { htmlToText } from "./email-text.ts";

const ATTACK = `<script>alert("x")</script>`;
const base = { title: "Hello", preheader: "Preview text" };

test("title, preheader, button label and footer are HTML-escaped", () => {
  const { html } = renderEmail({
    title: ATTACK, preheader: ATTACK, ctaLabel: ATTACK, ctaUrl: "https://example.com/go", footerNote: ATTACK,
  });
  assert.ok(!html.includes("<script>"), "raw <script> must not appear");
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
});

test("a URL with quotes cannot break out of the href attribute", () => {
  const { html } = renderEmail({ ...base, ctaLabel: "Go", ctaUrl: 'https://example.com/?a="onmouseover="alert(1)' });
  assert.ok(!html.includes('"onmouseover'), "quote must be escaped");
  assert.ok(html.includes("&quot;onmouseover"));
});

test("only absolute http(s) URLs are accepted for the button", () => {
  for (const bad of ["javascript:alert(1)", "ftp://example.com", "/relative", "data:text/html,hi", "https://exa mple.com"]) {
    assert.throws(() => renderEmail({ ...base, ctaLabel: "Go", ctaUrl: bad }), /http\(s\) URL/, bad);
  }
  assert.doesNotThrow(() => renderEmail({ ...base, ctaLabel: "Go", ctaUrl: "http://localhost:3000/invite/abc" }));
});

test("paragraphs are escaped but bodyHtml is trusted markup", () => {
  const { html } = renderEmail({ ...base, paragraphs: ["Tom & <b>Jerry</b>"], bodyHtml: "<p>Trusted <b>bold</b></p>" });
  assert.ok(html.includes("Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;"));
  assert.ok(html.includes("<p>Trusted <b>bold</b></p>"));
});

test("shows a real button link plus the raw URL underneath", () => {
  const url = "https://tinytoes.example/invite/abc_DEF-123";
  const { html } = renderEmail({ ...base, ctaLabel: "Join", ctaUrl: url });
  assert.equal(html.split(`href="${url}"`).length - 1, 2, "button and plain link both point at the URL");
  assert.ok(html.includes(`>${url}</a>`), "raw URL is visible as text");
  assert.ok(html.includes("Or paste this link"));
});

test("layout is table-based, 600px wide, inline CSS, with no images or external assets", () => {
  const { html } = renderEmail({ ...base, ctaLabel: "Join", ctaUrl: "https://example.com/x", footerNote: "Bye" });
  assert.ok(html.includes("max-width:600px"));
  assert.ok(html.includes('role="presentation"'));
  assert.ok(!/<img\b/i.test(html), "no images");
  assert.ok(!/<link\b|<script\b|@import|url\(/i.test(html), "no external resources");
  assert.ok(html.includes("#c9356b"), "berry button color");
  assert.ok(html.includes("#fff7f2"), "app ground color");
});

test("plain-text fallback carries the title, raw paragraph text and the link, with no tags", () => {
  const url = "https://example.com/go";
  const { text } = renderEmail({
    ...base, title: "Welcome", paragraphs: ["Tom & Jerry's day"], bodyHtml: "<p>More <a href=\"https://example.com/a\">info</a></p>",
    ctaLabel: "Open", ctaUrl: url, footerNote: "Ignore if unexpected",
  });
  assert.ok(text.includes("Welcome"));
  assert.ok(text.includes("Tom & Jerry's day"), "text keeps raw characters, not entities");
  assert.ok(text.includes("info (https://example.com/a)"));
  assert.ok(text.includes(`Open: ${url}`));
  assert.ok(text.includes("Ignore if unexpected"));
  assert.ok(!/<[a-z/][^>]*>/i.test(text), "no markup in the text part");
});

test("escapeHtml covers all five special characters", () => {
  assert.equal(escapeHtml(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
});

test("htmlToText drops style and script, decodes entities once, and tidies blank lines", () => {
  const out = htmlToText("<style>p{color:red}</style><script>x()</script><p>A &amp;amp; B</p><p>&lt;b&gt;</p>\n\n\n\n<p>end</p>");
  assert.equal(out, "A &amp; B\n<b>\n\nend");
});
