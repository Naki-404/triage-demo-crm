/** Labelled search box with a submit button; the list reads the text from the URL after submit. */
import { useState, type FormEvent } from "react";
import { Button } from "./Button";
import { Field, Input } from "./Field";
import styles from "./SearchForm.module.css";

export type SearchFormProps = { label: string; submitLabel: string; initial: string; onSearch: (q: string) => void };

export function SearchForm({ label, submitLabel, initial, onSearch }: SearchFormProps) {
  const [text, setText] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(text.trim());
  };
  return (
    <form role="search" className={styles.form} onSubmit={submit}>
      <Field label={label} className={styles.field}>
        {(p) => <Input {...p} type="search" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <Button type="submit">{submitLabel}</Button>
    </form>
  );
}
