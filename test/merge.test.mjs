import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { createMerger } from "../src/merge.mjs";
import { parsePageRange } from "../src/page-range.mjs";
import { indexPageCount, summarizeDocuments } from "../src/document-plan.mjs";
import { outputDocuments } from "../src/editing.mjs";

test("mesclagem gera índice e separadores conforme o resumo", async () => {
  const source = await PDFDocument.create();
  source.addPage([300, 400]);
  const bytes = await source.save();
  const printed = await PDFDocument.create();
  printed.addPage([300, 400]).drawText("Documento de teste");
  const printedBytes = await printed.save();
  const state = {
    items: Array.from({ length: 21 }, (_, i) => ({
      name: `Documento ${i + 1}.pdf`, bytes: i % 2 ? printedBytes : bytes,
      pageCount: 1, rangeText: "", rotation: 90, size: bytes.length,
    })),
    isMerging: false,
  };
  const els = {
    docTitle: { value: "Teste" }, outputName: { value: "teste" },
    pageSizeMode: { value: "a4-landscape" }, pageNumberMode: { value: "full" },
    pageNumberPosition: { value: "bottom-center" }, blankBetween: { checked: true },
    duplexPad: { checked: true }, addBookmarks: { checked: true },
    progressWrap: {}, progressBar: { style: {} }, progressLabel: {},
  };
  const getIndexPageCount = (count) => indexPageCount(count, true, 595.28);
  const computeSummary = () => summarizeDocuments(state.items, {
    blankBetween: true, duplexPad: true, indexPages: getIndexPageCount(state.items.length),
  }, parsePageRange);
  const messages = [];
  let output;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  try {
    URL.createObjectURL = (blob) => { output = blob; return "blob:test"; };
    URL.revokeObjectURL = () => {};
    globalThis.document = {
      createElement: () => ({ click() {}, remove() {} }),
      body: { appendChild() {} },
    };
    globalThis.window = { setTimeout() {} };
    const merge = createMerger({
      PDFDocument, StandardFonts, rgb, degrees, PAGE_SIZES: { "a4-landscape": [841.89, 595.28] },
      state, els, computeSummary, updateSummaryAndControls() {},
      showToast: (message, type) => messages.push({ message, type }), parsePageRange, getIndexPageCount,
    });
    await merge();
    assert.ok(output, JSON.stringify(messages));
    const result = await PDFDocument.load(await output.arrayBuffer());
    assert.equal(result.getPageCount(), computeSummary().totalPages);
    assert.equal(result.getPageCount(), 64);
    assert.equal(result.getTitle(), "Teste");
    assert.equal(state.isMerging, false);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  }
});

test("cancelamento interrompe antes de gerar download", async () => {
  const state = { items: [{}], isMerging: false };
  const messages = [];
  let created = false;
  const merge = createMerger({
    PDFDocument: { create() { created = true; } }, state, els: {
      progressWrap: {}, progressBar: { style: {} }, progressLabel: {},
    },
    computeSummary: () => ({ hasInvalidRange: false }),
    updateSummaryAndControls() {}, showToast: (message) => messages.push(message),
  });
  const originalWindow = globalThis.window;
  globalThis.window = { setTimeout() {} };
  try {
    const pending = merge();
    state.cancelRequested = true;
    await pending;
    assert.equal(created, false);
    assert.equal(state.isMerging, false);
    assert.equal(state.cancelRequested, false);
    assert.deepEqual(messages, ["Processamento cancelado."]);
  } finally {
    globalThis.window = originalWindow;
  }
});

test("mesclagem respeita páginas intercaladas e rotações do organizador", async () => {
  const a = await PDFDocument.create();
  a.addPage([100, 200]);
  a.addPage([110, 210]);
  const b = await PDFDocument.create();
  b.addPage([120, 220]);
  const state = { items: [
    { id: 1, name: "A", bytes: await a.save(), pageCount: 2, rotation: 0, rangeText: "" },
    { id: 2, name: "B", bytes: await b.save(), pageCount: 1, rotation: 0, rangeText: "" },
  ], pagePlan: [
    { itemId: 1, pageIndex: 1, rotation: 90 },
    { itemId: 2, pageIndex: 0, rotation: 0 },
    { itemId: 1, pageIndex: 0, rotation: 0 },
  ] };
  const els = {
    docTitle: { value: "" }, outputName: { value: "teste" }, pageSizeMode: { value: "original" },
    pageNumberMode: { value: "none" }, pageNumberPosition: { value: "bottom-center" },
    blankBetween: { checked: false }, duplexPad: { checked: false }, addBookmarks: { checked: false },
    progressWrap: {}, progressBar: { style: {} }, progressLabel: {},
  };
  let output;
  const createUrl = URL.createObjectURL;
  const revokeUrl = URL.revokeObjectURL;
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  try {
    URL.createObjectURL = (blob) => { output = blob; return "blob:test"; };
    URL.revokeObjectURL = () => {};
    globalThis.document = { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } };
    globalThis.window = { setTimeout() {} };
    const merge = createMerger({
      PDFDocument, StandardFonts, rgb, degrees, PAGE_SIZES: {}, state, els,
      computeSummary: () => ({ hasInvalidRange: false }), updateSummaryAndControls() {},
      showToast() {}, parsePageRange, getIndexPageCount: () => 0,
      getDocuments: () => outputDocuments(state.items, state.pagePlan, parsePageRange),
    });
    await merge();
    assert.ok(output);
    const result = await PDFDocument.load(await output.arrayBuffer());
    assert.deepEqual(result.getPages().map((p) => [p.getWidth(), p.getRotation().angle]), [[110, 90], [120, 0], [100, 0]]);
  } finally {
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  }
});
