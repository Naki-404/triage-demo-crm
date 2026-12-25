import type { ReactNode } from "react";
import styles from "./DataTable.module.css";
import { IconSortAsc, IconSortDesc } from "./icons";
import { useUiText } from "./uiText";

export type SortDirection = "asc" | "desc";
export type SortState = { column: string; direction: SortDirection } | null;

export type Column<T> = {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** "end" for figures: right aligned, mono, tabular. */
  align?: "start" | "end";
  /** Makes the header a sort button; the caller decides which ids the server accepts. */
  sortable?: boolean;
  /** CSS width, e.g. "120px" or "20%". */
  width?: string;
};

export type DataTableProps<T> = {
  /** Table caption; required for screen readers, may be visually hidden. */
  caption: string;
  captionHidden?: boolean;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string | number;
  sort?: SortState;
  onSort?: (next: SortState) => void;
  /** Dims a row (e.g. a closed task); meaning must also be in a cell's text. */
  isRowMuted?: (row: T) => boolean;
};

function nextSort(current: SortState | undefined, column: string): SortState {
  if (!current || current.column !== column) return { column, direction: "asc" };
  return { column, direction: current.direction === "asc" ? "desc" : "asc" };
}

/** Ruled ledger table with a double rule under the header; sortable headers expose aria-sort. */
export function DataTable<T>({ caption, captionHidden, columns, rows, rowKey, sort, onSort, isRowMuted }: DataTableProps<T>) {
  const text = useUiText();
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <caption className={captionHidden ? "q-sr-only" : styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => {
              const active = sort?.column === col.id ? sort.direction : undefined;
              const ariaSort = active === "asc" ? "ascending" : active === "desc" ? "descending" : col.sortable ? "none" : undefined;
              return (
                <th key={col.id} scope="col" aria-sort={ariaSort} style={col.width ? { width: col.width } : undefined}
                  className={col.align === "end" ? styles.end : undefined}>
                  {col.sortable && onSort ? (
                    <button type="button" className={styles.sort} onClick={() => onSort(nextSort(sort, col.id))}>
                      {col.header}
                      {active === "asc" && <IconSortAsc />}
                      {active === "desc" && <IconSortDesc />}
                      {active && <span className="q-sr-only">, {active === "asc" ? text.sortAsc : text.sortDesc}</span>}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={isRowMuted?.(row) ? styles.muted : undefined}>
              {columns.map((col) => (
                <td key={col.id} className={col.align === "end" ? styles.end : undefined}>
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
