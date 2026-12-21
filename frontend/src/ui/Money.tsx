import { kzt, toNumber } from "../lib/format";
import styles from "./Money.module.css";

export type MoneyProps = {
  value: string | number | null | undefined;
  /** Gold ink: only for the figure that matters on the screen. */
  emphasis?: boolean;
  /** Shows "+" for positive amounts (changes, refunds as deltas). */
  signed?: boolean;
  className?: string;
};

/** Tenge amount: mono, tabular, grouped, never wrapped; a true minus sign for negatives. */
export function Money({ value, emphasis, signed, className }: MoneyProps) {
  const n = toNumber(value);
  const sign = n < 0 ? "−" : signed && n > 0 ? "+" : "";
  return (
    <span className={[styles.money, emphasis ? styles.emphasis : "", className].filter(Boolean).join(" ")}>
      {sign}
      {kzt(Math.abs(n))}
    </span>
  );
}
