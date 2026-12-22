export function normalizeTheme(value) {
  return ["system", "light", "dark"].includes(value) ? value : "system";
}

export async function initializeTheme({ root, select, desktop, storage }) {
  let theme = "system";
  try {
    theme = normalizeTheme(desktop?.readTheme ? await desktop.readTheme() : storage.getItem("margepdf.theme"));
  } catch { /* Use the system preference if storage is unavailable. */ }

  function apply(value) {
    theme = normalizeTheme(value);
    select.value = theme;
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
  }
  apply(theme);
  let writes = Promise.resolve();
  select.addEventListener("change", () => {
    apply(select.value);
    if (desktop?.writeTheme) {
      const value = theme;
      writes = writes.catch(() => {}).then(() => desktop.writeTheme(value));
      void writes.catch(() => {});
    } else {
      try { storage.setItem("margepdf.theme", theme); } catch { /* Keep the current choice for this session. */ }
    }
  });
}
