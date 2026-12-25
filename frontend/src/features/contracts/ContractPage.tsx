/**
 * /contracts/:id: totals, installment schedule, payments, refunds and courses of one contract.
 * Writes (sign, take a payment, 1C export, share, refund) are AM and hidden from a viewer;
 * refunds are only requested for payments that have something refunded.
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { listRefunds, shareContract } from "../../api/billing";
import { contract1cExportUrl } from "../../api/commerce";
import { getContract } from "../../api/reports";
import type { ContractDetail, InstallmentRow, PaymentRow } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { dateTime, daysSince, daysWord, shortDate, toNumber } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { toApiError, useResource } from "../../lib/useResource";
import {
  Button,
  buttonClass,
  DataState,
  DataTable,
  IconDownload,
  LabelPill,
  Money,
  PageHeader,
  Section,
  Stat,
  StatRow,
  StatusPill,
  useToast,
  type Column,
} from "../../ui";
import { paymentSource, paymentStatusOf } from "../payments/labels";
import { PaymentDialog } from "./components/PaymentDialog";
import { RefundDialog } from "./components/RefundDialog";
import { ShareDialog } from "./components/ShareDialog";
import { SignDialog } from "./components/SignDialog";
import styles from "./ContractPage.module.css";
import { contractStatusOf, installmentLabel } from "./labels";
import lists from "./lists.module.css";
import { friendlyError } from "./messages";
import { canTakePayment, isRefundable, outstanding, paidShare } from "./money";

export function ContractPage() {
  const id = positiveInt(useParams().id);
  const t = useT();
  if (id === null) {
    return (
      <>
        <PageHeader title={t("Договор не найден", "Contract not found")} back={{ to: "/contracts", label: t("Договоры", "Contracts") }} />
        <p className="q-muted">{t("В адресе нет номера договора", "The address has no contract number")}</p>
      </>
    );
  }
  // key: a different contract starts with fresh dialogs and state
  return <ContractView key={id} id={id} />;
}

type Dialogs = { kind: "none" } | { kind: "sign" } | { kind: "pay" } | { kind: "refund"; payment: PaymentRow };

function ContractView({ id }: { id: number }) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const canRead = can("clients.read");
  const canWrite = can("contracts.write");
  const canRefund = can("refunds.create");

  const contract = useResource((signal) => getContract(id, { signal }), [id], canRead);
  const [dialog, setDialog] = useState<Dialogs>({ kind: "none" });
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const close = () => setDialog({ kind: "none" });

  const done = (text: string) => {
    close();
    toast({ tone: "ok", text });
    contract.reload();
  };

  const share = async () => {
    setSharing(true);
    try {
      setShareUrl((await shareContract(id)).url);
    } catch (err) {
      const e = friendlyError("share", toApiError(err), lang);
      toast({ tone: "error", text: `${t("Ссылка не создана", "No link was made")}: ${e.detail}`, requestId: e.requestId });
    } finally {
      setSharing(false);
    }
  };

  const c = contract.data;
  const title = c ? `${t("Договор", "Contract")} ${c.number}` : t("Договор", "Contract");
  const actions = c && canWrite && (
    <>
      {c.status === "draft" && (
        <Button variant="primary" onClick={() => setDialog({ kind: "sign" })}>{t("Подписать", "Sign")}</Button>
      )}
      {canTakePayment(c) && (
        <Button variant="primary" onClick={() => setDialog({ kind: "pay" })}>{t("Принять оплату", "Take a payment")}</Button>
      )}
      <a className={buttonClass("secondary")} href={contract1cExportUrl(c.id)} download
        // the browser downloads on its own; read the contract again once the server has noted the export
        onClick={() => window.setTimeout(contract.reload, 1500)}>
        <IconDownload />
        {t("Выгрузка в 1С", "Export to 1C")}
      </a>
      <Button busy={sharing} onClick={share}>{t("Ссылка для клиента", "Share with client")}</Button>
    </>
  );

  return (
    <>
      <PageHeader
        title={title}
        back={{ to: "/contracts", label: t("Договоры", "Contracts") }}
        subtitle={
          c && (
            <span className={styles.subtitle}>
              <Link to={`/clients/${c.client_id}`}>{c.client_name}</Link>
              <LabelPill label={contractStatusOf(c.status)} />
            </span>
          )
        }
        meta={
          c &&
          [
            `${t("создан", "created")} ${shortDate(c.created_at, lang)}`,
            c.signed_at ? `${t("подписан", "signed")} ${shortDate(c.signed_at, lang)}` : t("не подписан", "not signed"),
            c.exported_1c_at ? `${t("выгружен в 1С", "sent to 1C")} ${dateTime(c.exported_1c_at, lang)}` : t("в 1С не выгружался", "not sent to 1C yet"),
          ].join(" · ")
        }
        actions={actions || undefined}
      />
      <DataState resource={contract}>
        {(data) => (
          <ContractBody
            c={data}
            onRefund={canRefund ? (payment) => setDialog({ kind: "refund", payment }) : undefined}
          />
        )}
      </DataState>

      {c && canWrite && (
        <>
          <SignDialog open={dialog.kind === "sign"} onClose={close} contract={c} lang={lang}
            onSigned={() => done(t("Договор подписан", "The contract is signed"))} />
          <PaymentDialog open={dialog.kind === "pay"} onClose={close} contract={c} lang={lang}
            onPaid={() => done(t("Оплата проведена", "The payment is recorded"))} />
          <ShareDialog url={shareUrl} onClose={() => setShareUrl(null)} />
        </>
      )}
      {canRefund && (
        <RefundDialog payment={dialog.kind === "refund" ? dialog.payment : null} onClose={close} lang={lang}
          canOverLimit={can("refunds.over_limit")} onRefunded={() => done(t("Возврат оформлен", "The refund is made"))} />
      )}
    </>
  );
}

function ContractBody({ c, onRefund }: { c: ContractDetail; onRefund?: (p: PaymentRow) => void }) {
  const { lang } = useSession();
  const t = useT();
  const rest = outstanding(c);
  const next = c.installments.find((i) => i.status === "scheduled" || i.status === "overdue");

  const scheduleColumns: Column<InstallmentRow>[] = [
    { id: "seq", header: "№", width: "48px", cell: (i) => <span className="q-num">{i.seq}</span> },
    { id: "due", header: t("Срок", "Due"), cell: (i) => <span className="q-num">{shortDate(i.due_date, lang)}</span> },
    {
      id: "status",
      header: t("Статус", "Status"),
      cell: (i) => {
        const l = installmentLabel(i);
        const late = i.overdue ? daysSince(i.due_date) : null;
        return <StatusPill tone={l.tone}>{t(l.ru, l.en)}{late ? ` ${daysWord(late, lang)}` : ""}</StatusPill>;
      },
    },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (i) => <Money value={i.amount_kzt} /> },
  ];

  const paymentColumns: Column<PaymentRow>[] = [
    { id: "date", header: t("Дата", "Date"), cell: (p) => <span className="q-num">{dateTime(p.paid_at ?? p.created_at, lang)}</span> },
    { id: "source", header: t("Источник", "Source"), cell: (p) => <span className={lists.quiet}>{paymentSource(p, lang)}</span> },
    {
      id: "status",
      header: t("Статус", "Status"),
      cell: (p) => <LabelPill label={paymentStatusOf(p.status)} />,
    },
    {
      id: "refunded",
      header: t("Возвращено", "Refunded"),
      align: "end",
      cell: (p) => (toNumber(p.refunded_kzt) > 0 ? <Money value={p.refunded_kzt} /> : <span className={lists.quiet}>—</span>),
    },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (p) => <Money value={p.amount_kzt} /> },
  ];
  if (onRefund) {
    paymentColumns.push({
      id: "action",
      header: <span className="q-sr-only">{t("Действия", "Actions")}</span>,
      align: "end",
      cell: (p) =>
        isRefundable(p) ? (
          <Button size="sm" variant="quiet" onClick={() => onRefund(p)}>
            {t("Возврат", "Refund")}
            <span className="q-sr-only"> {t("по оплате от", "of the payment of")} {dateTime(p.paid_at ?? p.created_at, lang)}</span>
          </Button>
        ) : null,
    });
  }

  return (
    <>
      <div className={styles.stats}>
        <StatRow>
          <Stat label={t("Осталось оплатить", "Left to pay")} value={<Money value={rest} emphasis={rest > 0} />}
            note={`${t("оплачено", "paid")} ${paidShare(c)} %`} />
          <Stat label={t("Оплачено", "Paid")} value={<Money value={c.paid_kzt} />}
            note={`${t("операций", "transactions")}: ${c.payments.length}`} />
          <Stat label={t("Сумма договора", "Contract total")} value={<Money value={c.total_kzt} />}
            note={c.discount_pct ? `${t("скидка", "discount")} ${c.discount_pct} %` : t("без скидки", "no discount")} />
          <Stat
            label={t("Следующий платёж", "Next payment")}
            value={<span className="q-num">{next ? shortDate(next.due_date, lang) : "—"}</span>}
            delta={c.overdue ? { text: t("есть просрочка", "overdue"), tone: "danger" } : undefined}
            note={next ? <Money value={next.amount_kzt} /> : undefined}
          />
        </StatRow>
      </div>

      <div className={styles.layout}>
        <div className={styles.main}>
          <Section title={t("График платежей", "Installment schedule")} aside={c.installments.length ? <span className="q-num">{c.installments.length}</span> : undefined}>
            {c.installments.length === 0 ? (
              <p className="q-muted">{t("Графика нет: оплата одним платежом", "No schedule: paid in one payment")}</p>
            ) : (
              <DataTable caption={t("График платежей", "Installment schedule")} captionHidden columns={scheduleColumns} rows={c.installments}
                rowKey={(i) => i.id} isRowMuted={(i) => i.status === "paid" || i.status === "cancelled"} />
            )}
          </Section>

          <Section title={t("Оплаты", "Payments")} aside={c.payments.length ? <span className="q-num">{c.payments.length}</span> : undefined}>
            {c.payments.length === 0 ? (
              <p className="q-muted">{t("Оплат ещё не было", "No payments yet")}</p>
            ) : (
              <DataTable caption={t("Оплаты по договору", "Payments on the contract")} captionHidden columns={paymentColumns} rows={c.payments} rowKey={(p) => p.id} />
            )}
          </Section>

          <RefundsSection payments={c.payments} />
        </div>

        <aside className={styles.rail} aria-label={t("Курсы договора", "Courses of the contract")}>
          <Section title={t("Курсы", "Courses")}>
            {c.enrollments.length === 0 ? (
              <p className="q-muted">{t("Курсы не привязаны", "No courses attached")}</p>
            ) : (
              <ul className={styles.courses}>
                {c.enrollments.map((e) => (
                  <li key={e.id}>
                    <span className={styles.course}>
                      <span>{e.course_title}</span>
                      <span className={lists.sub}>
                        {e.course_code}
                        {e.discount_pct ? ` · ${t("скидка", "discount")} ${e.discount_pct} %` : ""}
                      </span>
                    </span>
                    <Money value={e.price_kzt} />
                  </li>
                ))}
              </ul>
            )}
            <dl className={styles.total}>
              <dt>{t("Итого по договору", "Contract total")}</dt>
              <dd><Money value={c.total_kzt} /></dd>
            </dl>
          </Section>
        </aside>
      </div>
    </>
  );
}

/** Refunds of this contract's payments (AMV); one request per payment that has something refunded. */
function RefundsSection({ payments }: { payments: readonly PaymentRow[] }) {
  const { lang, can } = useSession();
  const t = useT();
  const withRefunds = payments.filter((p) => toNumber(p.refunded_kzt) > 0);
  // the key changes when a refund is added, so the list follows the contract after a reload
  const key = withRefunds.map((p) => `${p.id}:${p.refunded_kzt}`).join(",");
  const refunds = useResource(
    async (signal) => {
      const perPayment = await Promise.all(withRefunds.map((p) => listRefunds(p.id, { signal }).then((rows) => rows.map((r) => ({ ...r, payment: p })))));
      return perPayment.flat().sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    [key],
    can("clients.read") && withRefunds.length > 0,
  );
  type Row = NonNullable<typeof refunds.data>[number];
  const columns: Column<Row>[] = [
    { id: "date", header: t("Дата", "Date"), cell: (r) => <span className="q-num">{dateTime(r.created_at, lang)}</span> },
    { id: "payment", header: t("Оплата", "Payment"), cell: (r) => <span className="q-num">{dateTime(r.payment.paid_at ?? r.payment.created_at, lang)}</span> },
    { id: "reason", header: t("Причина", "Reason"), cell: (r) => r.reason || <span className={lists.quiet}>—</span> },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (r) => <Money value={r.amount_kzt} /> },
  ];
  return (
    <Section title={t("Возвраты", "Refunds")}>
      {withRefunds.length === 0 ? (
        <p className="q-muted">{t("Возвратов не было", "No refunds")}</p>
      ) : (
        <DataState resource={refunds} isEmpty={(d) => d.length === 0} empty={t("Возвратов не было", "No refunds")}>
          {(rows) => <DataTable caption={t("Возвраты", "Refunds")} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} />}
        </DataState>
      )}
    </Section>
  );
}
