import { test } from "node:test";
import assert from "node:assert/strict";
import { errorText, isControlFlowError, runAction } from "./action-result.ts";

const redirectError = () => Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/diary;307;" });

test("runAction returns ok when the task resolves", async () => {
  assert.deepEqual(await runAction(async () => {}), { ok: true });
});

test("runAction turns a thrown Error into { error } with its message", async () => {
  assert.deepEqual(await runAction(async () => { throw new Error("Name is required."); }), { error: "Name is required." });
});

test("runAction gives a safe message for non-Error throws and empty messages", async () => {
  const fallback = errorText(undefined);
  assert.deepEqual(await runAction(async () => { throw "boom"; }), { error: fallback });
  assert.deepEqual(await runAction(async () => { throw new Error(""); }), { error: fallback });
});

test("runAction lets redirect and notFound errors propagate", async () => {
  await assert.rejects(runAction(async () => { throw redirectError(); }), /NEXT_REDIRECT/);
  const notFound = Object.assign(new Error("x"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  await assert.rejects(runAction(async () => { throw notFound; }));
});

test("isControlFlowError only matches Next control-flow digests", () => {
  assert.equal(isControlFlowError(redirectError()), true);
  assert.equal(isControlFlowError(new Error("NEXT_REDIRECT")), false);
  assert.equal(isControlFlowError(Object.assign(new Error("x"), { digest: "OTHER" })), false);
  assert.equal(isControlFlowError(null), false);
  assert.equal(isControlFlowError("NEXT_REDIRECT"), false);
});
