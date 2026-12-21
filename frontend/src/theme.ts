import { readStored, writeStored } from "./lib/storage";

export type Theme = "dark" | "light";

const KEY = "crm-theme";

export function currentTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

/** Sets data-theme on <html> (tokens.css switches on it) and remembers the choice. */
export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  writeStored(KEY, theme);
}

/** Called once before the first render so the page never flashes the wrong theme. */
export function initTheme(): void {
  applyTheme(readStored(KEY) === "light" ? "light" : "dark");
}
