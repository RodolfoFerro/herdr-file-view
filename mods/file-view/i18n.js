// UI strings. The language comes from the system (macOS AppleLanguages, else $LANG); English otherwise.
const STRINGS = {
  en: {
    open: "Open…", noFile: "No file open", choose: "Choose a file…", loading: "Loading…",
    missing: "This file no longer exists (moved or deleted?)", cantRead: "Cannot read it: ",
    invalid: (kind) => `Invalid ${kind}: `, lastValid: " · showing the last valid version",
    expand: "Expand", collapse: "Collapse", tree: "Tree", source: "Source", render: "Rendered",
    document: (n) => `document ${n}`, limit: (n) => `… (showing ${n} rows; use Source to see everything)`,
  },
  es: {
    open: "Abrir…", noFile: "Ningún archivo abierto", choose: "Elegir un archivo…", loading: "Cargando…",
    missing: "El archivo ya no existe (¿lo movieron o borraron?)", cantRead: "No pude leerlo: ",
    invalid: (kind) => `${kind} inválido: `, lastValid: " · se muestra la última versión válida",
    expand: "Expandir", collapse: "Plegar", tree: "Árbol", source: "Código", render: "Vista",
    document: (n) => `documento ${n}`, limit: (n) => `… (se muestran ${n} filas; usa "Código" para ver todo)`,
  },
};

export const strings = (lang) => STRINGS[lang] ?? STRINGS.en;

export async function detectLang(exec) {
  try {
    const r = await exec("defaults", ["read", "-g", "AppleLanguages"]);
    const m = r.stdout?.match(/([a-z]{2})[-_"]/i);
    if (m) return m[1].toLowerCase();
  } catch { /* not macOS */ }
  try {
    const r = await exec("sh", ["-c", "echo ${LC_ALL:-${LC_MESSAGES:-$LANG}}"]);
    const s = r.stdout?.trim();
    if (s && s !== "C" && s !== "POSIX") return s.slice(0, 2).toLowerCase();
  } catch { /* no shell */ }
  return "en";
}
