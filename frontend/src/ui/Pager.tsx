import { num } from "../lib/format";
import { Button } from "./Button";
import { IconChevronLeft, IconChevronRight } from "./icons";
import styles from "./Pager.module.css";
import { useUiText } from "./uiText";

export type PagerProps = { page: number; pageSize: number; total: number; onPage: (page: number) => void };

/** "26–50 of 340" with previous / next; renders nothing when everything fits on one page. */
export function Pager({ page, pageSize, total, onPage }: PagerProps) {
  const text = useUiText();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className={styles.pager} aria-label={text.pager}>
      <span className={styles.range}>
        {num(from)}–{num(to)} {text.of} {num(total)}
      </span>
      <div className={styles.buttons}>
        <Button size="sm" variant="quiet" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <IconChevronLeft />
          {text.prev}
        </Button>
        <Button size="sm" variant="quiet" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {text.next}
          <IconChevronRight />
        </Button>
      </div>
    </nav>
  );
}
