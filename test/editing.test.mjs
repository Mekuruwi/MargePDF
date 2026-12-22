import test from "node:test";
import assert from "node:assert/strict";
import { createEditHistory, makePagePlan, outputSections, outputDocuments } from "../src/editing.mjs";
import { parsePageRange } from "../src/page-range.mjs";

const items = [
  { id: 1, name: "A", pageCount: 3, rangeText: "3,1", rotation: 90, bytes: new Uint8Array([1]) },
  { id: 2, name: "B", pageCount: 2, rangeText: "", rotation: 0, bytes: new Uint8Array([2]) },
];

test("histórico restaura alterações sem copiar os bytes e descarta refazer após edição", () => {
  const history = createEditHistory();
  const state = { items: items.map((item) => ({ ...item })), pagePlan: null };
  history.record(state);
  state.items[0].rotation = 180;
  const previous = history.undo(state);
  assert.equal(previous.items[0].rotation, 90);
  assert.equal(previous.items[0].bytes, state.items[0].bytes);
  assert.equal(history.redo(previous).items[0].rotation, 180);
  history.undo(state);
  history.record(previous);
  assert.equal(history.canRedo, false);
});

test("organização preserva ordem, rotações e sequências entre arquivos", () => {
  const plan = makePagePlan(items, parsePageRange);
  assert.deepEqual(plan.map((p) => [p.itemId, p.pageIndex]), [[1, 2], [1, 0], [2, 0], [2, 1]]);
  const reordered = [plan[2], { ...plan[0], rotation: 90 }, plan[1], plan[3]];
  const sections = outputSections(items, reordered, parsePageRange);
  assert.deepEqual(sections.map((s) => [s.id, s.rotation, s.indices]), [
    [2, 0, [0]], [1, 180, [2]], [1, 90, [0]], [2, 0, [1]],
  ]);
  assert.deepEqual(outputDocuments(items, reordered, parsePageRange).map((s) => s.rangeText), ["1", "3", "1", "2"]);
});

test("páginas consecutivas do mesmo arquivo são agrupadas", () => {
  const plan = makePagePlan(items, parsePageRange);
  assert.deepEqual(outputSections(items, plan, parsePageRange).map((s) => s.indices), [[2, 0], [0, 1]]);
});
