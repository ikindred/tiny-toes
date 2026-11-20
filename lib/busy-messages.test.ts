import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  BUSY_KEYS, BUSY_MESSAGES, BUSY_TIMEOUT_MESSAGE, BUSY_TIMEOUT_MS, busyMessage, usesOverlay, type BusyKey,
} from "./busy-messages.ts";

const read = (path: string) => readFileSync(path, "utf8");
const sources = ["app", "components"].flatMap((dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name)).map((e) => `${e.parentPath}/${e.name}`));

// ---- the map ----

test("the map has a message for every key in the union, with the agreed wording", () => {
  // Typed so the compiler fails if a key is added to the union without a message (or the other way round).
  const expected: Record<BusyKey, string> = {
    signIn: "Signing you in...", signUp: "Creating your account...", signOut: "Signing out...", loading: "Loading...",
    save: "Saving...", delete: "Deleting...", upload: "Uploading photos...", sendInvite: "Sending invite...",
    sendTestEmail: "Sending test email...", joinWithCode: "Joining the diary...", removeMember: "Removing...", export: "Preparing export...",
  };
  assert.deepEqual(BUSY_MESSAGES, expected);
  assert.deepEqual([...BUSY_KEYS].sort(), Object.keys(expected).sort());
  for (const key of BUSY_KEYS) assert.ok(BUSY_MESSAGES[key].length > 0, key);
});

test("uploads say how far along they are when the count is known", () => {
  assert.equal(busyMessage("upload"), "Uploading photos...");
  assert.equal(busyMessage("upload", { current: 3, total: 8 }), "Uploading 3 of 8...");
  assert.equal(busyMessage("upload", { current: 9, total: 8 }), "Uploading 8 of 8...", "never past the total");
  assert.equal(busyMessage("upload", { current: 1, total: 0 }), "Uploading photos...");
  assert.equal(busyMessage("save", { current: 3, total: 8 }), "Saving...", "progress only applies to uploads");
});

test("only 'save' says Saving: reads, auth, navigation and loading never do", () => {
  for (const key of BUSY_KEYS) {
    assert.equal(/saving/i.test(BUSY_MESSAGES[key]), key === "save", key);
  }
});

// ---- call sites ----

test("no call site uses free text: every busy argument is a key of the map, and the old generic label is gone", () => {
  const keyPattern = /(?:useGuardedAction\(|begin\(|busy=)\s*\{?\s*(null|"([A-Za-z]+)")/g;
  let found = 0;
  for (const file of sources.filter((f) => !f.includes("app/dev/"))) {
    const text = read(file);
    for (const match of text.matchAll(keyPattern)) {
      found += 1;
      if (match[1] !== "null") assert.ok((BUSY_KEYS as string[]).includes(match[2]), `${file}: "${match[2]}" is not a busy key`);
    }
    assert.equal(/useGuardedAction\(\)|\bbegin\(\)|pendingLabel/.test(text), false, `${file} still uses the unkeyed API`);
    if (!file.endsWith("lib/busy-messages.ts")) assert.equal(/["'`]Saving(…|\.\.\.)/.test(text), false, `${file} hard-codes a saving label`);
  }
  assert.ok(found > 30, "the scan actually found the call sites");
  // The overlay text itself comes only from the map.
  assert.equal(/["'`][^"'`\n]*(Saving|Uploading|Deleting)/.test(read("components/pending.tsx")), false, "no wording typed into the provider");
});

test("reads, auth and navigation never register 'save': sign out says signOut, the auth form has no overlay", () => {
  assert.match(read("components/SignOutButton.tsx"), /begin\("signOut"\)/);
  assert.match(read("components/PhotoPicker.tsx"), /begin\("delete"\)/);
  for (const file of sources.filter((f) => /\/(login|auth)\//.test(f) || f.endsWith("components/SignOutButton.tsx"))) {
    assert.equal(/busy="save"|begin\("save"\)|useGuardedAction\("save"\)/.test(read(file)), false, file);
  }
});

test("the auth submit does not mount the overlay: its form passes null, and null means no overlay", () => {
  const login = read("app/login/LoginForm.tsx");
  assert.match(login, /<GuardedForm action=\{authenticate\} busy=\{null\}/);
  assert.match(login, /busy=\{mode === "signin" \? "signIn" : "signUp"\}/, "the button shows the state instead");
  assert.equal(usesOverlay(null), false);
  assert.equal(usesOverlay("save"), true);
  assert.equal(usesOverlay("signIn"), true, "a key always means the overlay");
  // The hook registers with the overlay only through usesOverlay, so null never reaches it.
  assert.match(read("components/pending.tsx"), /usesOverlay\(busy\) \? begin\(busy\) : \(\) => undefined/);
});

test("deletes and removals say so, and uploads and saves are separate messages", () => {
  for (const file of ["components/LogDialog.tsx", "components/MilkTrace.tsx", "components/SleepEditSheet.tsx", "components/MeasurementSheet.tsx", "components/AppointmentSheet.tsx", "components/EntryDelete.tsx"]) {
    assert.match(read(file), /<InlineDelete busy="delete"/, file);
  }
  assert.match(read("components/MemberSheet.tsx"), /<InlineDelete busy="removeMember"/);
  assert.match(read("components/InviteForm.tsx"), /busy="sendInvite"/);
  assert.match(read("app/onboarding/page.tsx"), /busy="joinWithCode"/);
  assert.match(read("components/usePhotoSession.ts"), /beginUpload\(total\)/, "uploads report their own progress");
});

// ---- the safety timeout ----

test("an operation that holds the overlay for about 30 seconds is given up on with a clear message", () => {
  assert.equal(BUSY_TIMEOUT_MS, 30_000);
  assert.equal(BUSY_TIMEOUT_MESSAGE, "That took too long. Try again.");
  const provider = read("components/pending.tsx");
  assert.match(provider, /setTimeout\(\(\) => setPhase\("stuck"\), BUSY_TIMEOUT_MS\)/);
  assert.match(provider, /BUSY_TIMEOUT_MESSAGE/);
  assert.match(provider, /aria-live="polite"/, "announced as a polite status");
});
