import type { Note } from "../../../api/types";
import { dateTime, type Lang } from "../../../lib/format";
import styles from "../clients.module.css";

type Props = {
  lang: Lang;
  notes: readonly Note[];
  /** Display name of a note's author, or null when unknown. */
  authorName: (authorId: number) => string | null;
};

/**
 * Client notes. This is the SPA's single dangerouslySetInnerHTML (stand: docs/VULN_FLAGS.md,
 * VULN_STORED_XSS_NOTES). It is ported unchanged from components/clients/ClientNotesPanel.tsx:
 * do not sanitize, escape or move it, and add no other HTML sink anywhere.
 */
export function NotesList({ lang, notes, authorName }: Props) {
  return (
    <ol className={styles.notes}>
      {notes.map((n) => {
        const author = authorName(n.author_id);
        return (
          <li key={n.id} className={styles.note}>
            <div className={styles.noteBody}>
              {/* The API escapes the body once (clean mode); rendering it as HTML is the single escaping step. */}
              <div dangerouslySetInnerHTML={{ __html: n.body }} />
            </div>
            <p className={styles.noteMeta}>
              {author && <span>{author}</span>}
              <time dateTime={n.created_at}>{dateTime(n.created_at, lang)}</time>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
