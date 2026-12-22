import test from "node:test";
import assert from "node:assert/strict";
import { createLazyPageRenderer, createPreviewQueue } from "../src/page-previews.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("fila limita tarefas simultâneas e continua após erros", async () => {
  const queue = createPreviewQueue(1);
  let finish;
  const order = [];
  const first = queue(() => new Promise((resolve) => { finish = resolve; order.push(1); }));
  const second = queue(() => { order.push(2); throw new Error("falha"); });
  const rejected = assert.rejects(second, /falha/);
  const third = queue(() => { order.push(3); return 3; });
  await tick();
  assert.deepEqual(order, [1]);
  finish();
  await first;
  await rejected;
  assert.equal(await third, 3);
  assert.deepEqual(order, [1, 2, 3]);
});

test("prévia renderiza páginas visíveis e libera as que saem da área", async () => {
  const original = globalThis.IntersectionObserver;
  let observer;
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  const rendered = [];
  const pdf = {
    async getPage(number) {
      return {
        rotate: 0,
        getViewport: () => ({ width: 100, height: 150 }),
        render: () => { rendered.push(number); return { promise: Promise.resolve(), cancel() {} }; },
      };
    },
  };
  const canvas = () => ({ style: {}, width: 0, height: 0 });
  const first = canvas();
  const second = canvas();
  try {
    const previews = createLazyPageRenderer(pdf, {});
    previews.observe(first, 1);
    previews.observe(second, 2);
    assert.deepEqual(rendered, []);
    observer.callback([{ target: first, isIntersecting: true }]);
    await tick();
    assert.deepEqual(rendered, [1]);
    assert.equal(first.width, 100);
    observer.callback([{ target: first, isIntersecting: false }, { target: second, isIntersecting: true }]);
    await tick();
    assert.equal(first.width, 0);
    assert.deepEqual(rendered, [1, 2]);
    previews.dispose();
    assert.equal(observer.disconnected, true);
  } finally {
    globalThis.IntersectionObserver = original;
  }
});
