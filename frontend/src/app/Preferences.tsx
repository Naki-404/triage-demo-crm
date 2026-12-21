/** Language and theme switches, shared by the Shell footer and the login screen. */
import { useState } from "react";
import { LANGS } from "../lib/format";
import { applyTheme, currentTheme, type Theme } from "../theme";
import styles from "./Preferences.module.css";
import { useSession } from "./session";

/** RU / EN as two pressed-state buttons; the choice persists and sets <html lang>. */
export function LangToggle() {
  const { lang, setLang } = useSession();
  return (
    <div className={styles.group} role="group" aria-label={lang === "ru" ? "Язык интерфейса" : "Interface language"}>
      {LANGS.map((l) => (
        <button key={l} type="button" className={styles.option} aria-pressed={l === lang} onClick={() => setLang(l)} lang={l}>
          {l === "ru" ? "RU" : "EN"}
        </button>
      ))}
    </div>
  );
}

/** Switches data-theme between the charcoal and the paper ledger. */
export function ThemeToggle() {
  const { lang } = useSession();
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = lang === "ru" ? (next === "light" ? "Светлая тема" : "Тёмная тема") : next === "light" ? "Light theme" : "Dark theme";
  return (
    <button
      type="button"
      className={styles.plain}
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
    >
      {label}
    </button>
  );
}
