import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { createNote } from "../../../api/notes";
import type { Note } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError, type ResourceHandle } from "../../../lib/useResource";
import { Button, DataState, ErrorNotice, Field, Textarea, useToast } from "../../../ui";
import styles from "../clients.module.css";
import { NotesList } from "./NotesList";

const MAX_NOTE = 4000;

type Props = {
  clientId: number;
  notes: ResourceHandle<Note[]>;
  authorName: (authorId: number) => string | null;
};

export function NotesPanel({ clientId, notes, authorName }: Props) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || !can("notes.write")) return;
    setPending(true);
    setError(null);
    try {
      await createNote(clientId, text);
      setBody("");
      toast({ tone: "ok", text: t("Заметка добавлена", "Note added") });
      notes.reload();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.stack}>
      {can("notes.write") && (
        <form className={styles.noteForm} onSubmit={onSubmit} noValidate>
          <Field label={t("Новая заметка", "New note")} hint={`${body.length} / ${MAX_NOTE}`}>
            {(p) => (
              <Textarea {...p} value={body} maxLength={MAX_NOTE} rows={3} disabled={pending} onChange={(e) => setBody(e.target.value)} />
            )}
          </Field>
          <div className={styles.formActions}>
            <Button type="submit" variant="primary" busy={pending} disabled={!body.trim()}>
              {t("Добавить", "Add")}
            </Button>
          </div>
          {error && <ErrorNotice error={error} title={t("Заметка не сохранена", "The note was not saved")} />}
        </form>
      )}
      <DataState resource={notes} isEmpty={(list) => list.length === 0} empty={t("Заметок нет", "No notes yet")}>
        {(list) => <NotesList lang={lang} notes={list} authorName={authorName} />}
      </DataState>
    </div>
  );
}
