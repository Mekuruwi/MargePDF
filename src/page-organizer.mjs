export function createPageOrganizer({ dialog, grid, count, apply, cancel, loadPdf, createPreviews, onApply }) {
  let pages = [];
  let cards = new Map();
  let resources = [];
  let generation = 0;
  let dragged = null;
  let nextKey = 0;

  function close() {
    generation++;
    for (const resource of resources) {
      resource.previews?.dispose();
      void resource.task.destroy().catch(() => {});
    }
    resources = [];
    cards.clear();
    grid.replaceChildren();
    dialog.close();
  }

  function sync() {
    grid.replaceChildren(...pages.map((page, index) => {
      const card = cards.get(page.key);
      card.querySelector(".organizer-position").textContent = `${index + 1}. ${page.name} · pág. ${page.pageIndex + 1}`;
      card.querySelector("[data-move='-1']").disabled = index === 0;
      card.querySelector("[data-move='1']").disabled = index === pages.length - 1;
      return card;
    }));
    count.textContent = `${pages.length} páginas`;
    apply.disabled = !pages.length;
  }

  function move(key, target) {
    const from = pages.findIndex((page) => page.key === key);
    if (from < 0 || target < 0 || target >= pages.length || from === target) return;
    const [page] = pages.splice(from, 1);
    pages.splice(target, 0, page);
    sync();
  }

  function makeCard(page) {
    const card = document.createElement("div");
    card.className = "organizer-card";
    card.draggable = true;
    const preview = document.createElement("div");
    preview.className = "organizer-preview";
    const canvas = document.createElement("canvas");
    canvas.style.aspectRatio = "210 / 297";
    preview.append(canvas);
    const position = document.createElement("span");
    position.className = "organizer-position";
    const actions = document.createElement("div");
    actions.className = "organizer-actions";
    const button = (label, action) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "btn btn-ghost btn-sm";
      el.textContent = label;
      el.addEventListener("click", action);
      actions.append(el);
      return el;
    };
    for (const [delta, label] of [[-1, "←"], [1, "→"]]) {
      const el = button(label, () => {
        move(page.key, pages.findIndex((p) => p.key === page.key) + delta);
        el.focus();
      });
      el.dataset.move = String(delta);
      el.setAttribute("aria-label", delta < 0 ? "Mover para trás" : "Mover para frente");
    }
    button("Girar", () => {
      page.rotation = (page.rotation + 90) % 360;
      canvas.style.transform = `rotate(${page.rotation}deg) scale(${page.rotation % 180 ? 0.68 : 1})`;
    });
    button("Remover", () => {
      pages = pages.filter((p) => p.key !== page.key);
      cards.delete(page.key);
      sync();
    });
    card.addEventListener("dragstart", (event) => {
      dragged = page.key;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(page.key));
    });
    card.addEventListener("dragend", () => { dragged = null; });
    card.addEventListener("dragover", (event) => {
      if (dragged !== null) event.preventDefault();
    });
    card.addEventListener("drop", (event) => {
      if (dragged === null) return;
      event.preventDefault();
      move(dragged, pages.findIndex((p) => p.key === page.key));
      dragged = null;
    });
    card.append(preview, position, actions);
    return { card, canvas };
  }

  async function open(items, plan) {
    const current = ++generation;
    pages = plan.map((page) => ({
      ...page, key: nextKey++, name: items.find((item) => item.id === page.itemId)?.name || "",
    }));
    const canvases = new Map();
    for (const page of pages) {
      const { card, canvas } = makeCard(page);
      cards.set(page.key, card);
      canvases.set(page.key, canvas);
      canvas.style.transform = `rotate(${page.rotation}deg) scale(${page.rotation % 180 ? 0.68 : 1})`;
    }
    sync();
    dialog.showModal();
    for (const item of items) {
      if (current !== generation) return;
      const matching = pages.filter((page) => page.itemId === item.id);
      if (!matching.length) continue;
      const task = loadPdf(item.bytes);
      const resource = { task };
      resources.push(resource);
      try {
        const pdf = await task.promise;
        if (current !== generation) return;
        resource.previews = createPreviews(pdf, grid, item.rotation);
        for (const page of matching) {
          const canvas = canvases.get(page.key);
          if (canvas && cards.has(page.key)) resource.previews.observe(canvas, page.pageIndex + 1);
        }
      } catch (error) {
        if (current === generation) console.warn("Prévia indisponível:", error);
      }
    }
  }

  apply.addEventListener("click", () => {
    if (!pages.length) return;
    const plan = pages.map(({ itemId, pageIndex, rotation }) => ({ itemId, pageIndex, rotation }));
    close();
    onApply(plan);
  });
  cancel.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  return { open };
}
