/**
 * Midterm of the research project: a check form for both baselines, then the numbers the notebook saved.
 * One GET /api/deep-learning/midterm (any role); null is "not run yet".
 */
import { getMidtermResults } from "../../../api/assignments";
import { useSession } from "../../../app/session";
import { dateTime, tr, type Lang } from "../../../lib/format";
import { useResource } from "../../../lib/useResource";
import { DataState, DataTable, PageHeader, Section, StatusPill, type Column } from "../../../ui";
import { isObj } from "../dl1/artifacts";
import { count, fixed, percent } from "../dl1/format";
import { numberAt } from "../dl2/results";
import type { AssignmentPageProps } from "../registry";
import { AddressCheck } from "./AddressCheck";
import { label, mean, numberIn, rowsAt, type Row } from "./results";
import styles from "../dl1/Dl1.module.css";

const share = (v: number | undefined, digits = 1) => percent(v === undefined ? v : 100 * v, digits);

/** A column with the number stored under `key`. */
const figure = (key: string, header: string, format: (v: number | undefined) => string = count): Column<Row> => ({
  id: key,
  header,
  align: "end",
  cell: (row) => format(numberIn(row, key)),
});
const named = (key: string, header: string, lang: Lang): Column<Row> => ({
  id: key,
  header,
  cell: (row) => <span className={styles.wrapText}>{label(lang, row[key])}</span>,
});
const metrics = (): Column<Row>[] => [
  figure("PR-AUC", "PR-AUC", fixed),
  figure("F1", "F1", fixed),
  figure("precision", "Precision", fixed),
  figure("recall", "Recall", fixed),
  figure("FPR", "FPR", (v) => share(v, 2)),
];

function Question() {
  const { lang } = useSession();
  return (
    <dl className={styles.facts} style={{ paddingTop: 0 }}>
      <dt>{tr(lang, "Вопрос", "Question")}</dt>
      <dd>
        {tr(
          lang,
          "Находит ли символьная нейросеть фишинг на незнакомых доменах лучше классической модели, если убрать подсказки формата?",
          "Does a character-level neural network find phishing on unseen domains better than a classical model, once the format shortcuts are removed?",
        )}
      </dd>
      <dt>{tr(lang, "Гипотеза", "Hypothesis")}</dt>
      <dd>
        {tr(
          lang,
          "На незнакомых доменах символьная CNN даёт PR-AUC выше, чем TF-IDF с логистической регрессией. Её проверяет End term.",
          "On unseen domains a character-level CNN reaches a higher PR-AUC than TF-IDF with logistic regression. The Endterm tests it.",
        )}
      </dd>
      <dt>{tr(lang, "Главная метрика", "Main metric")}</dt>
      <dd>{tr(lang, "PR-AUC на тестовой части, фишинг — положительный класс", "PR-AUC on the test part, phishing is the positive class")}</dd>
    </dl>
  );
}

