import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ContractDetail } from "../api";
import { Empty, Modal, PageHead, SectionHead, StatusBadge } from "../components/ui";
import { ArrowLeft } from "../components/icons";
import { dateTime, kzt, Lang, shortDate, tr } from "../format";

export function ContractPage({ lang, canWrite }: { lang: Lang; canWrite: boolean }) {
  const { id } = useParams();
  const num = Number(id);
  const [c, setC] = useState<ContractDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "kaspi" | "card">("kaspi");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!num) return;
    api.contract(num).then(setC).catch((err) => setError(err instanceof Error ? err.message : "Error"));
  }, [num]);

  async function run(action: () => Promise<ContractDetail>, ok: string) {
    setPending(true);
    setError(null);
    try {
      setC(await action());
      setNotice(ok);
      setPaying(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setPending(false);
    }
  }

  function openPayment() {
    const next = c?.installments.find((i) => i.status !== "paid" && i.status !== "cancelled");
    const rest = c ? Number(c.total_kzt) - Number(c.paid_kzt) : 0;
    setAmount(String(next ? Number(next.amount_kzt) : rest));
    setPaying(true);
  }

  function onPay(e: FormEvent) {
    e.preventDefault();
    run(() => api.takePayment(num, amount, method), tr(lang, "Оплата принята", "Payment recorded"));
  }

  if (error && !c) return <p className="error">{error}</p>;
  if (!c) return <p className="muted">{tr(lang, "Загрузка", "Loading")}</p>;

  const total = Number(c.total_kzt);
  const paid = Number(c.paid_kzt);
  const rest = total - paid;
  const pct = Math.min(100, Math.round((paid / Math.max(total, 1)) * 100));

  return (
    <div>
      <Link to="/contracts" className="backlink"><ArrowLeft className="sm" /> {tr(lang, "Договоры", "Contracts")}</Link>
      <PageHead
        title={`${tr(lang, "Договор", "Contract")} ${c.number}`}
        subtitle={c.client_name}
        actions={
          canWrite && (
            <>
              {c.status === "draft" && (
                <button className="btn btn-primary" type="button" disabled={pending} onClick={() => run(() => api.signContract(num), tr(lang, "Договор подписан", "Contract signed"))}>
                  {tr(lang, "Подписать", "Sign")}
                </button>
              )}
              {c.status === "active" && rest > 0 && (
                <button className="btn btn-primary" type="button" onClick={openPayment}>
                  {tr(lang, "Принять оплату", "Take payment")}
                </button>
              )}
              <a className="btn" href={`/api/contracts/${c.id}/export/1c`}>
                {tr(lang, "Выгрузка в 1С", "Export to 1C")}
              </a>
            </>
          )
        }
      />
      {notice && <div className="notice ok">{notice}</div>}
      {error && <p className="error">{error}</p>}

      <div className="summary">
        <div className="cell">
          <div className="k">{tr(lang, "Статус", "Status")}</div>
          <div className="v" style={{ fontSize: 20 }}>
            <StatusBadge kind="contract" status={c.status} lang={lang} />
          </div>
          <div className="n">{tr(lang, "подписан", "signed")} {shortDate(c.signed_at ?? c.created_at)}</div>
        </div>
        <div className="cell">
          <div className="k">{tr(lang, "Остаток к оплате", "Outstanding")}</div>
          <div className={`v${rest > 0 ? " lead" : ""}`}>{kzt(rest)}</div>
          <div className="n">{pct}% {tr(lang, "оплачено", "paid")}</div>
        </div>
        <div className="cell">
          <div className="k">{tr(lang, "Оплачено", "Paid")}</div>
          <div className="v">{kzt(paid)}</div>
          <div className="n">{c.payments.length} {tr(lang, "операций", "transactions")}</div>
        </div>
        <div className="cell">
          <div className="k">{tr(lang, "Сумма договора", "Contract total")}</div>
          <div className="v">{kzt(total)}</div>
          <div className="n">{c.discount_pct ? `${tr(lang, "скидка", "discount")} ${c.discount_pct}%` : tr(lang, "без скидки", "no discount")}</div>
        </div>
      </div>

      <div className="split section">
        <div>
          <SectionHead
            title={tr(lang, "График платежей", "Installment schedule")}
            right={<span className="meta">{c.installments.length ? `${c.installments.length} ${tr(lang, "взносов", "installments")}` : ""}</span>}
          />
          {c.installments.length === 0 ? (
            <Empty text={tr(lang, "Оплата одним платежом", "Paid in one payment")} />
          ) : (
            <div className="ledger">
              {c.installments.map((i) => {
                const overdue = i.overdue && i.status === "scheduled";
                const tone = i.status === "paid" ? "ok" : overdue ? "overdue" : "";
                return (
                  <div className="ledger-row" key={i.id}>
                    <span className={`ledger-dot ${tone}`} />
                    <div className="grow">
                      <div>{tr(lang, "Платёж", "Payment")} {i.seq}</div>
                      <div className="sub">
                        {shortDate(i.due_date)} · {tr(lang, overdue ? "просрочен" : i.status === "paid" ? "оплачен" : "по графику", overdue ? "overdue" : i.status === "paid" ? "paid" : "scheduled")}
                      </div>
                    </div>
                    <span className="num">{kzt(i.amount_kzt)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rail">
          <SectionHead title={tr(lang, "Условия", "Terms")} />
          <dl className="dl">
            <dt>{tr(lang, "Клиент", "Client")}</dt>
            <dd><Link to={`/clients/${c.client_id}`}>{c.client_name}</Link></dd>
            <dt>{tr(lang, "Номер", "Number")}</dt>
            <dd className="mono">{c.number}</dd>
            <dt>{tr(lang, "Курсы", "Courses")}</dt>
            <dd>{c.enrollments.length}</dd>
          </dl>
          {c.enrollments.length > 0 && (
            <div className="rows" style={{ marginTop: 12 }}>
              {c.enrollments.map((e) => (
                <div className="r" key={e.id}>
                  <span className="grow">
                    {e.course_title}
                    {e.discount_pct ? <span className="faint"> · −{e.discount_pct}%</span> : null}
                  </span>
                  <span className="num">{kzt(e.price_kzt)}</span>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 36 }}>
            <SectionHead title={tr(lang, "Оплаты", "Payments")} />
            {c.payments.length === 0 ? (
              <Empty text={tr(lang, "Оплат ещё не было", "No payments yet")} />
            ) : (
              <div className="rows">
                {c.payments.map((p) => (
                  <div className="r" key={p.id}>
                    <span className="grow">
                      {dateTime(p.paid_at ?? p.created_at)}
                      <div className="sub">{p.card_last4 ? `•••• ${p.card_last4}` : tr(lang, "в кассе", "at the desk")}</div>
                    </span>
                    <StatusBadge kind="payment" status={p.status} lang={lang} />
                    <span className="num">{kzt(p.amount_kzt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {paying && (
        <Modal title={tr(lang, "Принять оплату", "Take payment")} onClose={() => setPaying(false)}>
          <form onSubmit={onPay}>
            <label className="field">
              <span>{tr(lang, "Сумма, ₸", "Amount, ₸")}</span>
              <input type="number" min="1" step="0.01" max={rest} value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </label>
            <label className="field">
              <span>{tr(lang, "Способ", "Method")}</span>
              <select value={method} onChange={(e) => setMethod(e.target.value as "cash" | "kaspi" | "card")}>
                <option value="kaspi">Kaspi</option>
                <option value="card">{tr(lang, "Карта в офисе", "Card at the desk")}</option>
                <option value="cash">{tr(lang, "Наличные", "Cash")}</option>
              </select>
            </label>
            <p className="muted" style={{ fontSize: 13 }}>
              {tr(lang, "Остаток по договору:", "Contract balance:")} {kzt(rest)}
            </p>
            <button className="btn btn-primary" type="submit" disabled={pending}>
              {tr(lang, "Провести", "Record")}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
