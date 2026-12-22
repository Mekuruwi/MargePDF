import { indexRowsPerPage } from "./document-plan.mjs";

export function createMerger({ PDFDocument, StandardFonts, rgb, degrees, PAGE_SIZES, state, els, computeSummary, updateSummaryAndControls, showToast, parsePageRange, getIndexPageCount, getDocuments = () => state.items }) {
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
    const rowsPerPage = indexRowsPerPage(pageH);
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

    const documents = getDocuments().map((item) => ({ ...item }));
    const cancelled = Symbol("cancelled");
    async function checkpoint() {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (state.cancelRequested) throw cancelled;
    }
    state.cancelRequested = false;
    state.isMerging = true;
    updateSummaryAndControls();
    setProgress(5, "Iniciando documento final…");

    try {
      await checkpoint();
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
      const indexPageCount = wantIndex ? getIndexPageCount(documents.length) : 0;
      const indexEntries = [];
      let runningPage = indexPageCount + 1;

      const plannedItems = documents.map((item, idx) => {
        const parsed = parsePageRange(item.rangeText, item.pageCount);
        indexEntries.push({ name: item.name, startPage: runningPage });
        let count = parsed.indices.length;
        if (duplexPad && count % 2 === 1) count += 1;
        runningPage += count;
        if (blankBetween && idx < documents.length - 1) runningPage += 1;
        return { item, indices: parsed.indices };
      });

      if (wantIndex) {
        setProgress(10, "Gerando página de índice…");
        await addIndexPages(mergedDoc, indexEntries, font, boldFont, targetSize);
      }

      for (let i = 0; i < plannedItems.length; i++) {
        await checkpoint();
        const { item, indices } = plannedItems[i];
        const pct = 12 + Math.round(((i + 0.5) / plannedItems.length) * 72);
        setProgress(pct, `Adicionando (${i + 1}/${plannedItems.length}): ${item.name}`);

        const srcDoc = await PDFDocument.load(item.bytes);

        if (!targetSize) {
          for (let offset = 0; offset < indices.length; offset += 20) {
            await checkpoint();
            const copiedPages = await mergedDoc.copyPages(srcDoc, indices.slice(offset, offset + 20));
            for (const page of copiedPages) {
              if (item.rotation) {
                const currentRot = page.getRotation().angle || 0;
                page.setRotation(degrees((currentRot + item.rotation) % 360));
              }
              mergedDoc.addPage(page);
            }
          }
        } else {
          const [targetW, targetH] = targetSize;
          for (const [position, pageIndex] of indices.entries()) {
            if (position % 8 === 0) await checkpoint();
            const srcPage = srcDoc.getPage(pageIndex);
            // Uma página sem conteúdo não pode ser incorporada pelo pdf-lib.
            if (!srcPage.node.Contents()) {
              mergedDoc.addPage([targetW, targetH]);
              continue;
            }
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
        for (const [idx, page] of allPages.entries()) {
          if (idx % 50 === 0) await checkpoint();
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
        }
      }

      setProgress(95, "Finalizando arquivo PDF…");
      await checkpoint();
      const pdfBytes = await mergedDoc.save();
      await checkpoint();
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
      if (err === cancelled) showToast("Processamento cancelado.");
      else {
        console.error("Erro ao juntar PDFs:", err);
        showToast("Ocorreu um erro ao gerar o PDF. Tente novamente.", "error");
      }
      els.progressWrap.hidden = true;
    } finally {
      state.isMerging = false;
      state.cancelRequested = false;
      updateSummaryAndControls();
      window.setTimeout(() => {
        if (!state.isMerging) els.progressWrap.hidden = true;
      }, 2600);
    }
  }

  return mergePdfs;
}
