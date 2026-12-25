import { useState } from "react";
import styles from "./MaskedValue.module.css";
import { useUiText } from "./uiText";

/** Personal data in a list: the middle is hidden until the person asks for this one value. */
export function MaskedValue({ value, masked, label }: { value: string; masked: string; label: string }) {
  const text = useUiText();
  const [shown, setShown] = useState(false);
  if (masked === value) return <span className="q-num">{value}</span>;
  return (
    <button type="button" className={styles.value} aria-pressed={shown} title={shown ? text.hide : text.show}
      aria-label={`${label}: ${shown ? `${value}, ${text.hide}` : `${masked}, ${text.show}`}`} onClick={() => setShown((v) => !v)}>
      {shown ? value : masked}
    </button>
  );
}
