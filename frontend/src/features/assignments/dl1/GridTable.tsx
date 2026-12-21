import { useSession } from "../../../app/session";
import { tr, type Lang } from "../../../lib/format";
import { DataTable, StatusPill, type Column } from "../../../ui";
import type { Grid } from "./artifacts";
import { cellValue } from "./format";

type Row = { index: number; values: Record<string, unknown> };

/** Measurement columns get words; hyperparameter names stay as the code spells them (C, alpha, lr, ...). */
const HEADERS: Record<string, [string, string]> = {
  val_PR_AUC: ["Val PR-AUC", "Val PR-AUC"],
  fit_s: ["Обучение, с", "Fit, s"],
  train_s: ["Обучение, с", "Train, s"],
  epoch_s: ["Эпоха, с", "Epoch, s"],
  iterations: ["Итераций", "Iterations"],
  converged: ["Сошлась", "Converged"],
  best_epoch: ["Лучшая эпоха", "Best epoch"],
  epochs_run: ["Эпох всего", "Epochs run"],
  seed: ["Сид", "Seed"],
};

export function columnHeader(key: string, lang: Lang): string {
  const h = HEADERS[key];
  return h ? tr(lang, h[0], h[1]) : key;
}

/**
 * A tuning or seed table saved as DataFrame records. Numeric columns align right; the row with the best
 * validation PR-AUC is marked in words when `markBest` is set (the notebooks choose on it).
 */
export function GridTable({ grid, caption, markBest = false }: { grid: Grid; caption: string; markBest?: boolean }) {
  const { lang } = useSession();
  const first = grid.rows[0] ?? {};
  const columns: Column<Row>[] = grid.columns.map((key) => ({
    id: key,
    header: columnHeader(key, lang),
    align: typeof first[key] === "number" ? "end" : "start",
    cell: (r: Row) => cellValue(key, r.values[key], lang),
  }));
  if (markBest) {
    columns.push({
      id: "__best",
      header: <span className="q-sr-only">{tr(lang, "Выбор", "Choice")}</span>,
      cell: (r: Row) => (r.index === grid.best ? <StatusPill tone="ok">{tr(lang, "лучшая на val", "best on val")}</StatusPill> : null),
    });
  }
  const rows: Row[] = grid.rows.map((values, index) => ({ index, values }));
  return <DataTable caption={caption} columns={columns} rows={rows} rowKey={(r) => r.index} />;
}
