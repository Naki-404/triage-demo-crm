import { useContext, type ReactNode } from "react";
import styles from "./StatusPill.module.css";
import { UiLangContext } from "./uiText";

export type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "money";

/** A status in words with a small tone marker; the text carries the meaning, colour only repeats it. */
export function StatusPill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`}>
      <span className={styles.mark} aria-hidden="true" />
      {children}
    </span>
  );
}

/** A row of a label table ({ru, en, tone}) as a pill in the current UI language. */
export function LabelPill({ label }: { label: { readonly ru: string; readonly en: string; readonly tone: Tone } }) {
  const lang = useContext(UiLangContext);
  return <StatusPill tone={label.tone}>{lang === "ru" ? label.ru : label.en}</StatusPill>;
}
