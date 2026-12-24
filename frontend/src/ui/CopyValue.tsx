import { useEffect, useState, type ReactNode } from "react";
import styles from "./CopyValue.module.css";
import { useUiText } from "./uiText";

/** A value people paste elsewhere (a contract number, an IIN) with a quiet copy action next to it. */
export function CopyValue({ value, children }: { value: string; children?: ReactNode }) {
  const text = useUiText();
  const [state, setState] = useState<"idle" | "ok" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("ok");
    } catch {
      setState("failed");
    }
  };
  return (
    <span className={styles.wrap}>
      {children ?? <span className="q-num">{value}</span>}
      <button type="button" className={styles.copy} data-state={state} aria-label={`${text.copy}: ${value}`} onClick={() => void copy()}>
        <span role="status">{state === "ok" ? text.copied : state === "failed" ? text.copyFailed : text.copy}</span>
      </button>
    </span>
  );
}
