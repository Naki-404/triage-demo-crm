import type { ReactNode } from "react";
import { useSession } from "../../../app/session";
import { dateTime, tr } from "../../../lib/format";
import { Section } from "../../../ui";
import { readArtifact } from "./artifacts";
import type { Dl1Task } from "./tasks";
import styles from "./Dl1.module.css";

/**
 * One task's results: the heading, which notebook saved them and when, then the content.
 * A missing artifact is "not run yet", never an error (the backend already logged anything unreadable).
 */
export function TaskSection({ task, heading, artifact, children }: {
  task: Dl1Task;
  heading: { ru: string; en: string };
  artifact: unknown;
  children: (data: unknown) => ReactNode;
}) {
  const { lang } = useSession();
  const saved = readArtifact(artifact);
  const title = `${tr(lang, "Задача", "Task")} ${task.n}. ${tr(lang, heading.ru, heading.en)}`;
  const aside = (
    <span className={styles.meta}>
      {task.notebook}.ipynb
      {saved?.savedAt && ` · ${tr(lang, "сохранено", "saved")} ${dateTime(saved.savedAt, lang)}`}
    </span>
  );
  return (
    <Section title={title} aside={aside}>
      {saved ? (
        children(saved.data)
      ) : (
        <p className={styles.notRun}>
          {tr(lang, "Ещё не запускали. Результаты появятся после запуска", "Not run yet. Results appear after running")}{" "}
          <code>{task.notebook}.ipynb</code>
        </p>
      )}
    </Section>
  );
}

/** Shown when a file exists but holds none of the fields this page knows. */
export function NoKnownFields() {
  const { lang } = useSession();
  return (
    <p className={styles.notRun}>
      {tr(lang, "Файл результатов есть, но в нём нет ожидаемых полей", "The results file exists but has none of the expected fields")}
    </p>
  );
}
