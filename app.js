import { indexPageCount, summarizeDocuments } from "./src/document-plan.mjs";
import { createEditHistory, makePagePlan, outputDocuments } from "./src/editing.mjs";
import { createPageOrganizer } from "./src/page-organizer.mjs";
import { createPresets } from "./src/presets.mjs";
import { initializeTheme } from "./src/theme.mjs";
import { parsePageRange, formatIndicesToRange } from "./src/page-range.mjs";
import { createFileItemRenderer } from "./src/file-item.mjs";
import { createMerger } from "./src/merge.mjs";
import { createLazyPageRenderer, createPreviewQueue } from "./src/page-previews.mjs";

import * as pdfjsLib from "./vendor/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";

void initializeTheme({
  root: document.documentElement, select: document.getElementById("themeSelect"),
  desktop: window.margeDesktop,
  storage: (() => { try { return window.localStorage; } catch { return null; } })(),
});

const previewResources = Object.fromEntries(
  [["cMapUrl", "cmaps"], ["standardFontDataUrl", "standard_fonts"], ["wasmUrl", "wasm"], ["iccUrl", "iccs"]]
    .map(([key, folder]) => [key, new URL(`./vendor/pdfjs-resources/${folder}/`, import.meta.url).href])
);
function loadPreview(bytes) {
  return pdfjsLib.getDocument({ data: bytes.slice(), ...previewResources, cMapPacked: true });
}

const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
const queueFirstPagePreview = createPreviewQueue(2);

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
  isAdding: 0,
  cancelRequested: false,
  pagePlan: null,
  pickerItemId: null,
  pickerSelection: new Set(),
};

