/** The form that runs both baselines on pasted addresses. The weights come once from the server, the input stays in the browser. */
import { useMemo, useState, type FormEvent } from "react";
import { getMidtermModels } from "../../../api/assignments";
import { useSession } from "../../../app/session";
import { tr } from "../../../lib/format";
import { useResource } from "../../../lib/useResource";
import { Button, DataState, DataTable, Field, StatusPill, Textarea, type Column } from "../../../ui";
import { inputLines } from "../dl2/networks";
import { hostName, makeDetector, type Models, type Score, type Verdict } from "./detectors";
import shared from "../dl1/Dl1.module.css";
import styles from "../dl2/LiveCheck.module.css";

const MAX_LINES = 200;
const EXAMPLES = 4;

type Row = Verdict & { n: number };

function CheckForm({ models }: { models: Models }) {
  const { lang } = useSession();
  const detect = useMemo(() => makeDetector(models), [models]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);

  const check = (value: string) => {
    const lines = inputLines(value);
    const bad = lines.findIndex((l) => !hostName(l));
    let problem: string | null = null;
    if (!lines.length) problem = tr(lang, "Вставьте хотя бы один адрес.", "Paste at least one address.");
    else if (lines.length > MAX_LINES) problem = tr(lang, `Строк ${lines.length}, а за один раз можно проверить ${MAX_LINES}.`, `${lines.length} lines; the limit is ${MAX_LINES} at a time.`);
    else if (bad >= 0) problem = tr(lang, `В строке ${bad + 1} нет имени сайта.`, `Line ${bad + 1} has no host name.`);
    setError(problem);
    setRows(problem ? null : lines.map((line, i) => ({ ...detect(line), n: i + 1 })));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    check(text);
  };
  const example = () => {
    const value = models.checks.slice(0, EXAMPLES).map((c) => c.input).join("\n");
    setText(value);
    check(value);
  };

  const verdict = ({ alarm }: Score) =>
    alarm ? <StatusPill tone="danger">{tr(lang, "Фишинг", "Phishing")}</StatusPill> : <StatusPill tone="ok">{tr(lang, "Норма", "Normal")}</StatusPill>;
  const columns: Column<Row>[] = [
    { id: "n", header: "№", align: "end", width: "48px", cell: (r) => r.n },
    {
      id: "input",
      header: tr(lang, "Адрес", "Address"),
      cell: (r) => (
        <span className={styles.input}>
          {r.input}
          {r.host !== r.input && (
            <span className={styles.cut}>
              {tr(lang, "Модели читают:", "The models read:")} {r.host}
            </span>
          )}
        </span>
      ),
    },
    { id: "tfidf", header: "TF-IDF", align: "end", width: "88px", cell: (r) => r.tfidf.score.toFixed(4) },
    { id: "tfidf-verdict", header: tr(lang, "Решение", "Verdict"), width: "120px", cell: (r) => verdict(r.tfidf) },
    { id: "mlp", header: "MLP", align: "end", width: "88px", cell: (r) => r.mlp.score.toFixed(4) },
    { id: "mlp-verdict", header: tr(lang, "Решение", "Verdict"), width: "120px", cell: (r) => verdict(r.mlp) },
  ];

  return (
    <div className={shared.stack}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field
          label={tr(lang, "Адреса, по одному в строке", "Addresses, one per line")}
          hint={tr(
            lang,
            "Модели читают только имя сайта, как обычный текст. Страница не открывает адрес и никуда его не отправляет.",
            "The models read only the host name, as plain text. The page does not open the address or send it anywhere.",
          )}
          error={error}
        >
          {(control) => (
            <Textarea {...control} className={styles.text} rows={5} value={text} onChange={(e) => setText(e.target.value)}
              spellCheck={false} autoCapitalize="off" autoCorrect="off" />
          )}
        </Field>
        <div className={styles.actions}>
          <Button type="submit" variant="primary">{tr(lang, "Проверить", "Check")}</Button>
          <Button variant="quiet" onClick={example}>{tr(lang, "Показать на примере", "Show an example")}</Button>
        </div>
      </form>
      <div role="status">
        {rows && (
          <p className={shared.line}>
            {tr(lang, "Фишинг по TF-IDF", "Phishing by TF-IDF")}: {rows.filter((r) => r.tfidf.alarm).length} {tr(lang, "из", "of")} {rows.length},{" "}
            {tr(lang, "по MLP", "by MLP")}: {rows.filter((r) => r.mlp.alarm).length} {tr(lang, "из", "of")} {rows.length}.{" "}
            {tr(lang, "Пороги", "Thresholds")}: {models.tfidf.threshold.toFixed(4)} {tr(lang, "и", "and")} {models.mlp.threshold.toFixed(4)}
          </p>
        )}
      </div>
      {rows && <DataTable caption={tr(lang, "Результат проверки", "Check result")} captionHidden columns={columns} rows={rows} rowKey={(r) => r.n} />}
    </div>
  );
}

export function AddressCheck() {
  const { lang } = useSession();
  const loaded = useResource((signal) => getMidtermModels({ signal }), []);
  return (
    <DataState resource={loaded} loadingLabel={tr(lang, "Загружаем модели…", "Loading the models…")}>
      {({ models }) =>
        models ? <CheckForm models={models} /> : <p className={shared.notRun}>{tr(lang, "Модели ещё не выложены на сервер.", "The models are not on the server yet.")}</p>
      }
    </DataState>
  );
}