function Data({ data }: { data: unknown }) {
  const { lang } = useSession();
  const clean = (row: Row) => Object.values(row).every((v) => typeof v !== "number" || v === 0);
  return (
    <div className={styles.stack}>
      <dl className={styles.facts} style={{ paddingTop: 0 }}>
        <dt>{tr(lang, "Датасет", "Dataset")}</dt>
        <dd>PhiUSIIL Phishing URL Dataset, UCI 967, CC BY 4.0</dd>
        <dt>{tr(lang, "Строк в файле", "Rows in the file")}</dt>
        <dd>
          {count(numberAt(data, "dataset", "rows"))}: {tr(lang, "обычных", "legitimate")} {count(numberAt(data, "dataset", "legitimate"))},{" "}
          {tr(lang, "фишинговых", "phishing")} {count(numberAt(data, "dataset", "phishing"))}
        </dd>
        <dt>{tr(lang, "Период", "Time period")}</dt>
        <dd>{tr(lang, "в основном 2023 год, точных дат авторы не дают", "mostly 2023, the authors give no exact dates")}</dd>
        <dt>{tr(lang, "Вход модели", "Model input")}</dt>
        <dd>{tr(lang, "имя сайта без https://, www. и пути", "the host name without https://, www. and the path")}</dd>
      </dl>
      <DataTable
        caption={tr(
          lang,
          `Подсказки формата: одно правило «нет https://www., значит, фишинг» верно для ${share(numberAt(data, "one_rule_accuracy"))} строк`,
          `Format shortcuts: one rule, "no https://www. means phishing", is right for ${share(numberAt(data, "one_rule_accuracy"))} of the rows`,
        )}
        columns={[
          named("trait", tr(lang, "Признак", "Trait"), lang),
          figure("legitimate", tr(lang, "Обычные", "Legitimate"), share),
          figure("phishing", tr(lang, "Фишинг", "Phishing"), share),
        ]}
        rows={rowsAt(data, "shortcuts")}
        rowKey={(r) => r.trait ?? ""}
      />
      <DataTable
        caption={tr(lang, "Очистка по шагам", "Cleaning step by step")}
        columns={[
          named("step", tr(lang, "Шаг", "Step"), lang),
          figure("rows removed", tr(lang, "Убрано строк", "Rows removed")),
          figure("columns removed", tr(lang, "Убрано столбцов", "Columns removed")),
          figure("rows left", tr(lang, "Осталось строк", "Rows left")),
        ]}
        rows={rowsAt(data, "cleaning")}
        rowKey={(r) => r.step ?? ""}
      />
      <DataTable
        caption={tr(lang, "Разбиение: все адреса одного домена лежат в одной части", "Split: all addresses of one domain stay in one part")}
        columns={[
          named("part", tr(lang, "Часть", "Part"), lang),
          figure("rows", tr(lang, "Строк", "Rows")),
          figure("domains", tr(lang, "Доменов", "Domains")),
          figure("legitimate", tr(lang, "Обычных", "Legitimate")),
          figure("phishing", tr(lang, "Фишинговых", "Phishing")),
          figure("phishing share", tr(lang, "Доля фишинга", "Phishing share"), share),
        ]}
        rows={rowsAt(data, "split")}
        rowKey={(r) => r.part ?? ""}
      />
      <DataTable
        caption={tr(lang, "Проверка утечки: что общего у двух частей", "Leakage check: what two parts have in common")}
        columns={[
          named("pair", tr(lang, "Части", "Parts"), lang),
          figure("exact duplicates", tr(lang, "Точные копии", "Exact copies")),
          figure("near duplicates (differ only in digits)", tr(lang, "Отличаются только цифрами", "Differ only in digits")),
          figure("rows from a shared domain", tr(lang, "Общий домен", "Shared domain")),
          {
            id: "state",
            header: tr(lang, "Итог", "Result"),
            cell: (r) =>
              clean(r) ? (
                <StatusPill tone="ok">{tr(lang, "утечки нет", "no leakage")}</StatusPill>
              ) : (
                <StatusPill tone="danger">{tr(lang, "утечка", "leakage")}</StatusPill>
              ),
          },
        ]}
        rows={rowsAt(data, "leakage_checks")}
        rowKey={(r) => r.pair ?? ""}
      />
    </div>
  );
}

function Baselines({ data }: { data: unknown }) {
  const { lang } = useSession();
  return (
    <DataTable
      caption={tr(lang, "Тестовая часть; порог каждой модели выбран на validation", "Test part; the threshold of each model was chosen on validation")}
      columns={[
        named("model", tr(lang, "Модель", "Model"), lang),
        ...metrics(),
        figure("training time, s", tr(lang, "Обучение, с", "Training, s"), (v) => fixed(v, 1)),
        figure("inference, ms per 1,000", tr(lang, "Проверка 1000 адресов, мс", "1,000 addresses, ms"), (v) => fixed(v, 1)),
      ]}
      rows={rowsAt(data, "baselines")}
      rowKey={(r) => r.model ?? ""}
    />
  );
}

