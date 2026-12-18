export type Theme = "dark" | "light";

const KEY = "crm-theme";

export function currentTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage may be blocked; the theme still applies for this visit */
  }
}

/** Called once before the first render so the page never flashes the wrong theme. */
export function initTheme(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    /* ignore */
  }
  applyTheme(saved === "light" ? "light" : "dark");
}
