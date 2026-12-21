import * as pdfjsLib from "./vendor/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";

const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;

const PAGE_SIZES = {
  "a4-portrait": [595.28, 841.89],
  "a4-landscape": [841.89, 595.28],
  "letter-portrait": [612, 792],
};

const state = {
  items: [],
  nextId: 1,
  draggingId: null,
  dropTargetId: null,
  dropAfter: false,
  isMerging: false,
  pickerItemId: null,
  pickerSelection: new Set(),
};

const els = {
  fileInput: document.getElementById("fileInput"),
  addFilesBtn: document.getElementById("addFilesBtn"),
  heroPickBtn: document.getElementById("heroPickBtn"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  emptyDropzone: document.getElementById("emptyDropzone"),
  inlineDropzone: document.getElementById("inlineDropzone"),
  queueSection: document.getElementById("queueSection"),
  queueCountLabel: document.getElementById("queueCountLabel"),
  fileList: document.getElementById("fileList"),
  dragOverlay: document.getElementById("dragOverlay"),
  outputName: document.getElementById("outputName"),
  pageSizeMode: document.getElementById("pageSizeMode"),
  pageNumberMode: document.getElementById("pageNumberMode"),
  pageNumberPositionWrap: document.getElementById("pageNumberPositionWrap"),
  pageNumberPosition: document.getElementById("pageNumberPosition"),
  blankBetween: document.getElementById("blankBetween"),
  duplexPad: document.getElementById("duplexPad"),
  addBookmarks: document.getElementById("addBookmarks"),
  docTitle: document.getElementById("docTitle"),
  summaryFiles: document.getElementById("summaryFiles"),
  summaryPages: document.getElementById("summaryPages"),
  summarySize: document.getElementById("summarySize"),
  progressWrap: document.getElementById("progressWrap"),
  progressBar: document.getElementById("progressBar"),
  progressLabel: document.getElementById("progressLabel"),
  mergeBtn: document.getElementById("mergeBtn"),
  mergeHint: document.getElementById("mergeHint"),
  toastStack: document.getElementById("toastStack"),
  pickerDialog: document.getElementById("pagePickerDialog"),
  pickerTitle: document.getElementById("pickerTitle"),
  pickerSubtitle: document.getElementById("pickerSubtitle"),
  pickerGrid: document.getElementById("pickerGrid"),
  pickerCount: document.getElementById("pickerCount"),
  pickerSelectAll: document.getElementById("pickerSelectAll"),
  pickerSelectNone: document.getElementById("pickerSelectNone"),
  pickerCloseBtn: document.getElementById("pickerCloseBtn"),
  pickerCancelBtn: document.getElementById("pickerCancelBtn"),
  pickerApplyBtn: document.getElementById("pickerApplyBtn"),
  updateBanner: document.getElementById("updateBanner"),
  updateBannerTitle: document.getElementById("updateBannerTitle"),
  updateBannerSub: document.getElementById("updateBannerSub"),
  updateDownloadBtn: document.getElementById("updateDownloadBtn"),
  updateDismissBtn: document.getElementById("updateDismissBtn"),
  appVersionLabel: document.getElementById("appVersionLabel"),
  checkUpdateBtn: document.getElementById("checkUpdateBtn"),
};

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast${type === "success" ? " is-success" : type === "error" ? " is-error" : ""}`;
  toast.textContent = message;
  els.toastStack.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 4200);
}

/**
 * Converte string de intervalo ("1-3, 5, 7-9") em índices 0-based.
 * Se vazia, retorna todas as páginas [0 .. totalPages - 1].
 */
function parsePageRange(raw, totalPages) {
  const cleaned = (raw || "").trim();
  if (!cleaned) {
    return {
      ok: true,
      indices: Array.from({ length: totalPages }, (_, i) => i),
      isAll: true,
    };
  }

  const normalized = cleaned.toLowerCase();
  if (normalized === "todas" || normalized === "all" || normalized === "*") {
    return {
      ok: true,
      indices: Array.from({ length: totalPages }, (_, i) => i),
      isAll: true,
    };
  }

  const tokens = cleaned.split(/[,;]+/).map((t) => t.trim()).filter(Boolean);
  if (!tokens.length) {
    return { ok: false, error: "Informe um intervalo válido, ex.: 1-3, 5" };
  }

  const indices = [];
  for (const token of tokens) {
    const singleMatch = /^(\d+)$/.exec(token);
    if (singleMatch) {
      const p = Number(singleMatch[1]);
      if (p < 1 || p > totalPages) {
        return { ok: false, error: `Página ${p} fora do limite (1–${totalPages})` };
      }
      indices.push(p - 1);
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return { ok: false, error: `Intervalo ${start}-${end} fora do limite (1–${totalPages})` };
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        indices.push(p - 1);
      }
      continue;
    }

    return { ok: false, error: `Formato inválido: "${token}". Use ex.: 1-3, 5` };
  }

  if (!indices.length) {
    return { ok: false, error: "Nenhuma página selecionada" };
  }

  return { ok: true, indices, isAll: false };
}

/**
 * Formata um conjunto de índices 0-based em uma string compacta 1-based ("1-3, 5").
 */
function formatIndicesToRange(indices, totalPages) {
  const uniqueSorted = [...new Set(indices)].sort((a, b) => a - b);
  if (uniqueSorted.length === totalPages) return "";
  if (!uniqueSorted.length) return "";

  const parts = [];
  let start = uniqueSorted[0];
  let prev = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i++) {
    const cur = uniqueSorted[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    parts.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
    start = cur;
    prev = cur;
  }
  parts.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
  return parts.join(", ");
}

function getIndexPageCount(itemCount) {
  if (!els.addBookmarks.checked || itemCount === 0) return 0;
  // ~28 linhas por página de índice
  return Math.max(1, Math.ceil(itemCount / 28));
}

function computeSummary() {
  const items = state.items;
  let totalPages = 0;
  let totalSize = 0;
  let hasInvalidRange = false;

  const blankBetween = els.blankBetween.checked;
  const duplexPad = els.duplexPad.checked;

  items.forEach((item, idx) => {
    totalSize += item.size;
    const parsed = parsePageRange(item.rangeText, item.pageCount);
    if (!parsed.ok) {
      hasInvalidRange = true;
      return;
    }
    let count = parsed.indices.length;
    if (duplexPad && count % 2 === 1) count += 1;
    totalPages += count;
    if (blankBetween && idx < items.length - 1) totalPages += 1;
  });

  if (items.length > 0 && !hasInvalidRange) {
    totalPages += getIndexPageCount(items.length);
  }

  return {
    fileCount: items.length,
    totalPages,
    totalSize,
    hasInvalidRange,
  };
}

function updateSummaryAndControls() {
  const summary = computeSummary();
  const hasFiles = summary.fileCount > 0;

  els.emptyDropzone.hidden = hasFiles;
  els.queueSection.hidden = !hasFiles;
  els.clearAllBtn.disabled = !hasFiles || state.isMerging;

  els.queueCountLabel.textContent =
    summary.fileCount === 1 ? "1 arquivo" : `${summary.fileCount} arquivos`;

  els.summaryFiles.textContent = String(summary.fileCount);
  els.summaryPages.textContent = summary.hasInvalidRange ? "—" : String(summary.totalPages);
  els.summarySize.textContent = formatBytes(summary.totalSize);

  const canMerge = hasFiles && !summary.hasInvalidRange && !state.isMerging;
  els.mergeBtn.disabled = !canMerge;

  if (!hasFiles) {
    els.mergeHint.textContent = "Adicione pelo menos 1 arquivo PDF válido para gerar a saída.";
  } else if (summary.hasInvalidRange) {
    els.mergeHint.textContent = "Corrija o intervalo de páginas destacado em vermelho para continuar.";
  } else if (state.isMerging) {
    els.mergeHint.textContent = "Processando no navegador…";
  } else if (summary.fileCount === 1) {
    els.mergeHint.textContent = "Você pode gerar a versão ajustada ou adicionar mais PDFs.";
  } else {
    els.mergeHint.textContent = "Os arquivos serão unidos exatamente na ordem numerada à esquerda.";
  }

  els.pageNumberPositionWrap.hidden = els.pageNumberMode.value === "none";
}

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

  rangeInput.addEventListener("input", () => {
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

function clearDropIndicators() {
  els.fileList.querySelectorAll(".drop-before, .drop-after").forEach((el) => {
    el.classList.remove("drop-before", "drop-after");
  });
}

function renderList() {
  els.fileList.innerHTML = "";
  state.items.forEach((item, index) => {
    els.fileList.appendChild(createItemElement(item, index));
  });
  updateSummaryAndControls();
}

function moveItem(fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= state.items.length || fromIndex === toIndex) return;
  const [moved] = state.items.splice(fromIndex, 1);
  state.items.splice(toIndex, 0, moved);
  renderList();
}

function duplicateItem(index) {
  const src = state.items[index];
  if (!src) return;
  const copy = {
    ...src,
    id: state.nextId++,
  };
  state.items.splice(index + 1, 0, copy);
  renderList();
  showToast(`Duplicado: ${src.name}`);
}

function removeItem(id) {
  const index = state.items.findIndex((x) => x.id === id);
  if (index === -1) return;
  const [removed] = state.items.splice(index, 1);
  renderList();
  showToast(`Removido: ${removed.name}`);
}

function sortItems(mode) {
  if (state.items.length < 2) return;
  const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

  switch (mode) {
    case "name-asc":
      state.items.sort((a, b) => collator.compare(a.name, b.name));
      break;
    case "name-desc":
      state.items.sort((a, b) => collator.compare(b.name, a.name));
      break;
    case "size-asc":
      state.items.sort((a, b) => a.size - b.size);
      break;
    case "size-desc":
      state.items.sort((a, b) => b.size - a.size);
      break;
    case "date-asc":
      state.items.sort((a, b) => a.lastModified - b.lastModified);
      break;
    case "date-desc":
      state.items.sort((a, b) => b.lastModified - a.lastModified);
      break;
    case "reverse":
      state.items.reverse();
      break;
    default:
      return;
  }
  renderList();
}

async function renderFirstPageThumbnail(bytes) {
  let loadingTask = null;
  try {
    loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
    if (typeof loadingTask.destroy === "function") {
      await loadingTask.destroy();
    }
    return dataUrl;
  } catch (err) {
    console.warn("Não foi possível gerar miniatura:", err);
    if (loadingTask && typeof loadingTask.destroy === "function") {
      loadingTask.destroy().catch(() => {});
    }
    return null;
  }
}

async function addFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  let added = 0;
  let skipped = 0;

  for (const file of files) {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      skipped++;
      continue;
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);

      let pageCount = 0;
      try {
        const doc = await PDFDocument.load(bytes);
        pageCount = doc.getPageCount();
      } catch (loadErr) {
        const msg = String(loadErr?.message || "").toLowerCase();
        if (msg.includes("encrypt") || msg.includes("password")) {
          showToast(`"${file.name}" está protegido por senha. Remova a senha antes de juntar.`, "error");
        } else {
          showToast(`Não foi possível abrir "${file.name}". Verifique se o PDF não está corrompido.`, "error");
        }
        continue;
      }

      if (pageCount === 0) {
        showToast(`"${file.name}" não contém páginas.`, "error");
        continue;
      }

      const item = {
        id: state.nextId++,
        name: file.name,
        size: file.size,
        lastModified: file.lastModified || 0,
        bytes,
        pageCount,
        rangeText: "",
        rotation: 0,
        thumbUrl: null,
      };
      state.items.push(item);
      added++;

      // Gera miniatura em segundo plano para manter a interface responsiva
      renderFirstPageThumbnail(bytes).then((url) => {
        if (!url) return;
        item.thumbUrl = url;
        const imgHost = els.fileList.querySelector(`.file-item[data-id="${item.id}"] .thumb-wrap`);
        if (imgHost) {
          imgHost.innerHTML = "";
          const img = document.createElement("img");
          img.src = url;
          img.alt = `Primeira página de ${item.name}`;
          img.style.transform = item.rotation ? `rotate(${item.rotation}deg)` : "";
          imgHost.appendChild(img);
        }
      });
    } catch (err) {
      console.error(err);
      showToast(`Erro ao ler "${file.name}".`, "error");
    }
  }

  if (added > 0) {
    renderList();
    showToast(
      added === 1 ? "1 PDF adicionado à lista." : `${added} PDFs adicionados à lista.`,
      "success"
    );
  }
  if (skipped > 0) {
    showToast(
      skipped === 1
        ? "1 arquivo ignorado porque não é PDF."
        : `${skipped} arquivos ignorados porque não são PDFs.`,
      "error"
    );
  }
}

/* Visual Page Picker */
let activePickerTask = null;

async function destroyActivePickerTask() {
  if (activePickerTask) {
    const task = activePickerTask;
    activePickerTask = null;
    try {
      if (typeof task.destroy === "function") {
        await task.destroy();
      }
    } catch {
      // ignora erro de cleanup ao fechar o modal
    }
  }
}

async function openPagePicker(itemId) {
  const item = state.items.find((x) => x.id === itemId);
  if (!item) return;

  state.pickerItemId = itemId;
  const parsed = parsePageRange(item.rangeText, item.pageCount);
  state.pickerSelection = new Set(
    parsed.ok ? parsed.indices : Array.from({ length: item.pageCount }, (_, i) => i)
  );

  els.pickerTitle.textContent = item.name;
  els.pickerSubtitle.textContent = `${item.pageCount} páginas — clique para marcar ou desmarcar`;
  els.pickerGrid.innerHTML = `<p class="muted" style="grid-column:1/-1;margin:20px 0;text-align:center;">Renderizando páginas…</p>`;
  updatePickerCount();
  els.pickerDialog.showModal();

  try {
    await destroyActivePickerTask();
    const loadingTask = pdfjsLib.getDocument({ data: item.bytes.slice() });
    activePickerTask = loadingTask;
    const pdf = await loadingTask.promise;

    if (state.pickerItemId !== itemId) return;

    els.pickerGrid.innerHTML = "";
    const maxPreviewPages = Math.min(pdf.numPages, 120);

    for (let pageNum = 1; pageNum <= maxPreviewPages; pageNum++) {
      if (state.pickerItemId !== itemId) return;
      const idx = pageNum - 1;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `page-card${state.pickerSelection.has(idx) ? " is-selected" : ""}`;
      card.dataset.index = String(idx);

      const check = document.createElement("span");
      check.className = "page-card-check";
      check.textContent = "✓";

      const canvas = document.createElement("canvas");
      const label = document.createElement("span");
      label.className = "page-card-num";
      label.textContent = `Pág. ${pageNum}`;

      card.append(check, canvas, label);
      card.addEventListener("click", () => {
        if (state.pickerSelection.has(idx)) {
          state.pickerSelection.delete(idx);
          card.classList.remove("is-selected");
        } else {
          state.pickerSelection.add(idx);
          card.classList.add("is-selected");
        }
        updatePickerCount();
      });

      els.pickerGrid.appendChild(card);

      // Renderiza em sequência leve para não travar o diálogo
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 0.32, rotation: (page.rotate + item.rotation) % 360 });
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    }

    if (pdf.numPages > maxPreviewPages) {
      const note = document.createElement("p");
      note.className = "muted";
      note.style.cssText = "grid-column:1/-1;text-align:center;font-size:12.5px;";
      note.textContent = `Mostrando as primeiras ${maxPreviewPages} de ${pdf.numPages} páginas. Para páginas além desse limite, use o campo "Páginas:".`;
      els.pickerGrid.appendChild(note);
    }
  } catch (err) {
    console.error(err);
    els.pickerGrid.innerHTML = `<p class="muted" style="grid-column:1/-1;text-align:center;">Não foi possível renderizar a prévia deste arquivo.</p>`;
  }
}

function updatePickerCount() {
  const n = state.pickerSelection.size;
  els.pickerCount.textContent =
    n === 1 ? "1 página selecionada" : `${n} páginas selecionadas`;
  els.pickerApplyBtn.disabled = n === 0;
}

async function closePagePicker() {
  els.pickerDialog.close();
  state.pickerItemId = null;
  await destroyActivePickerTask();
}

/* PDF Merge */
function setProgress(percent, label) {
  els.progressWrap.hidden = false;
  els.progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  els.progressLabel.textContent = label;
}

function sanitizeFilename(name) {
  const trimmed = (name || "").trim().replace(/\.pdf$/i, "");
  const clean = trimmed.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").trim();
  return clean || "documentos-unidos";
}

function truncateText(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

async function addIndexPages(mergedDoc, entries, font, boldFont, defaultSize) {
  const [pageW, pageH] = defaultSize || [595.28, 841.89];
  const marginX = 52;
  const topY = pageH - 64;
  const rowHeight = 22;
  const rowsPerPage = Math.max(10, Math.floor((topY - 80) / rowHeight));
  const totalIndexPages = Math.max(1, Math.ceil(entries.length / rowsPerPage));

  const pages = [];
  for (let p = 0; p < totalIndexPages; p++) {
    const page = mergedDoc.addPage([pageW, pageH]);
    pages.push(page);

    page.drawText(p === 0 ? "Índice de documentos" : "Índice de documentos (cont.)", {
      x: marginX,
      y: topY,
      size: p === 0 ? 19 : 14,
      font: boldFont,
      color: rgb(0.09, 0.13, 0.19),
    });

    page.drawLine({
      start: { x: marginX, y: topY - 14 },
      end: { x: pageW - marginX, y: topY - 14 },
      thickness: 1,
      color: rgb(0.83, 0.85, 0.89),
    });

    const slice = entries.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    let y = topY - 40;
    slice.forEach((entry, idx) => {
      const globalIdx = p * rowsPerPage + idx + 1;
      const title = truncateText(`${globalIdx}. ${entry.name}`, 62);
      const startLabel = `Pág. ${entry.startPage}`;
      const startWidth = font.widthOfTextAtSize(startLabel, 10.5);

      page.drawText(title, {
        x: marginX,
        y,
        size: 10.5,
        font,
        color: rgb(0.16, 0.21, 0.28),
      });
      page.drawText(startLabel, {
        x: pageW - marginX - startWidth,
        y,
        size: 10.5,
        font: boldFont,
        color: rgb(0.12, 0.34, 0.63),
      });
      y -= rowHeight;
    });
  }

  return pages;
}

async function mergePdfs() {
  if (!state.items.length || state.isMerging) return;

  const summary = computeSummary();
  if (summary.hasInvalidRange) {
    showToast("Corrija os intervalos de páginas inválidos antes de juntar.", "error");
    return;
  }

  state.isMerging = true;
  updateSummaryAndControls();
  setProgress(5, "Iniciando documento final…");

  try {
    const mergedDoc = await PDFDocument.create();
    const docTitle = els.docTitle.value.trim();
    if (docTitle) mergedDoc.setTitle(docTitle);
    mergedDoc.setProducer("MargePDF (navegador)");
    mergedDoc.setCreator("MargePDF");

    const font = await mergedDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await mergedDoc.embedFont(StandardFonts.HelveticaBold);

    const pageSizeMode = els.pageSizeMode.value;
    const targetSize = PAGE_SIZES[pageSizeMode] || null;
    const blankBetween = els.blankBetween.checked;
    const duplexPad = els.duplexPad.checked;
    const wantIndex = els.addBookmarks.checked;
    const pageNumberMode = els.pageNumberMode.value;
    const pageNumberPosition = els.pageNumberPosition.value;

    // Pré-calcula páginas iniciais para o índice
    const indexPageCount = wantIndex ? getIndexPageCount(state.items.length) : 0;
    const indexEntries = [];
    let runningPage = indexPageCount + 1;

    const plannedItems = state.items.map((item, idx) => {
      const parsed = parsePageRange(item.rangeText, item.pageCount);
      indexEntries.push({ name: item.name, startPage: runningPage });
      let count = parsed.indices.length;
      if (duplexPad && count % 2 === 1) count += 1;
      runningPage += count;
      if (blankBetween && idx < state.items.length - 1) runningPage += 1;
      return { item, indices: parsed.indices };
    });

    if (wantIndex) {
      setProgress(10, "Gerando página de índice…");
      await addIndexPages(mergedDoc, indexEntries, font, boldFont, targetSize);
    }

    for (let i = 0; i < plannedItems.length; i++) {
      const { item, indices } = plannedItems[i];
      const pct = 12 + Math.round(((i + 0.5) / plannedItems.length) * 72);
      setProgress(pct, `Adicionando (${i + 1}/${plannedItems.length}): ${item.name}`);

      const srcDoc = await PDFDocument.load(item.bytes);

      if (!targetSize) {
        const copiedPages = await mergedDoc.copyPages(srcDoc, indices);
        for (const page of copiedPages) {
          if (item.rotation) {
            const currentRot = page.getRotation().angle || 0;
            page.setRotation(degrees((currentRot + item.rotation) % 360));
          }
          mergedDoc.addPage(page);
        }
      } else {
        const [targetW, targetH] = targetSize;
        for (const pageIndex of indices) {
          const srcPage = srcDoc.getPage(pageIndex);
          const embedded = await mergedDoc.embedPage(srcPage);
          const newPage = mergedDoc.addPage([targetW, targetH]);
          const srcRot = ((srcPage.getRotation().angle || 0) + item.rotation) % 360;
          const isQuarterTurn = srcRot === 90 || srcRot === 270;

          const drawW = isQuarterTurn ? embedded.height : embedded.width;
          const drawH = isQuarterTurn ? embedded.width : embedded.height;
          const scale = Math.min((targetW - 24) / drawW, (targetH - 24) / drawH);
          const w = embedded.width * scale;
          const h = embedded.height * scale;

          // Calcula origem para manter o conteúdo centralizado mesmo após rotação
          let x = (targetW - w) / 2;
          let y = (targetH - h) / 2;
          if (srcRot === 90) {
            x = (targetW + h) / 2;
            y = (targetH - w) / 2;
          } else if (srcRot === 180) {
            x = (targetW + w) / 2;
            y = (targetH + h) / 2;
          } else if (srcRot === 270) {
            x = (targetW - h) / 2;
            y = (targetH + w) / 2;
          }

          newPage.drawPage(embedded, {
            x,
            y,
            width: w,
            height: h,
            rotate: degrees(srcRot),
          });
        }
      }

      const addedCount = indices.length;
      const lastPage = mergedDoc.getPage(mergedDoc.getPageCount() - 1);
      const blankSize = targetSize || [lastPage.getWidth(), lastPage.getHeight()];

      if (duplexPad && addedCount % 2 === 1) {
        mergedDoc.addPage(blankSize);
      }

      if (blankBetween && i < plannedItems.length - 1) {
        mergedDoc.addPage(blankSize);
      }
    }

    if (pageNumberMode !== "none") {
      setProgress(88, "Aplicando numeração de páginas…");
      const allPages = mergedDoc.getPages();
      const total = allPages.length;
      allPages.forEach((page, idx) => {
        const num = idx + 1;
        let text = String(num);
        if (pageNumberMode === "fraction") text = `${num} / ${total}`;
        if (pageNumberMode === "full") text = `Página ${num} de ${total}`;

        const fontSize = 9.5;
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        const pageW = page.getWidth();
        let x = (pageW - textWidth) / 2;
        if (pageNumberPosition === "bottom-right") x = pageW - textWidth - 28;
        if (pageNumberPosition === "bottom-left") x = 28;

        page.drawText(text, {
          x,
          y: 18,
          size: fontSize,
          font,
          color: rgb(0.32, 0.38, 0.46),
        });
      });
    }

    setProgress(95, "Finalizando arquivo PDF…");
    const pdfBytes = await mergedDoc.save();
    const blob = new Blob([pdfBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const filename = `${sanitizeFilename(els.outputName.value)}.pdf`;

    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);

    setProgress(100, `Pronto! Download iniciado: ${filename}`);
    showToast(`PDF gerado com sucesso: ${filename}`, "success");
  } catch (err) {
    console.error("Erro ao juntar PDFs:", err);
    showToast("Ocorreu um erro ao gerar o PDF. Tente novamente.", "error");
    els.progressWrap.hidden = true;
  } finally {
    state.isMerging = false;
    updateSummaryAndControls();
    window.setTimeout(() => {
      if (!state.isMerging) els.progressWrap.hidden = true;
    }, 2600);
  }
}

/* Wire up events */
function openFilePicker() {
  els.fileInput.value = "";
  els.fileInput.click();
}

els.addFilesBtn.addEventListener("click", openFilePicker);
els.heroPickBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  openFilePicker();
});
els.emptyDropzone.addEventListener("click", openFilePicker);
els.emptyDropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openFilePicker();
  }
});
els.inlineDropzone.addEventListener("click", openFilePicker);
els.inlineDropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openFilePicker();
  }
});

els.fileInput.addEventListener("change", () => addFiles(els.fileInput.files));

els.clearAllBtn.addEventListener("click", () => {
  if (!state.items.length) return;
  state.items = [];
  renderList();
  showToast("Lista limpa.");
});

document.querySelectorAll("[data-sort]").forEach((btn) => {
  btn.addEventListener("click", () => sortItems(btn.dataset.sort));
});

[els.pageNumberMode, els.blankBetween, els.duplexPad, els.addBookmarks].forEach((control) => {
  control.addEventListener("change", updateSummaryAndControls);
});

els.mergeBtn.addEventListener("click", mergePdfs);

/* Page Picker events */
els.pickerSelectAll.addEventListener("click", () => {
  const item = state.items.find((x) => x.id === state.pickerItemId);
  if (!item) return;
  state.pickerSelection = new Set(Array.from({ length: item.pageCount }, (_, i) => i));
  els.pickerGrid.querySelectorAll(".page-card").forEach((c) => c.classList.add("is-selected"));
  updatePickerCount();
});

els.pickerSelectNone.addEventListener("click", () => {
  state.pickerSelection.clear();
  els.pickerGrid.querySelectorAll(".page-card").forEach((c) => c.classList.remove("is-selected"));
  updatePickerCount();
});

els.pickerApplyBtn.addEventListener("click", () => {
  const item = state.items.find((x) => x.id === state.pickerItemId);
  if (item && state.pickerSelection.size > 0) {
    item.rangeText = formatIndicesToRange([...state.pickerSelection], item.pageCount);
    renderList();
  }
  closePagePicker();
});

els.pickerCloseBtn.addEventListener("click", closePagePicker);
els.pickerCancelBtn.addEventListener("click", closePagePicker);
els.pickerDialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  closePagePicker();
});

/* Global drag & drop for files */
let dragDepth = 0;

function hasFileTransfer(event) {
  return Array.from(event.dataTransfer?.types || []).includes("Files");
}

window.addEventListener("dragenter", (event) => {
  if (!hasFileTransfer(event) || state.draggingId !== null) return;
  event.preventDefault();
  dragDepth++;
  els.dragOverlay.classList.add("is-visible");
});

window.addEventListener("dragover", (event) => {
  if (!hasFileTransfer(event) || state.draggingId !== null) return;
  event.preventDefault();
});

window.addEventListener("dragleave", (event) => {
  if (!hasFileTransfer(event) || state.draggingId !== null) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) els.dragOverlay.classList.remove("is-visible");
});

window.addEventListener("drop", (event) => {
  if (!hasFileTransfer(event) || state.draggingId !== null) return;
  event.preventDefault();
  dragDepth = 0;
  els.dragOverlay.classList.remove("is-visible");
  addFiles(event.dataTransfer?.files);
});

updateSummaryAndControls();

/* Update checker (desktop via IPC, web via GitHub Releases API) */
const desktopApi = window.margeDesktop || null;
const RELEASES_LATEST_URL = "https://github.com/Mekuruwi/MargePDF/releases/latest";
const RELEASES_LATEST_API = "https://api.github.com/repos/Mekuruwi/MargePDF/releases/latest";
let pendingUpdateUrl = null;

function openUrlSafely(url) {
  if (!url) return;
  if (desktopApi?.openExternal) {
    desktopApi.openExternal(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function showUpdateBanner(info) {
  pendingUpdateUrl = info.downloadUrl || info.releaseUrl || RELEASES_LATEST_URL;
  els.updateBannerTitle.textContent = `Nova versão disponível: v${info.latestVersion}`;
  els.updateBannerSub.textContent = info.currentVersion
    ? `Você está na v${info.currentVersion}. Baixe o novo MargePDF.exe para atualizar.`
    : "Uma nova versão do MargePDF está disponível no GitHub.";
  els.updateBanner.hidden = false;
}

async function runUpdateCheck({ silent = false } = {}) {
  const btn = els.checkUpdateBtn;
  if (!btn) return;
  const originalLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Verificando…";

  try {
    let result;
    if (desktopApi?.checkForUpdates) {
      result = await desktopApi.checkForUpdates();
    } else {
      const response = await fetch(RELEASES_LATEST_API, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const release = await response.json();
      const latestVersion = String(release.tag_name || "").replace(/^v/i, "");
      const exeAsset = Array.isArray(release.assets)
        ? release.assets.find((asset) => String(asset.name || "").toLowerCase().endsWith(".exe"))
        : null;
      result = {
        ok: true,
        hasUpdate: false,
        latestVersion,
        releaseUrl: release.html_url || RELEASES_LATEST_URL,
        downloadUrl: exeAsset?.browser_download_url || release.html_url || RELEASES_LATEST_URL,
      };
      if (!silent) {
        showToast(
          latestVersion
            ? `Última versão publicada: v${latestVersion}.`
            : "Não foi possível identificar a versão mais recente."
        );
      }
      return;
    }

    if (!result.ok) {
      if (!silent) showToast(result.error || "Não foi possível verificar atualizações.", "error");
      return;
    }

    if (result.hasUpdate) {
      showUpdateBanner(result);
      if (!silent) showToast(`Nova versão encontrada: v${result.latestVersion}!`, "success");
    } else if (!silent) {
      showToast(`Você já está na versão mais recente (v${result.currentVersion}).`, "success");
    }
  } catch {
    if (!silent) showToast("Sem conexão para verificar atualizações agora.", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

els.updateDownloadBtn?.addEventListener("click", () => openUrlSafely(pendingUpdateUrl));
els.updateDismissBtn?.addEventListener("click", () => {
  els.updateBanner.hidden = true;
});
els.checkUpdateBtn?.addEventListener("click", () => runUpdateCheck({ silent: false }));

if (desktopApi?.getVersion) {
  desktopApi.getVersion().then((version) => {
    if (version && els.appVersionLabel) {
      els.appVersionLabel.textContent = `Versão ${version}`;
    }
    // Verifica silenciosamente em background ao abrir o app desktop
    runUpdateCheck({ silent: true });
  });
}
