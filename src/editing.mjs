// Snapshots share immutable PDF bytes; only editing metadata is copied.
export function createEditHistory(limit = 40) {
  const past = [];
  const future = [];
  const copy = (value) => ({
    items: value.items.map((item) => ({ ...item })),
    pagePlan: value.pagePlan?.map((page) => ({ ...page })) ?? null,
  });
  return {
    record(value) { past.push(copy(value)); if (past.length > limit) past.shift(); future.length = 0; },
    undo(value) { if (!past.length) return null; future.push(copy(value)); return past.pop(); },
    redo(value) { if (!future.length) return null; past.push(copy(value)); return future.pop(); },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
  };
}

export function makePagePlan(items, parseRange) {
  return items.flatMap((item) => {
    const parsed = parseRange(item.rangeText, item.pageCount);
    if (!parsed.ok) throw new Error("Intervalo inválido");
    return parsed.indices.map((pageIndex) => ({ itemId: item.id, pageIndex, rotation: 0 }));
  });
}

// Consecutive pages from the same source and rotation form one output section.
export function outputSections(items, pagePlan, parseRange) {
  if (!pagePlan) return items.map((item) => ({ ...item, indices: parseRange(item.rangeText, item.pageCount).indices }));
  const sources = new Map(items.map((item) => [item.id, item]));
  const sections = [];
  for (const page of pagePlan) {
    const source = sources.get(page.itemId);
    if (!source) continue;
    const rotation = (source.rotation + page.rotation) % 360;
    const last = sections.at(-1);
    if (last?.id === source.id && last.rotation === rotation) last.indices.push(page.pageIndex);
    else sections.push({ ...source, rotation, indices: [page.pageIndex] });
  }
  return sections;
}

export function outputDocuments(items, pagePlan, parseRange) {
  return outputSections(items, pagePlan, parseRange).map((section) => ({
    ...section,
    rangeText: section.indices.map((index) => String(index + 1)).join(","),
  }));
}
