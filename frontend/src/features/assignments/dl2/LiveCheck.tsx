/** The form that runs both networks on pasted input. The weights come once from the server, the input stays in the browser. */
import { useState, type FormEvent } from "react";
import { getDl2Models } from "../../../api/assignments";
import type { Dl2Network } from "../../../api/types";
import { useSession } from "../../../app/session";
import { tr } from "../../../lib/format";
import { useResource } from "../../../lib/useResource";
import { Button, DataState, DataTable, Field, StatusPill, Tabs, Textarea, type Column } from "../../../ui";
import { checkBlocks, checkUrls, eventTokens, inputLines, type Verdict } from "./networks";
import shared from "../dl1/Dl1.module.css";
import styles from "./LiveCheck.module.css";

const MAX_LINES = 200;
const URL_EXAMPLE = ["https://www.example-library.org", "http://example-library.org/catalogue/search?q=maps"];

type Kind = "url" | "events";
type Row = Verdict & { n: number };

function CheckForm({ kind, net }: { kind: Kind; net: Dl2Network }) {
  const { lang } = useSession();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const isUrl = kind === "url";

  const check = (value: string) => {
    const lines = inputLines(value);
    const bad = isUrl ? -1 : lines.findIndex((l) => eventTokens(l).length === 0);
    let problem: string | null = null;
    if (!lines.length) problem = isUrl ? tr(lang, "Вставьте хотя бы одну ссылку.", "Paste at least one URL.") : tr(lang, "Вставьте хотя бы один блок.", "Paste at least one block.");
    else if (lines.length > MAX_LINES) problem = tr(lang, `Строк ${lines.length}, а за один раз можно проверить ${MAX_LINES}.`, `${lines.length} lines; the limit is ${MAX_LINES} at a time.`);
    else if (bad >= 0) problem = tr(lang, `В строке ${bad + 1} нет событий вида E5.`, `Line ${bad + 1} has no events such as E5.`);
    setError(problem);
    setRows(problem ? null : (isUrl ? checkUrls : checkBlocks)(net, lines).map((v, i) => ({ ...v, n: i + 1 })));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    check(text);
  };
  const example = () => {
    const value = (isUrl ? URL_EXAMPLE : net.checks.slice(0, 2).map((c) => c.input)).join("\n");
    setText(value);
    check(value);
  };

  const alerts = rows?.filter((r) => r.alert).length ?? 0;
  const columns: Column<Row>[] = [
    { id: "n", header: "№", align: "end", width: "48px", cell: (r) => r.n },
    {
      id: "input",
      header: isUrl ? tr(lang, "Ссылка", "URL") : tr(lang, "События блока", "Block events"),
      cell: (r) => (
        <span className={styles.input}>
          {r.input}
          {r.cut && (
            <span className={styles.cut}>
              {isUrl
                ? tr(lang, `Модель прочитала только первые ${net.max_len} символов`, `The model read only the first ${net.max_len} characters`)
                : tr(lang, `Модель прочитала только первые ${net.max_len} событий`, `The model read only the first ${net.max_len} events`)}
            </span>
          )}
        </span>
      ),
    },
    { id: "score", header: tr(lang, "Оценка", "Score"), align: "end", width: "96px", cell: (r) => r.score.toFixed(4) },
    {
      id: "verdict",
      header: tr(lang, "Решение модели", "Model's verdict"),
      width: "160px",
      cell: (r) =>
        r.alert ? (
          <StatusPill tone="danger">{isUrl ? tr(lang, "Фишинг", "Phishing") : tr(lang, "Аномалия", "Anomaly")}</StatusPill>
        ) : (
          <StatusPill tone="ok">{tr(lang, "Норма", "Normal")}</StatusPill>
        ),
    },
  ];

  return (
    <div className={shared.stack}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field
          label={isUrl ? tr(lang, "Ссылки, по одной в строке", "URLs, one per line") : tr(lang, "Блоки логов, по одному в строке", "Log blocks, one per line")}
          hint={
            isUrl
              ? tr(lang, "Модель читает ссылку как текст. Сайт её не открывает и никуда не отправляет.", "The model reads a URL as text. The site does not open it or send it anywhere.")
              : tr(lang, "События через пробел, например: E5 E22 E5 E11 E9", "Events separated by spaces, for example: E5 E22 E5 E11 E9")
          }
          error={error}
        >
          {(control) => (
            <Textarea {...control} className={styles.text} rows={6} value={text} onChange={(e) => setText(e.target.value)}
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
            {isUrl ? tr(lang, "Фишинг", "Phishing") : tr(lang, "Аномалии", "Anomalies")}: {alerts} {tr(lang, "из", "of")} {rows.length}.{" "}
            {tr(lang, "Порог тревоги", "Alert threshold")}: {net.threshold.toFixed(4)}
          </p>
        )}
      </div>
      {rows && <DataTable caption={tr(lang, "Результат проверки", "Check result")} captionHidden columns={columns} rows={rows} rowKey={(r) => r.n} />}
    </div>
  );
}

export function LiveCheck() {
  const { lang } = useSession();
  const [tab, setTab] = useState<string>("url");
  const models = useResource((signal) => getDl2Models({ signal }), []);
  return (
    <DataState resource={models} loadingLabel={tr(lang, "Загружаем модели…", "Loading the models…")}>
      {({ web_models: nets }) =>
        nets ? (
          <Tabs
            label={tr(lang, "Что проверить", "What to check")}
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "url", label: tr(lang, "Ссылки", "URLs"), panel: <CheckForm key="url" kind="url" net={nets.url} /> },
              { id: "events", label: tr(lang, "Логи HDFS", "HDFS logs"), panel: <CheckForm key="events" kind="events" net={nets.events} /> },
            ]}
          />
        ) : (
          <p className={shared.notRun}>{tr(lang, "Модели ещё не выложены на сервер.", "The models are not on the server yet.")}</p>
        )
      }
    </DataState>
  );
}
