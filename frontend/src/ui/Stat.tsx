import type { ReactNode } from "react";
import styles from "./Stat.module.css";

export type StatProps = {
  label: string;
  /** The figure; pass <Money> for amounts. */
  value: ReactNode;
  /** A change with what it compares to, e.g. "+12 % к прошлому месяцу". */
  delta?: { text: string; tone?: "ok" | "danger" | "neutral" };
  note?: ReactNode;
};

/** A ledger total: label, figure over a double rule, then the change in words. No sparklines. */
export function Stat({ label, value, delta, note }: StatProps) {
  return (
    <div className={styles.stat}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{value}</dd>
      {delta && <dd className={`${styles.delta} ${styles[delta.tone ?? "neutral"]}`}>{delta.text}</dd>}
      {note && <dd className={styles.note}>{note}</dd>}
    </div>
  );
}

/** Wraps Stats in one <dl> row. */
export function StatRow({ children }: { children: ReactNode }) {
  return <dl className={styles.row}>{children}</dl>;
}
