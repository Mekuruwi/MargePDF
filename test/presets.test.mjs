import test from "node:test";
import assert from "node:assert/strict";
import { createPresets } from "../src/presets.mjs";

class Element {
  constructor(options = []) { this.options = options.map((value) => ({ value })); this.value = ""; this.events = {}; }
  addEventListener(name, callback) { this.events[name] = callback; }
  emit(name) { this.events[name]?.({ preventDefault() {} }); }
  replaceChildren() { this.options = []; }
  append(option) { this.options.push(option); }
  focus() {}
}

test("predefinições aplicam opções, salvam e excluem configurações locais", () => {
  const oldDocument = globalThis.document;
  const oldStorage = globalThis.localStorage;
  const storage = new Map();
  globalThis.localStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  globalThis.document = { createElement: () => new Element() };
  try {
    const controls = {
      pageSizeMode: new Element(["original", "a4-portrait"]),
      pageNumberMode: new Element(["none", "simple", "full"]),
      pageNumberPosition: new Element(["bottom-center"]),
      blankBetween: new Element(), duplexPad: new Element(), addBookmarks: new Element(),
    };
    controls.pageNumberPosition.value = "bottom-center";
    const select = new Element(), save = new Element(), remove = new Element();
    const form = new Element(), name = new Element(), cancel = new Element();
    let changes = 0;
    createPresets({ select, save, remove, form, name, cancel, controls, onChange: () => changes++, notify() {} });
    select.value = "print";
    select.emit("change");
    assert.equal(controls.duplexPad.checked, true);
    assert.equal(controls.pageSizeMode.value, "a4-portrait");
    assert.equal(changes, 1);
    save.emit("click");
    name.value = "Minha impressão";
    form.emit("submit");
    assert.equal(remove.disabled, false);
    assert.match([...storage.values()][0], /Minha impressão/);
    remove.emit("click");
    assert.equal(remove.disabled, true);
    assert.equal([...storage.values()][0], "[]");
  } finally {
    globalThis.document = oldDocument;
    globalThis.localStorage = oldStorage;
  }
});
