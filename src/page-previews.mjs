// Limit concurrent PDF loads when many files are added at once.
export function createPreviewQueue(limit = 2) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError("Invalid queue limit");
  const pending = [];
  let active = 0;
  function drain() {
    while (active < limit && pending.length) {
      const { task, resolve, reject } = pending.shift();
      active++;
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        active--;
        drain();
      });
    }
  }
  return (task) => new Promise((resolve, reject) => {
    pending.push({ task, resolve, reject });
    drain();
  });
}

// Render nearby pages one at a time. Release off-screen canvases to limit memory.
export function createLazyPageRenderer(pdf, root, rotation = 0) {
  const entries = new Map();
  const pending = new Set();
  let disposed = false;
  let running = false;
  let activeTask = null;

  function release(entry) {
    entry.canvas.width = 0;
    entry.canvas.height = 0;
    entry.rendered = false;
  }

  async function drain() {
    if (running || disposed) return;
    running = true;
    try {
      while (pending.size && !disposed) {
        const entry = pending.values().next().value;
        pending.delete(entry);
        if (!entry.visible || entry.rendered) continue;
        try {
          const page = await pdf.getPage(entry.pageNumber);
          if (disposed || !entry.visible) continue;
          const viewport = page.getViewport({ scale: 0.32, rotation: (page.rotate + rotation + entry.rotation) % 360 });
          entry.canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
          entry.canvas.width = Math.max(1, Math.round(viewport.width));
          entry.canvas.height = Math.max(1, Math.round(viewport.height));
          activeTask = page.render({ canvas: entry.canvas, viewport });
          await activeTask.promise;
          if (!disposed && entry.visible) entry.rendered = true;
          else release(entry);
        } catch (error) {
          release(entry);
          if (!disposed && error?.name !== "RenderingCancelledException") {
            console.warn("Não foi possível renderizar a página:", error);
          }
        } finally {
          activeTask = null;
        }
      }
    } finally {
      running = false;
    }
  }

  const observer = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((changes) => {
      for (const change of changes) {
        const entry = entries.get(change.target);
        if (!entry) continue;
        entry.visible = change.isIntersecting;
        if (entry.visible) pending.add(entry);
        else {
          pending.delete(entry);
          if (entry.rendered) release(entry);
        }
      }
      void drain();
    }, { root, rootMargin: "300px" })
    : null;

  return {
    observe(canvas, pageNumber, extraRotation = 0) {
      if (disposed) return;
      canvas.style.aspectRatio = "210 / 297";
      const entry = { canvas, pageNumber, rotation: extraRotation, visible: !observer, rendered: false };
      entries.set(canvas, entry);
      if (observer) observer.observe(canvas);
      else {
        pending.add(entry);
        void drain();
      }
    },
    dispose() {
      disposed = true;
      observer?.disconnect();
      activeTask?.cancel();
      pending.clear();
      entries.clear();
    },
  };
}
