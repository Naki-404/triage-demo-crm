import { FormEvent } from "react";
import { Note } from "../../api";

type Props = {
  lang: "ru" | "en";
  canWrite: boolean;
  notes: Note[];
  noteBody: string;
  pending: boolean;
  error: string | null;
  onNoteBodyChange: (v: string) => void;
  onAddNote: (e: FormEvent) => void;
};

export function ClientNotesPanel(props: Props) {
  const { lang, canWrite, notes, noteBody, pending, error, onNoteBodyChange, onAddNote } = props;
  return (
    <div>
      {error && <p className="error">{error}</p>}
      {canWrite && (
        <form className="row" onSubmit={onAddNote} style={{ marginBottom: 16 }}>
          <input
            className="grow"
            value={noteBody}
            onChange={(e) => onNoteBodyChange(e.target.value)}
            placeholder={lang === "ru" ? "Новая заметка" : "New note"}
            required
            disabled={pending}
          />
          <button className="btn btn-primary" type="submit" disabled={pending || !noteBody.trim()}>
            {lang === "ru" ? "Добавить" : "Add"}
          </button>
        </form>
      )}
      {notes.length === 0 ? (
        <p className="empty">{lang === "ru" ? "Заметок нет" : "No notes yet"}</p>
      ) : (
        <div className="rows">
          {notes.map((n) => (
            <div className="r" key={n.id} style={{ alignItems: "flex-start", paddingTop: 10, paddingBottom: 10 }}>
              <div className="grow">
                {/* The API escapes the body once (clean mode); rendering it as HTML is the single escaping step. */}
                <div dangerouslySetInnerHTML={{ __html: n.body }} />
              </div>
              <span className="sub nowrap">{new Date(n.created_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
