import { useState, type ComponentPropsWithRef, type KeyboardEvent } from "react";
import { Input } from "./Field";
import styles from "./PasswordInput.module.css";
import { useUiText } from "./uiText";

/** Password field with a show / hide switch and a Caps Lock warning; takes everything Input takes except `type`. */
export function PasswordInput({ onKeyUp, onKeyDown, onBlur, ...rest }: Omit<ComponentPropsWithRef<"input">, "type">) {
  const text = useUiText();
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const readCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState("CapsLock"));
  return (
    <div className={styles.wrap}>
      <Input
        {...rest}
        type={shown ? "text" : "password"}
        autoCapitalize="none"
        spellCheck={false}
        className={styles.input}
        onKeyDown={(e) => {
          readCaps(e);
          onKeyDown?.(e);
        }}
        onKeyUp={(e) => {
          readCaps(e);
          onKeyUp?.(e);
        }}
        onBlur={(e) => {
          setCaps(false);
          onBlur?.(e);
        }}
      />
      <button type="button" className={styles.toggle} aria-pressed={shown} aria-label={shown ? text.hidePassword : text.showPassword}
        onClick={() => setShown((v) => !v)}>
        {shown ? text.hide : text.show}
      </button>
      <p role="status" className={styles.caps}>{caps ? text.capsLock : ""}</p>
    </div>
  );
}
