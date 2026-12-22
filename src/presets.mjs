const STORAGE_KEY = "margepdf.presets.v1";
export const BUILTIN_PRESETS = [
  { id: "original", name: "Original", settings: { pageSizeMode: "original", pageNumberMode: "none", pageNumberPosition: "bottom-center", blankBetween: false, duplexPad: false, addBookmarks: false } },
  { id: "print", name: "Impressão frente e verso", settings: { pageSizeMode: "a4-portrait", pageNumberMode: "simple", pageNumberPosition: "bottom-center", blankBetween: false, duplexPad: true, addBookmarks: false } },
  { id: "report", name: "Relatório A4", settings: { pageSizeMode: "a4-portrait", pageNumberMode: "full", pageNumberPosition: "bottom-center", blankBetween: true, duplexPad: false, addBookmarks: true } },
];

export function createPresets({ select, save, remove, form, name, cancel, controls, onChange, notify, initialPresets, savePresets }) {
  let custom = [];
  try {
    const stored = initialPresets ?? JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(stored)) custom = stored.filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.settings);
  } catch { /* Storage may be unavailable. */ }
  const keys = ["pageSizeMode", "pageNumberMode", "pageNumberPosition", "blankBetween", "duplexPad", "addBookmarks"];
  const checks = new Set(["blankBetween", "duplexPad", "addBookmarks"]);
  function read() {
    return Object.fromEntries(keys.map((key) => [key, checks.has(key) ? controls[key].checked : controls[key].value]));
  }
  function apply(settings) {
    for (const key of keys) {
      if (checks.has(key)) controls[key].checked = settings[key] === true;
      else if (Array.from(controls[key].options).some((option) => option.value === settings[key])) controls[key].value = settings[key];
    }
    onChange();
  }
  function persist() {
    try {
      if (savePresets) {
        void savePresets(custom.map((preset) => ({ ...preset }))).catch(() => notify("Não foi possível salvar as predefinições neste dispositivo."));
      } else localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
    }
    catch { notify("Não foi possível salvar as predefinições neste dispositivo."); }
  }
  function refresh(selected = "") {
    select.replaceChildren();
    for (const preset of [{ id: "", name: "Personalizado" }, ...BUILTIN_PRESETS, ...custom]) {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.name;
      select.append(option);
    }
    select.value = selected;
    remove.disabled = !custom.some((p) => p.id === selected);
  }
  select.addEventListener("change", () => {
    const preset = [...BUILTIN_PRESETS, ...custom].find((p) => p.id === select.value);
    if (preset) apply(preset.settings);
    remove.disabled = !custom.some((p) => p.id === select.value);
  });
  save.addEventListener("click", () => { form.hidden = false; name.value = ""; name.focus(); });
  cancel.addEventListener("click", () => { form.hidden = true; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const label = name.value.trim();
    if (!label) return;
    const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    custom.push({ id, name: label, settings: read() });
    persist();
    refresh(id);
    form.hidden = true;
    notify("Predefinição salva.");
  });
  remove.addEventListener("click", () => {
    custom = custom.filter((p) => p.id !== select.value);
    persist();
    refresh();
    notify("Predefinição excluída.");
  });
  refresh();
  return { markCustom() { refresh(); } };
}
