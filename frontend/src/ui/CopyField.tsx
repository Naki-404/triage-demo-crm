import { useState, type ReactNode } from "react";
import { Button } from "./Button";
import styles from "./CopyField.module.css";
import { Field, Input } from "./Field";
import { useUiText } from "./uiText";

/** A read-only value to hand over (a link, a one-time password) with a Copy button. */
export function CopyField({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  const text = useUiText();
  const [state, setState] = useState<"idle" | "ok" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("ok");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className={styles.copy}>
      <Field label={label} hint={hint}>
        {(p) => (
          <span className={styles.row}>
            <Input {...p} readOnly value={value} className={styles.value} onFocus={(e) => e.currentTarget.select()} />
            <Button onClick={() => void copy()}>{state === "ok" ? text.copied : text.copyAction}</Button>
          </span>
        )}
      </Field>
      <p role="status" className={styles.status}>{state === "failed" ? text.copyByHand : ""}</p>
    </div>
  );
}
