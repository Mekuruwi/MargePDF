import test from "node:test";
import assert from "node:assert/strict";
import { initializeTheme, normalizeTheme } from "../src/theme.mjs";

test("tema salva a escolha e permite voltar ao sistema", async () => {
  const root = { dataset: {} };
  const select = { addEventListener(_name, callback) { this.change = callback; } };
  const values = new Map([["margepdf.theme", "dark"]]);
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  await initializeTheme({ root, select, storage });
  assert.equal(root.dataset.theme, "dark");
  select.value = "system";
  select.change();
  assert.equal(root.dataset.theme, undefined);
  assert.equal(values.get("margepdf.theme"), "system");
  assert.equal(normalizeTheme("desconhecido"), "system");
});

test("tema desktop usa armazenamento do aplicativo", async () => {
  const root = { dataset: {} };
  const select = { addEventListener(_name, callback) { this.change = callback; } };
  let saved;
  const desktop = { readTheme: async () => "light", writeTheme: async (value) => { saved = value; } };
  await initializeTheme({ root, select, desktop });
  assert.equal(root.dataset.theme, "light");
  select.value = "dark";
  select.change();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(saved, "dark");
});
