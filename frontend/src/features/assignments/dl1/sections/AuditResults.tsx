import { useSession } from "../../../../app/session";
import { tr } from "../../../../lib/format";
import { DataTable, Stat, StatRow } from "../../../../ui";
import { parseAudit, type AuditFinding, type LabelCount } from "../artifacts";
import { count, percent } from "../format";
import { NoKnownFields } from "../TaskSection";
import styles from "../Dl1.module.css";

/** Task 1: the audit figures, the findings table the notebook wrote, and the raw label distribution. */
export function AuditResults({ data }: { data: unknown }) {
  const { lang } = useSession();
  const a = parseAudit(data);
  if (a.rows === undefined && a.findings.length === 0 && a.labelCounts.length === 0) return <NoKnownFields />;
  const total = a.labelCounts.reduce((s, l) => s + l.rows, 0);
  return (
    <div className={styles.stack}>
      <StatRow>
        <Stat label={tr(lang, "Строк", "Rows")} value={count(a.rows)} note={`${count(a.features)} ${tr(lang, "признаков", "features")}`} />
        <Stat label={tr(lang, "Точные дубликаты", "Exact duplicates")} value={count(a.exactDuplicates)}
          note={a.rows ? percent(((a.exactDuplicates ?? 0) / a.rows) * 100) : undefined} />
        <Stat label={tr(lang, "Конфликтующие строки", "Conflicting rows")} value={count(a.conflictingRows)}
          note={`${count(a.conflictingVectors)} ${tr(lang, "векторов с разными метками", "vectors with different labels")}`} />
        <Stat label={tr(lang, "Строки с NaN или Inf", "Rows with NaN or Inf")} value={count(a.invalidRows)} />
      </StatRow>

      {a.findings.length > 0 && (
        <DataTable<AuditFinding>
          caption={tr(lang, "Находки аудита (текст из ноутбука)", "Audit findings (text from the notebook)")}
          columns={[
            { id: "finding", header: tr(lang, "Находка", "Finding"), width: "20%", cell: (r) => r.finding },
            { id: "result", header: tr(lang, "Результат", "Result"), width: "38%", cell: (r) => <span className={styles.wrapText}>{r.result}</span> },
            { id: "conclusion", header: tr(lang, "Вывод", "Conclusion"), cell: (r) => <span className={styles.wrapText}>{r.conclusion}</span> },
          ]}
          rows={a.findings}
          rowKey={(r) => r.finding}
        />
      )}

      {a.labelCounts.length > 0 && (
        <DataTable<LabelCount>
          caption={tr(lang, "Исходные метки", "Raw labels")}
          columns={[
            { id: "label", header: tr(lang, "Метка", "Label"), cell: (r) => r.label },
            { id: "rows", header: tr(lang, "Строк", "Rows"), align: "end", cell: (r) => count(r.rows) },
            { id: "share", header: tr(lang, "Доля", "Share"), align: "end", cell: (r) => (total > 0 ? percent((r.rows / total) * 100, 3) : "—") },
          ]}
          rows={a.labelCounts}
          rowKey={(r) => r.label}
        />
      )}
    </div>
  );
}
