export function createFileItemRenderer({ state, els, formatBytes, parsePageRange, openPagePicker, moveItem, duplicateItem, removeItem, clearDropIndicators, renderList, recordQueueEdit }) {
  function createItemElement(item, index) {
    const li = document.createElement("li");
    li.className = "file-item";
    li.dataset.id = String(item.id);
    li.draggable = true;

    // Handle
    const handle = document.createElement("div");
    handle.className = "drag-handle";
    handle.title = "Arrastar para reordenar";
    handle.setAttribute("aria-hidden", "true");
    handle.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/>
      <circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/>
      <circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/>
    </svg>`;

    // Sequential order badge
    const badge = document.createElement("span");
    badge.className = "order-badge";
    badge.textContent = String(index + 1);
    badge.title = `Posição ${index + 1} no PDF final`;

    // Thumbnail button (opens visual page picker)
    const thumbBtn = document.createElement("button");
    thumbBtn.type = "button";
    thumbBtn.className = "thumb-wrap";
    thumbBtn.title = "Ver e selecionar páginas deste PDF";
    thumbBtn.setAttribute("aria-label", `Selecionar páginas de ${item.name}`);

    if (item.thumbUrl) {
      const img = document.createElement("img");
      img.src = item.thumbUrl;
      img.alt = `Primeira página de ${item.name}`;
      img.style.transform = item.rotation ? `rotate(${item.rotation}deg)` : "";
      thumbBtn.appendChild(img);
    } else {
      const ph = document.createElement("span");
      ph.className = "thumb-placeholder";
      ph.textContent = "PDF";
      thumbBtn.appendChild(ph);
    }
    thumbBtn.addEventListener("click", () => openPagePicker(item.id));

    // Body
    const body = document.createElement("div");
    body.className = "file-body";

    const nameRow = document.createElement("div");
    nameRow.className = "file-name-row";
    const nameEl = document.createElement("span");
    nameEl.className = "file-name";
    nameEl.textContent = item.name;
    nameEl.title = item.name;
    nameRow.appendChild(nameEl);

    const meta = document.createElement("div");
    meta.className = "file-meta";
    const pageLabel = item.pageCount === 1 ? "1 página" : `${item.pageCount} páginas`;
    const sizeSpan = document.createElement("span");
    sizeSpan.textContent = `${pageLabel} · ${formatBytes(item.size)}`;
    meta.appendChild(sizeSpan);

    if (item.rotation !== 0) {
      const rotPill = document.createElement("span");
      rotPill.className = "rotation-pill";
      rotPill.textContent = `Girado ${item.rotation}°`;
      meta.appendChild(rotPill);
    }

    const rangeRow = document.createElement("div");
    rangeRow.className = "range-row";

    const rangeLabel = document.createElement("label");
    rangeLabel.htmlFor = `range-${item.id}`;
    rangeLabel.textContent = "Páginas:";

    const rangeInput = document.createElement("input");
    rangeInput.id = `range-${item.id}`;
    rangeInput.type = "text";
    rangeInput.className = "range-input";
    rangeInput.placeholder = `1-${item.pageCount} (todas)`;
    rangeInput.value = item.rangeText;
    rangeInput.autocomplete = "off";

    const rangeFeedback = document.createElement("span");
    const initialParse = parsePageRange(item.rangeText, item.pageCount);
    if (!initialParse.ok) {
      rangeInput.classList.add("is-invalid");
      rangeFeedback.className = "range-error";
      rangeFeedback.textContent = initialParse.error;
    } else if (!initialParse.isAll) {
      rangeFeedback.className = "range-summary";
      const c = initialParse.indices.length;
      rangeFeedback.textContent = c === 1 ? "1 página selecionada" : `${c} páginas selecionadas`;
    }

    let rangeEditing = false;
    rangeInput.addEventListener("blur", () => { rangeEditing = false; });
    rangeInput.addEventListener("input", () => {
      if (!rangeEditing) {
        recordQueueEdit();
        rangeEditing = true;
      }
      item.rangeText = rangeInput.value;
      const parsed = parsePageRange(item.rangeText, item.pageCount);
      if (!parsed.ok) {
        rangeInput.classList.add("is-invalid");
        rangeFeedback.className = "range-error";
        rangeFeedback.textContent = parsed.error;
      } else {
        rangeInput.classList.remove("is-invalid");
        if (parsed.isAll) {
          rangeFeedback.className = "range-summary";
          rangeFeedback.textContent = "";
        } else {
          rangeFeedback.className = "range-summary";
          const c = parsed.indices.length;
          rangeFeedback.textContent = c === 1 ? "1 página selecionada" : `${c} páginas selecionadas`;
        }
      }
      updateSummaryAndControls();
    });

    const pickPagesBtn = document.createElement("button");
    pickPagesBtn.type = "button";
    pickPagesBtn.className = "btn btn-ghost btn-sm";
    pickPagesBtn.textContent = "Visualizar";
    pickPagesBtn.addEventListener("click", () => openPagePicker(item.id));

    rangeRow.append(rangeLabel, rangeInput, pickPagesBtn, rangeFeedback);
    body.append(nameRow, meta, rangeRow);

    // Actions
    const actions = document.createElement("div");
    actions.className = "file-actions";

    const moveUpBtn = document.createElement("button");
    moveUpBtn.type = "button";
    moveUpBtn.className = "icon-btn";
    moveUpBtn.title = "Mover para cima";
    moveUpBtn.setAttribute("aria-label", `Mover ${item.name} para cima`);
    moveUpBtn.disabled = index === 0;
    moveUpBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 19V5m0 0l-6 6m6-6l6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    moveUpBtn.addEventListener("click", () => moveItem(index, index - 1));

    const moveDownBtn = document.createElement("button");
    moveDownBtn.type = "button";
    moveDownBtn.className = "icon-btn";
    moveDownBtn.title = "Mover para baixo";
    moveDownBtn.setAttribute("aria-label", `Mover ${item.name} para baixo`);
    moveDownBtn.disabled = index === state.items.length - 1;
    moveDownBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 5v14m0 0l6-6m-6 6l-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    moveDownBtn.addEventListener("click", () => moveItem(index, index + 1));

    const sep = document.createElement("span");
    sep.className = "action-sep";
    sep.setAttribute("aria-hidden", "true");

    const rotateBtn = document.createElement("button");
    rotateBtn.type = "button";
    rotateBtn.className = "icon-btn";
    rotateBtn.title = "Girar 90° no sentido horário";
    rotateBtn.setAttribute("aria-label", `Girar ${item.name} em 90 graus`);
    rotateBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M21 12a9 9 0 11-2.64-6.36" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M21 3v5h-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    rotateBtn.addEventListener("click", () => {
      recordQueueEdit();
      item.rotation = (item.rotation + 90) % 360;
      renderList();
    });

    const dupBtn = document.createElement("button");
    dupBtn.type = "button";
    dupBtn.className = "icon-btn";
    dupBtn.title = "Duplicar arquivo na lista";
    dupBtn.setAttribute("aria-label", `Duplicar ${item.name}`);
    dupBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    dupBtn.addEventListener("click", () => duplicateItem(index));

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "icon-btn icon-btn-danger";
    removeBtn.title = "Remover arquivo";
    removeBtn.setAttribute("aria-label", `Remover ${item.name}`);
    removeBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    removeBtn.addEventListener("click", () => removeItem(item.id));

    actions.append(moveUpBtn, moveDownBtn, sep, rotateBtn, dupBtn, removeBtn);

    // Drag & Drop events for reordering
    li.addEventListener("dragstart", (event) => {
      if (state.isMerging) { event.preventDefault(); return; }
      // Evita arrastar enquanto o usuário edita o campo de intervalo
      if (event.target.closest("input, button")) {
        event.preventDefault();
        return;
      }
      state.draggingId = item.id;
      li.classList.add("is-dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(item.id));
    });

    li.addEventListener("dragend", () => {
      state.draggingId = null;
      clearDropIndicators();
      li.classList.remove("is-dragging");
    });

    li.addEventListener("dragover", (event) => {
      if (state.draggingId === null || state.draggingId === item.id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const rect = li.getBoundingClientRect();
      const isAfter = event.clientY > rect.top + rect.height / 2;
      clearDropIndicators();
      li.classList.add(isAfter ? "drop-after" : "drop-before");
      state.dropTargetId = item.id;
      state.dropAfter = isAfter;
    });

    li.addEventListener("drop", (event) => {
      if (state.draggingId === null || state.draggingId === item.id) return;
      event.preventDefault();
      const fromIndex = state.items.findIndex((x) => x.id === state.draggingId);
      const targetIndex = state.items.findIndex((x) => x.id === item.id);
      if (fromIndex === -1 || targetIndex === -1) return;

      recordQueueEdit();
      const [moved] = state.items.splice(fromIndex, 1);
      let insertIndex = state.items.findIndex((x) => x.id === item.id);
      if (state.dropAfter) insertIndex += 1;
      state.items.splice(insertIndex, 0, moved);

      state.draggingId = null;
      clearDropIndicators();
      renderList();
    });

    li.append(handle, badge, thumbBtn, body, actions);
    return li;
  }

  return createItemElement;
}
