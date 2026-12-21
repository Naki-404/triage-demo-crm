import { useId, type ReactNode } from "react";
import styles from "./LabSurface.module.css";

export type LabSurfaceProps = {
  title: string;
  /** Mono line on the right of the title bar: mode, model version, counts. */
  meta?: ReactNode;
  children: ReactNode;
  /** Optional plain-words note under the title bar (what this panel does to the stand). */
  note?: ReactNode;
};

/**
 * The lab register for Stand and Security / ML: a terminal surface, mono type and a thin hazard rule.
 * Dark in both themes; children may use <pre>, <code>, <table>, <dl> and get terminal styling.
 */
export function LabSurface({ title, meta, children, note }: LabSurfaceProps) {
  const id = useId();
  return (
    <section className={styles.lab} aria-labelledby={id}>
      <div className={styles.hazard} aria-hidden="true" />
      <header className={styles.bar}>
        <h2 id={id} className={styles.title}>{title}</h2>
        {meta && <div className={styles.meta}>{meta}</div>}
      </header>
      {note && <p className={styles.note}>{note}</p>}
      <div className={styles.body}>{children}</div>
    </section>
  );
}

/** A status line inside a LabSurface: "[ok] model ready", tone repeated in the bracket text. */
export function LabLine({ tone = "dim", children }: { tone?: "ok" | "warn" | "danger" | "dim"; children: ReactNode }) {
  return <p className={`${styles.line} ${styles[tone]}`}>{children}</p>;
}