const els = {
  undoBtn: document.getElementById("undoBtn"),
  redoBtn: document.getElementById("redoBtn"),
  organizeBtn: document.getElementById("organizeBtn"),
  planStatus: document.getElementById("planStatus"),
  cancelMergeBtn: document.getElementById("cancelMergeBtn"),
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

const history = createEditHistory();
function recordEdit() { history.record(state); }
function recordQueueEdit() {
  recordEdit();
  if (state.pagePlan) {
    state.pagePlan = null;
    showToast("Organização visual removida ao alterar a fila. Use Desfazer para restaurar.");
  }
}
function getDocuments() {
  return state.pagePlan ? outputDocuments(state.items, state.pagePlan, parsePageRange) : state.items;
}
function restoreHistory(direction) {
  if (state.isMerging || state.isAdding) return;
  const snapshot = history[direction](state);
  if (!snapshot) return;
  state.items = snapshot.items;
  state.pagePlan = snapshot.pagePlan;
  renderList();
}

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

function getIndexPageCount(itemCount) {
  const height = (PAGE_SIZES[els.pageSizeMode.value] || [595.28, 841.89])[1];
  return indexPageCount(itemCount, els.addBookmarks.checked, height);
}

function computeSummary() {
  const documents = getDocuments();
  const summary = summarizeDocuments(documents, {
    blankBetween: els.blankBetween.checked,
    duplexPad: els.duplexPad.checked,
    indexPages: getIndexPageCount(documents.length),
  }, parsePageRange);
  return { ...summary, fileCount: state.items.length };
}

function updateSummaryAndControls() {
  const summary = computeSummary();
  const hasFiles = summary.fileCount > 0;

  els.emptyDropzone.hidden = hasFiles;
  els.queueSection.hidden = !hasFiles;
  els.clearAllBtn.disabled = !hasFiles || state.isMerging;
  els.undoBtn.disabled = !history.canUndo || state.isMerging || !!state.isAdding;
  els.redoBtn.disabled = !history.canRedo || state.isMerging || !!state.isAdding;
  els.organizeBtn.disabled = !hasFiles || summary.hasInvalidRange || state.isMerging || !!state.isAdding;
  els.planStatus.hidden = !state.pagePlan;
  document.querySelector(".desk").inert = state.isMerging;
  document.querySelector(".topbar").inert = state.isMerging;
  document.querySelectorAll(".inspector-card > :not(#progressWrap)").forEach((element) => {
    element.inert = state.isMerging;
  });
  els.cancelMergeBtn.hidden = !state.isMerging;
  els.cancelMergeBtn.disabled = !state.isMerging;

  els.queueCountLabel.textContent =
    summary.fileCount === 1 ? "1 arquivo" : `${summary.fileCount} arquivos`;

  els.summaryFiles.textContent = String(summary.fileCount);
  els.summaryPages.textContent = summary.hasInvalidRange ? "—" : String(summary.totalPages);
  els.summarySize.textContent = formatBytes(summary.totalSize);

  const canMerge = hasFiles && !summary.hasInvalidRange && !state.isMerging && !state.isAdding;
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
  recordQueueEdit();
  const [moved] = state.items.splice(fromIndex, 1);
  state.items.splice(toIndex, 0, moved);
  renderList();
}

function duplicateItem(index) {
  const src = state.items[index];
  if (!src) return;
  recordQueueEdit();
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
  recordQueueEdit();
  const [removed] = state.items.splice(index, 1);
  renderList();
  showToast(`Removido: ${removed.name}`);
}

function sortItems(mode) {
  if (state.items.length < 2) return;
  if (!["name-asc", "name-desc", "size-asc", "size-desc", "date-asc", "date-desc", "reverse"].includes(mode)) return;
  recordQueueEdit();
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
    loadingTask = loadPreview(bytes);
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
  if (!files.length || state.isMerging) return;
  state.isAdding++;
  updateSummaryAndControls();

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
      if (!added) recordQueueEdit();
      state.items.push(item);
      added++;

      // Gera miniatura em segundo plano para manter a interface responsiva
      queueFirstPagePreview(() => state.items.includes(item) ? renderFirstPageThumbnail(bytes) : null).then((url) => {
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
  state.isAdding--;
  updateSummaryAndControls();
}

/* Visual Page Picker */
let activePickerTask = null;
let activePreviews = null;
let pickerGeneration = 0;

async function destroyActivePickerTask() {
  activePreviews?.dispose();
  activePreviews = null;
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

  const generation = ++pickerGeneration;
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
    if (generation !== pickerGeneration) return;
    const loadingTask = loadPreview(item.bytes);
    activePickerTask = loadingTask;
    const pdf = await loadingTask.promise;

    if (generation !== pickerGeneration) return;

    els.pickerGrid.innerHTML = "";
    const previews = createLazyPageRenderer(pdf, els.pickerGrid, item.rotation);
    activePreviews = previews;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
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

      previews.observe(canvas, pageNum);
    }
  } catch (err) {
    if (generation !== pickerGeneration) return;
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
  ++pickerGeneration;
  els.pickerDialog.close();
  state.pickerItemId = null;
  await destroyActivePickerTask();
}

const createItemElement = createFileItemRenderer({
  state, els, formatBytes, parsePageRange, openPagePicker, moveItem,
  duplicateItem, removeItem, clearDropIndicators, renderList, recordQueueEdit,
});
const mergePdfs = createMerger({
  PDFDocument, StandardFonts, rgb, degrees, PAGE_SIZES, state, els,
  computeSummary, updateSummaryAndControls, showToast, parsePageRange, getIndexPageCount, getDocuments,
});

const organizer = createPageOrganizer({
  dialog: document.getElementById("organizerDialog"),
  grid: document.getElementById("organizerGrid"),
  count: document.getElementById("organizerCount"),
  apply: document.getElementById("organizerApply"),
  cancel: document.getElementById("organizerCancel"),
  loadPdf: loadPreview, createPreviews: createLazyPageRenderer,
  onApply(plan) {
    recordEdit();
    state.pagePlan = plan;
    renderList();
    showToast("Organização aplicada.", "success");
  },
});
const presetControls = Object.fromEntries(
  ["pageSizeMode", "pageNumberMode", "pageNumberPosition", "blankBetween", "duplexPad", "addBookmarks"]
    .map((key) => [key, els[key]])
);
const desktopPresetStore = window.margeDesktop?.readPresets ? window.margeDesktop : null;
let initialPresets;
let presetWrites = Promise.resolve();
if (desktopPresetStore) {
  try { initialPresets = await desktopPresetStore.readPresets(); }
  catch { initialPresets = []; showToast("Não foi possível carregar as predefinições salvas.", "error"); }
}
const presets = createPresets({
  select: document.getElementById("presetSelect"),
  save: document.getElementById("savePresetBtn"),
  remove: document.getElementById("deletePresetBtn"),
  form: document.getElementById("presetForm"),
  name: document.getElementById("presetName"),
  cancel: document.getElementById("presetCancel"),
  controls: presetControls, onChange: updateSummaryAndControls, notify: showToast,
  initialPresets,
  savePresets: desktopPresetStore ? (values) => {
    const write = presetWrites.catch(() => {}).then(() => desktopPresetStore.writePresets(values));
    presetWrites = write;
    return write;
  } : undefined,
});

/* Wire up events */
els.undoBtn.addEventListener("click", () => restoreHistory("undo"));
els.redoBtn.addEventListener("click", () => restoreHistory("redo"));
els.organizeBtn.addEventListener("click", () => {
  if (state.isMerging || state.isAdding) return;
  const plan = state.pagePlan ?? makePagePlan(state.items, parsePageRange);
  void organizer.open(state.items, plan);
});
els.cancelMergeBtn.addEventListener("click", () => {
  state.cancelRequested = true;
  els.cancelMergeBtn.disabled = true;
  els.progressLabel.textContent = "Cancelando processamento…";
});
window.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || state.isMerging ||
      document.querySelector("dialog[open]") || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  const key = event.key.toLowerCase();
  if (key === "z" || key === "y") {
    event.preventDefault();
    restoreHistory(key === "y" || event.shiftKey ? "redo" : "undo");
  }
});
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
  recordQueueEdit();
  state.items = [];
  renderList();
  showToast("Lista limpa.");
});

document.querySelectorAll("[data-sort]").forEach((btn) => {
  btn.addEventListener("click", () => sortItems(btn.dataset.sort));
});

[els.pageNumberMode, els.pageSizeMode, els.blankBetween, els.duplexPad, els.addBookmarks].forEach((control) => {
  control.addEventListener("change", () => { presets.markCustom(); updateSummaryAndControls(); });
});
els.pageNumberPosition.addEventListener("change", () => presets.markCustom());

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
    recordQueueEdit();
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
