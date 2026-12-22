/**
 * Converte string de intervalo ("1-3, 5, 7-9") em índices 0-based.
 * Se vazia, retorna todas as páginas [0 .. totalPages - 1].
 */
export function parsePageRange(raw, totalPages) {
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
export function formatIndicesToRange(indices, totalPages) {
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

