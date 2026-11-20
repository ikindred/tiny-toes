import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchAllPages } from "./paginate.ts";

/** A fake table of `total` rows served through .range(from, to) semantics. */
const table = (total: number, calls: [number, number][] = []) => async (from: number, to: number) => {
  calls.push([from, to]);
  const data = Array.from({ length: Math.max(0, Math.min(to + 1, total) - from) }, (_, i) => from + i);
  return { data, error: null };
};

test("an empty table is one request, no rows, not truncated", async () => {
  const calls: [number, number][] = [];
  const result = await fetchAllPages(table(0, calls), 5, 3);
  assert.deepEqual([result.rows, result.isTruncated, calls.length], [[], false, 1]);
});

test("a short last page ends the read with every row, in order", async () => {
  const result = await fetchAllPages(table(12), 5, 10);
  assert.deepEqual(result.rows, Array.from({ length: 12 }, (_, i) => i));
  assert.equal(result.isTruncated, false);
});

test("an exact multiple of the page size needs one more request to know it is done", async () => {
  const calls: [number, number][] = [];
  const result = await fetchAllPages(table(10, calls), 5, 10);
  assert.equal(result.rows.length, 10);
  assert.equal(result.isTruncated, false);
  assert.deepEqual(calls, [[0, 4], [5, 9], [10, 14]]);
});

test("hitting the page limit with full pages flags the result as truncated and keeps what was read", async () => {
  const result = await fetchAllPages(table(100), 5, 3);
  assert.equal(result.rows.length, 15);
  assert.equal(result.isTruncated, true);
});

test("exactly filling the last allowed page counts as truncated, since more may remain", async () => {
  assert.equal((await fetchAllPages(table(15), 5, 3)).isTruncated, true);
  assert.equal((await fetchAllPages(table(14), 5, 3)).isTruncated, false);
});

test("an error on any page returns the error and no partial rows", async () => {
  let n = 0;
  const result = await fetchAllPages(async () => (++n === 2 ? { data: null, error: { message: "boom" } } : { data: [1, 2, 3, 4, 5], error: null }), 5, 10);
  assert.deepEqual([result.rows, result.error?.message, result.isTruncated], [[], "boom", false]);
});
