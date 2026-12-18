import { ReactNode, useState } from "react";
import { Lang, statusOf, tr } from "../format";
import { applyTheme, currentTheme, type Theme } from "../theme";
import { Close } from "./icons";

export function ThemeToggle({ lang }: { lang: Lang }) {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      className="btn btn-sm btn-quiet"
      type="button"
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
    >
      {next === "light" ? tr(lang, "Светлая тема", "Light theme") : tr(lang, "Тёмная тема", "Dark theme")}
    </button>
  );
}

export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="head">
      <div>
        <h1>{title}</h1>
        {subtitle && <div className="sub">{subtitle}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** Заголовок раздела: подпись слева, справа ссылка или мета. */
export function SectionHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {right}
    </div>
  );
}

export function StatusBadge({ kind, status, lang }: { kind: "contract" | "payment" | "installment"; status: string; lang: Lang }) {
  const s = statusOf(kind, status, lang);
  return <span className={`state ${s.tone}`}>{s.label}</span>;
}

export function Pager({ lang, page, total, pageSize, onPage }: { lang: Lang; page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="pager">
      <span>
        {tr(lang, "Стр.", "Page")} {page} / {pages} · {total}
      </span>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn btn-sm" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {tr(lang, "Назад", "Prev")}
        </button>
        <button className="btn btn-sm" type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {tr(lang, "Вперёд", "Next")}
        </button>
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between" style={{ marginBottom: 16 }}>
          <h3>{title}</h3>
          <button className="btn btn-sm btn-quiet" type="button" onClick={onClose} aria-label="Закрыть">
            <Close />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}
