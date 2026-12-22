import test from "node:test";
import assert from "node:assert/strict";
import { indexPageCount, indexRowsPerPage, summarizeDocuments } from "../src/document-plan.mjs";
import { parsePageRange } from "../src/page-range.mjs";

test("índice considera a altura da página", () => {
  assert.equal(indexRowsPerPage(841.89), 31);
  assert.equal(indexPageCount(31, true), 1);
  assert.equal(indexPageCount(32, true), 2);
  assert.equal(indexPageCount(21, true, 595.28), 2);
  assert.equal(indexPageCount(32, false), 0);
});

test("resumo inclui separadores, frente e verso e índice", () => {
  const items = [
    { pageCount: 5, rangeText: "1-3", size: 100 },
    { pageCount: 2, rangeText: "", size: 200 },
  ];
  assert.deepEqual(summarizeDocuments(items, {
    blankBetween: true, duplexPad: true, indexPages: 1,
  }, parsePageRange), {
    fileCount: 2, totalPages: 8, totalSize: 300, hasInvalidRange: false,
  });
});

test("resumo sinaliza intervalo inválido", () => {
  const summary = summarizeDocuments([{ pageCount: 2, rangeText: "3", size: 12 }], {
    blankBetween: false, duplexPad: false, indexPages: 1,
  }, parsePageRange);
  assert.equal(summary.hasInvalidRange, true);
});
