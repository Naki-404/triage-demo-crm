import type { ReactNode } from "react";
import styles from "./Num.module.css";

/** A figure inside running text: mono, tabular, never wrapped; ui/Money without the tenge sign. */
export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={[styles.num, className].filter(Boolean).join(" ")}>{children}</span>;
}
