import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const css = read("app/globals.css");
const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `a rule for ${selector}`);
  return css.slice(start, css.indexOf("}", start));
};
const sources = ["app", "components"].flatMap((dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx$/.test(e.name)).map((e) => `${e.parentPath}/${e.name}`));

// ---- selects: one shared style ----

test("every select gets one custom chevron: native arrow off, 44px, room for long values, muted then berry on focus", () => {
  const select = rule("select");
  assert.match(select, /appearance: none/);
  assert.match(select, /min-height: 2\.75rem/, "44px, the same as the text inputs");
  assert.match(select, /padding-inline-end: 2\.75rem/, "at least 44px, so long values never run under the chevron");
  assert.match(select, /background-position: right 1rem center/, "16px from the edge, vertically centred");
  assert.match(select, /background-image: url\("data:image\/svg\+xml[^"]*%236f6070/, "the muted text colour");
  assert.match(rule("select:focus"), /%23c9356b/, "berry on focus");
  assert.doesNotMatch(select, /rotate|transform/, "nothing rotates: the native menu handles the open state");
  // A background image can't intercept a click, so the select still opens; nothing is positioned over it.
  assert.doesNotMatch(select, /position: absolute/);
});

test("the date, time and datetime-local inputs keep their calendar icon off the border, at the same height", () => {
  assert.match(css, /input\[type="date"\],\s*input\[type="time"\],\s*input\[type="datetime-local"\] \{[^}]*min-height: 2\.75rem;[^}]*padding-inline-end: 0\.75rem/);
  assert.match(css, /::-webkit-calendar-picker-indicator \{[^}]*margin-inline-start: 0\.5rem;[^}]*margin-inline-end: 0\.25rem/, "12px + 4px = a 16px inset");
});

test("no select is styled on its own: they all use the shared input class and no per-page arrow hack exists", () => {
  for (const file of sources) {
    const text = read(file);
    for (const match of text.matchAll(/<select/g)) {
      const tag = text.slice(match.index, match.index + 400);
      assert.match(tag, /className=\{(`\$\{inputCls\}|inputCls)/, `${file}: a select without the shared input class`);
    }
    assert.doesNotMatch(text, /appearance-none|\[appearance:/, `${file} sets its own appearance`);
  }
});

// ---- the invite code ----

test("the invite code chip: a 12px gap, the button inset 4px, a monospace code that never wraps", () => {
  const chip = read("components/InviteCode.tsx");
  assert.match(chip, /gap-3 rounded-full border-2 border-dashed[^"]*py-1 pl-4 pr-1/, "12px between code and button, 4px inset");
  assert.match(chip, /font-mono[^"]*tabular-nums/);
  assert.match(chip, /whitespace-nowrap/);
  assert.match(chip, /<CopyButton[^>]*isCompact/, "icon only on narrow screens in the card variant");
  for (const file of ["components/AppShell.tsx", "components/HeaderMenu.tsx", "app/(app)/family/page.tsx"]) {
    assert.match(read(file), /<InviteCode/, `${file} uses the shared component`);
  }
});

test("Copy changes to Copied with a check for 1.5 seconds, announced politely, without changing the button's width", () => {
  const button = read("components/CopyButton.tsx");
  assert.match(button, /FEEDBACK_MS = 1500/);
  assert.match(button, /name=\{isCopied \? "check" : "clip"\}|isCopied \? "check" : "clip"/);
  assert.match(button, /aria-live="polite"/);
  assert.match(button, /gap-2 px-3/, "8px between icon and label, 12px side padding");
  assert.equal((button.match(/col-start-1 row-start-1/g) ?? []).length, 2, "both labels share one cell, so the width is reserved");
  assert.match(button, />\{label\}<\/span>/);
  assert.match(button, />Copied<\/span>/);
  assert.match(button, /invisible/);
});
