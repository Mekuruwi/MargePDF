import test from "node:test";
import assert from "node:assert/strict";
import { parsePageRange, formatIndicesToRange } from "../src/page-range.mjs";

test("intervalos aceitam páginas, sequências e ordem decrescente", () => {
  assert.deepEqual(parsePageRange("1-3, 5; 7-6", 7).indices, [0, 1, 2, 4, 6, 5]);
  assert.deepEqual(parsePageRange("", 3).indices, [0, 1, 2]);
  assert.equal(parsePageRange("*", 3).isAll, true);
});

test("intervalos inválidos retornam erro", () => {
  for (const range of ["0", "4", "1-4", "abc", "1--2", ","]) {
    assert.equal(parsePageRange(range, 3).ok, false, range);
  }
});

test("seleção visual é convertida em intervalos compactos", () => {
  assert.equal(formatIndicesToRange([4, 0, 1, 1, 2], 6), "1-3, 5");
  assert.equal(formatIndicesToRange([0, 1], 2), "");
});
