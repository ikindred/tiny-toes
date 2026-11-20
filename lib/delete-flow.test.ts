import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DELETE_MILK_QUESTION, DELETE_NOTE_QUESTION, DELETE_WARNING, nextDeleteStep, rowOpenLabel, type DeleteEvent, type DeleteStep,
} from "./delete-flow.ts";
import { milkInUseMessage, LATER_EVENTS_MESSAGE } from "./feed-milk.ts";

const read = (path: string) => readFileSync(path, "utf8");

// ---- the confirm step ----

test("Delete only asks: the action runs on 'Yes, delete' and nowhere else", () => {
  assert.deepEqual(nextDeleteStep("idle", "ask"), { step: "confirming", shouldRun: false });
  assert.deepEqual(nextDeleteStep("confirming", "keep"), { step: "idle", shouldRun: false });
  assert.deepEqual(nextDeleteStep("confirming", "confirm"), { step: "confirming", shouldRun: true });
  // A confirm that was never asked for (a stray click, a replayed event) does nothing.
  assert.equal(nextDeleteStep("idle", "confirm").shouldRun, false);
});

test("no sequence of events runs the delete unless an ask came right before the confirm", () => {
  const events: DeleteEvent[] = ["ask", "keep", "confirm"];
  const walk = (step: DeleteStep, history: DeleteEvent[], depth: number): void => {
    if (depth === 0) return;
    for (const event of events) {
      const next = nextDeleteStep(step, event);
      if (next.shouldRun) assert.equal(step, "confirming", `ran from ${step} after ${history.join(",")},${event}`);
      walk(next.step, [...history, event], depth - 1);
    }
  };
  walk("idle", [], 5);
});

test("the confirmation wording: notes and milk, with the can't-be-undone line", () => {
  assert.equal(DELETE_NOTE_QUESTION, "Delete this note?");
  assert.match(DELETE_MILK_QUESTION, /whole trace/);
  assert.equal(DELETE_WARNING, "This can't be undone.");
  assert.equal(rowOpenLabel("Pee", "1:17 PM"), "Open details for Pee, 1:17 PM");
});

// ---- rows have no delete control; sheets do, through the confirm step ----

test("rows render no delete control: not for notes, milk, sleep or legacy diaper changes", () => {
  for (const file of ["app/(app)/QuickLogRow.tsx", "app/(app)/SleepRow.tsx"]) {
    const source = read(file);
    assert.equal(/Delete|ConfirmActionButton|deleteQuickLog|deleteSleep|InlineDelete/.test(source), false, `${file} has no delete`);
    assert.match(source, /name="chevron"/, `${file} shows the chevron`);
    assert.match(source, /rowOpenLabel/, `${file} labels its button`);
  }
  // The whole row is the one button: it wraps the summary, the thumbnails and the chevron.
  const row = read("app/(app)/QuickLogRow.tsx");
  assert.match(row, /<MilkTrace[\s\S]*\{content\}[\s\S]*<\/MilkTrace>/);
  assert.match(row, /<LogEditTrigger[\s\S]*\{content\}[\s\S]*<\/LogEditTrigger>/);
});

test("every details sheet deletes only through InlineDelete, with the existing delete actions", () => {
  assert.match(read("components/LogDialog.tsx"), /<InlineDelete busy="delete" action=\{deleteQuickLog\}/);
  assert.match(read("components/MilkTrace.tsx"), /<InlineDelete busy="delete" action=\{deleteQuickLog\}/);
  assert.match(read("components/SleepEditSheet.tsx"), /<InlineDelete busy="delete" action=\{deleteSleep\}/);
  for (const file of ["components/LogDialog.tsx", "components/MilkTrace.tsx", "components/SleepEditSheet.tsx"]) {
    const source = read(file);
    assert.equal(/ConfirmActionButton|window\.confirm|confirm\(/.test(source), false, `${file} has no popup confirm`);
  }
  // The confirm step: "Keep it" is focused first and only "Yes, delete" calls the action.
  const inline = read("components/InlineDelete.tsx");
  assert.match(inline, /autoFocus[\s\S]*\{keepLabel\}/);
  assert.match(inline, /keepLabel = "Keep it"/, "the default wording is Keep it");
  assert.match(inline, /nextDeleteStep\(step, "confirm"\)\.shouldRun/);
  assert.equal((inline.match(/run\(\(\) => action\(formData\)\)/g) ?? []).length, 1, "one call site, behind the guard");
});

test("the milk and feed blocking rules still run server-side for deletes from inside the sheet", () => {
  const action = read("app/(app)/actions.ts");
  assert.match(action, /checkMilkLinksBeforeDelete\(supabase, id\)[\s\S]*deleteWithFiles\("quick_logs", id\)/, "the check runs before the delete");
  const server = read("lib/feed-milk-server.ts");
  assert.match(server, /milkInUseMessage\(count\)/, "a batch that feeds still use is refused");
  assert.match(server, /LATER_EVENTS_MESSAGE/, "a feed whose milk has later steps is refused");
  assert.match(milkInUseMessage(2), /2 feed notes/);
  assert.match(LATER_EVENTS_MESSAGE, /later steps/);
});