function Audit({ data }: { data: unknown }) {
  const { lang } = useSession();
  const rotation = rowsAt(data, "rotation");
  const splits = ["random split", "split by domain"].map((name) => ({ name, values: rotation.map((r) => numberIn(r, name)) }));
  return (
    <div className={styles.stack}>
      <DataTable
        caption={tr(lang, "Одна и та же классическая модель на четырёх наборах", "The same classical model on four set-ups")}
        columns={[
          named("variant", tr(lang, "Данные и деление", "Data and split"), lang),
          ...metrics(),
          figure("exact duplicates", tr(lang, "Точные копии", "Exact copies")),
          figure("near duplicates (differ only in digits)", tr(lang, "Отличаются только цифрами", "Differ only in digits")),
          figure("rows from a shared domain", tr(lang, "Общий домен", "Shared domain")),
        ]}
        rows={rowsAt(data, "audit")}
        rowKey={(r) => r.variant ?? ""}
      />
      {rotation.length > 0 && (
        <DataTable
          caption={tr(lang, "PR-AUC, когда тестом по очереди служит каждая из семи частей", "PR-AUC when each of the seven parts is the test part in turn")}
          columns={[
            { id: "name", header: tr(lang, "Деление", "Split"), cell: (r) => label(lang, r.name) },
            ...rotation.map((_, i): Column<(typeof splits)[number]> => ({ id: `p${i}`, header: String(i + 1), align: "end", cell: (r) => fixed(r.values[i], 3) })),
            { id: "mean", header: tr(lang, "Среднее", "Mean"), align: "end", cell: (r) => fixed(mean(r.values), 3) },
          ]}
          rows={splits}
          rowKey={(r) => r.name}
        />
      )}
    </div>
  );
}

export function MidtermPage({ assignment }: AssignmentPageProps) {
  const { lang, can } = useSession();
  const allowed = can("assignments.read");
  const loaded = useResource((signal) => getMidtermResults({ signal }), [], allowed);

  return (
    <>
      <PageHeader
        back={{ to: "/assignments", label: tr(lang, "Все задания", "All assignments") }}
        title={assignment.course}
        subtitle={tr(lang, assignment.title.ru, assignment.title.en)}
        meta={`${assignment.code} · PhiUSIIL · 50 ${tr(lang, "баллов", "points")}`}
      />
      {allowed && (
        <div className={styles.results}>
          <Section title={tr(lang, "Проверить самому", "Try it yourself")}>
            <AddressCheck />
          </Section>
          <DataState resource={loaded} loadingLabel={tr(lang, "Загружаем результаты ноутбука…", "Loading notebook results…")}>
            {({ results }) => {
              const saved = isObj(results) && typeof results.saved_at === "string" ? results.saved_at : null;
              return (
                <>
                  <Section title={tr(lang, "Шаг 1. Вопрос исследования", "Step 1. Research question")}>
                    <Question />
                  </Section>
                  <Section
                    title={tr(lang, "Шаг 2. Данные и разбиение", "Step 2. Data and split")}
                    aside={saved && <span className={styles.meta}>midterm_baseline.ipynb · {tr(lang, "сохранено", "saved")} {dateTime(saved, lang)}</span>}
                  >
                    {isObj(results) ? (
                      <Data data={results} />
                    ) : (
                      <p className={styles.notRun}>
                        {tr(lang, "Ещё не запускали. Результаты появятся после запуска", "Not run yet. Results appear after running")}{" "}
                        <code>midterm_baseline.ipynb</code>
                      </p>
                    )}
                  </Section>
                  {isObj(results) && (
                    <>
                      <Section title={tr(lang, "Шаг 3. Базовые модели", "Step 3. Baselines")}>
                        <Baselines data={results} />
                      </Section>
                      <Section title={tr(lang, "Шаг 5. Проверка утечки", "Step 5. Leakage audit")}>
                        <Audit data={results} />
                      </Section>
                    </>
                  )}
                </>
              );
            }}
          </DataState>
        </div>
      )}
    </>
  );
}
