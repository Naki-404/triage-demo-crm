import { useSession } from "../../../../app/session";
import { tr } from "../../../../lib/format";
import { DataTable, StatusPill } from "../../../../ui";
import { dedupReconciles, parseSplits, type SplitOverlap, type SplitSize } from "../artifacts";
import { count, percent } from "../format";
import { NoKnownFields } from "../TaskSection";
import styles from "../Dl1.module.css";

/** Task 2: the dedup ledger (raw − duplicates − conflicts = clean), split sizes, and the overlap check. */
export function SplitsResults({ data }: { data: unknown }) {
  const { lang } = useSession();
  const s = parseSplits(data);
  if (s.rawRows === undefined && s.sizes.length === 0 && s.overlap.length === 0) return <NoKnownFields />;
  const adds = dedupReconciles(s);
  const clean = s.overlap.every((o) => o.rows === 0);

  return (
    <div className={styles.stack}>
      <div className={styles.twoCol}>
        <table className={styles.ledger}>
          <caption className={styles.ledgerCaption}>{tr(lang, "Дедупликация до сплита", "Deduplication before the split")}</caption>
          <tbody>
            <tr>
              <th scope="row">{tr(lang, "Сырые строки", "Raw rows")}</th>
              <td>{count(s.rawRows)}</td>
            </tr>
            <tr>
              <th scope="row">{tr(lang, "− точные дубликаты", "− exact duplicates")}</th>
              <td>{count(s.exactDuplicatesRemoved)}</td>
            </tr>
            <tr>
              <th scope="row">
                {tr(lang, "− строки с конфликтом меток", "− rows with conflicting labels")}
                {s.conflictingVectors !== undefined && (
                  <span className={styles.rowNote}> ({count(s.conflictingVectors)} {tr(lang, "векторов", "vectors")})</span>
                )}
              </th>
              <td>{count(s.conflictingRowsDropped)}</td>
            </tr>
            <tr className={styles.total}>
              <th scope="row">{tr(lang, "= строк после очистки", "= rows after cleaning")}</th>
              <td>{count(s.rowsAfterDedup)}</td>
            </tr>
          </tbody>
        </table>

        <dl className={styles.facts}>
          <dt>{tr(lang, "Сверка", "Check")}</dt>
          <dd>
            {adds === null ? "—" : adds ? (
              <StatusPill tone="ok">{tr(lang, "сходится", "adds up")}</StatusPill>
            ) : (
              <StatusPill tone="warn">{tr(lang, "не сходится", "does not add up")}</StatusPill>
            )}
          </dd>
          <dt>{tr(lang, "Колонки признаков", "Feature columns")}</dt>
          <dd>
            {count(s.featureColumnsRaw)} {tr(lang, "сырых", "raw")} → {count(s.featureColumnsClean)} {tr(lang, "после очистки", "clean")} →{" "}
            {count(s.featureColumnsModel)} {tr(lang, "в модели", "in the model")}
          </dd>
          {s.constantRemoved.length > 0 && (
            <>
              <dt>{tr(lang, "Удалены как константные", "Removed as constant")}</dt>
              <dd className={styles.wrapText}>{s.constantRemoved.join(", ")}</dd>
            </>
          )}
          <dt>{tr(lang, "Сид сплита", "Split seed")}</dt>
          <dd>{count(s.seed)}</dd>
        </dl>
      </div>

      {s.sizes.length > 0 && (
        <DataTable<SplitSize>
          caption={tr(lang, "Размеры сплитов (стратификация по исходной метке)", "Split sizes (stratified by the original label)")}
          columns={[
            { id: "split", header: tr(lang, "Сплит", "Split"), cell: (r) => r.split },
            { id: "rows", header: tr(lang, "Строк", "Rows"), align: "end", cell: (r) => count(r.rows) },
            { id: "share", header: tr(lang, "Доля", "Share"), align: "end", cell: (r) => percent(r.sharePct, 1) },
            { id: "benign", header: "BENIGN", align: "end", cell: (r) => count(r.benign) },
            { id: "attack", header: tr(lang, "Атаки", "Attacks"), align: "end", cell: (r) => count(r.attack) },
            { id: "attackPct", header: tr(lang, "Доля атак", "Attack share"), align: "end", cell: (r) => percent(r.attackPct, 3) },
          ]}
          rows={s.sizes}
          rowKey={(r) => r.split}
        />
      )}

      {s.overlap.length > 0 && (
        <DataTable<SplitOverlap>
          caption={
            clean
              ? tr(lang, "Проверка пересечений: общих строк нет", "Overlap check: no shared rows")
              : tr(lang, "Проверка пересечений: есть общие строки", "Overlap check: shared rows found")
          }
          columns={[
            { id: "pair", header: tr(lang, "Пара сплитов", "Split pair"), cell: (r) => r.pair },
            { id: "rows", header: tr(lang, "Общих строк", "Shared rows"), align: "end", cell: (r) => count(r.rows) },
            {
              id: "state",
              header: tr(lang, "Итог", "Result"),
              cell: (r) =>
                r.rows === 0 ? (
                  <StatusPill tone="ok">{tr(lang, "утечки нет", "no leakage")}</StatusPill>
                ) : (
                  <StatusPill tone="danger">{tr(lang, "утечка", "leakage")}</StatusPill>
                ),
            },
          ]}
          rows={s.overlap}
          rowKey={(r) => r.pair}
        />
      )}
    </div>
  );
}
