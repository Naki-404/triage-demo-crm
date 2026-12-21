import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import styles from "./Field.module.css";
import { useUiText } from "./uiText";

/** Props a Field hands to its control so label, hint and error are wired for screen readers. */
export type FieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  required?: boolean;
};

export type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  /** Error text shown under the control and linked with aria-describedby. */
  error?: ReactNode;
  required?: boolean;
  children: (control: FieldControlProps) => ReactNode;
  className?: string;
};

/** Label + control + hint + error, with ids generated and linked: `<Field label="ИИН">{(p) => <Input {...p} />}</Field>`. */
export function Field({ label, hint, error, required, children, className }: FieldProps) {
  const text = useUiText();
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(" ")}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && <span className={styles.required}> ({text.required})</span>}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, required })}
      {hint && <p id={hintId} className={styles.hint}>{hint}</p>}
      {error && <p id={errorId} className={styles.error}>{error}</p>}
    </div>
  );
}

/** Text input in the ledger style. */
export function Input({ className, ...rest }: ComponentPropsWithRef<"input">) {
  return <input className={[styles.control, className].filter(Boolean).join(" ")} {...rest} />;
}

/** Native select in the ledger style. */
export function Select({ className, ...rest }: ComponentPropsWithRef<"select">) {
  return <select className={[styles.control, styles.select, className].filter(Boolean).join(" ")} {...rest} />;
}

/** Multi-line text in the ledger style. */
export function Textarea({ className, ...rest }: ComponentPropsWithRef<"textarea">) {
  return <textarea className={[styles.control, styles.textarea, className].filter(Boolean).join(" ")} {...rest} />;
}
