export function indexRowsPerPage(pageHeight = 841.89) {
  return Math.max(10, Math.floor((pageHeight - 64 - 80) / 22));
}

export function indexPageCount(itemCount, enabled, pageHeight = 841.89) {
  return enabled && itemCount > 0 ? Math.ceil(itemCount / indexRowsPerPage(pageHeight)) : 0;
}

export function summarizeDocuments(items, { blankBetween, duplexPad, indexPages }, parsePageRange) {
  let totalPages = 0;
  let totalSize = 0;
  let hasInvalidRange = false;
  items.forEach((item, index) => {
    totalSize += item.size;
    const parsed = parsePageRange(item.rangeText, item.pageCount);
    if (!parsed.ok) {
      hasInvalidRange = true;
      return;
    }
    const count = parsed.indices.length;
    totalPages += count + (duplexPad && count % 2 ? 1 : 0);
    if (blankBetween && index < items.length - 1) totalPages++;
  });
  if (items.length && !hasInvalidRange) totalPages += indexPages;
  return { fileCount: items.length, totalPages, totalSize, hasInvalidRange };
}
