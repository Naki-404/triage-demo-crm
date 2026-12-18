import { SectionHead } from "../ui";

type Props = {
  lang: "ru" | "en";
  pending: boolean;
  taxError: string | null;
  tax: Record<string, unknown> | null;
  onCheckTax: () => void;
};

export function ClientTaxPanel({ lang, pending, taxError, tax, onCheckTax }: Props) {
  return (
    <div style={{ marginTop: 36 }}>
      <SectionHead
        title={lang === "ru" ? "Налоговый статус (ЭСФ)" : "Tax status (ESF)"}
        right={
          <button className="btn btn-sm" type="button" onClick={onCheckTax} disabled={pending}>
            {lang === "ru" ? "Запросить" : "Check"}
          </button>
        }
      />
      {taxError && <p className="error">{taxError}</p>}
      {!tax && !taxError && (
        <p className="empty">{lang === "ru" ? "Не запрашивался" : "Not requested"}</p>
      )}
      {tax && (
        <dl className="dl">
          {Object.entries(tax).map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{k}</dt>
              <dd className={typeof v === "number" ? "mono" : undefined}>{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
