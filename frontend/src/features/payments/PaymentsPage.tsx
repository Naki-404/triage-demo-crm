/** /payments: the payments journal with status and text filters and the total of what the filter matches. */
import { Link, useSearchParams } from "react-router-dom";
import { listPayments } from "../../api/reports";
import type { PaymentRow } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { dateTime, num, toNumber } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import {
  DataState,
  DataTable,
  FilterChips,
  LabelPill,
  Money,
  PageHeader,
  Pager,
  SearchForm,
  Stat,
  StatRow,
  type Column,
} from "../../ui";
import { pageFrom, queryFrom, withChanges } from "../../lib/params";
import styles from "./payments.module.css";
import { isPaymentStatus, PAYMENT_STATUS, PAYMENT_STATUSES, paymentSource, paymentStatusOf } from "./labels";

const PAGE_SIZE = 30;

export function PaymentsPage() {
  const { lang, can } = useSession();
  const t = useT();
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get("status");
  const status = isPaymentStatus(rawStatus) ? rawStatus : undefined;
  const page = pageFrom(params);
  const q = queryFrom(params);

  const payments = useResource(
    (signal) => listPayments({ status, q, page, page_size: PAGE_SIZE }, { signal }),
    [status, q, page],
    can("clients.read"),
  );
  const update = (changes: Record<string, string | null>) => setParams(withChanges(params, changes));

  const columns: Column<PaymentRow>[] = [
    { id: "date", header: t("Дата", "Date"), cell: (p) => <span className="q-num">{dateTime(p.paid_at ?? p.created_at, lang)}</span> },
    { id: "client", header: t("Клиент", "Client"), cell: (p) => <Link to={`/clients/${p.client_id}`}>{p.client_name}</Link> },
    {
      id: "contract",
      header: t("Договор", "Contract"),
      cell: (p) => <Link to={`/contracts/${p.contract_id}`} className={styles.mono}>{p.contract_number}</Link>,
    },
    { id: "source", header: t("Источник", "Source"), cell: (p) => <span className={styles.quiet}>{paymentSource(p, lang)}</span> },
    {
      id: "status",
      header: t("Статус", "Status"),
      cell: (p) => <LabelPill label={paymentStatusOf(p.status)} />,
    },
    {
      id: "refunded",
      header: t("Возвращено", "Refunded"),
      align: "end",
      cell: (p) => (toNumber(p.refunded_kzt) > 0 ? <Money value={p.refunded_kzt} /> : <span className={styles.quiet}>—</span>),
    },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (p) => <Money value={p.amount_kzt} /> },
  ];

  const chips = [
    { id: "all", label: t("Все", "All"), pressed: !status, onToggle: () => update({ status: null }) },
    ...PAYMENT_STATUSES.map((s) => ({
      id: s,
      label: t(PAYMENT_STATUS[s].ru, PAYMENT_STATUS[s].en),
      pressed: status === s,
      onToggle: () => update({ status: s }),
    })),
  ];

  return (
    <>
      <PageHeader title={t("Оплаты", "Payments")} subtitle={t("Журнал всех поступлений по договорам", "Every payment received on contracts")} />
      <div className={styles.filters}>
        <FilterChips label={t("Статус оплаты", "Payment status")} chips={chips} />
        <SearchForm
          key={q ?? ""}
          label={t("Договор или клиент", "Contract or client")}
          submitLabel={t("Найти", "Search")}
          initial={q ?? ""}
          onSearch={(text) => update({ q: text || null })}
        />
      </div>
      <DataState
        resource={payments}
        isEmpty={(d) => d.items.length === 0}
        empty={q || status ? t("Под эти условия оплат нет", "No payments match these filters") : t("Оплат пока нет", "No payments yet")}
      >
        {(d) => (
          <>
            <div className={styles.totals}>
              <StatRow>
                <Stat label={status || q ? t("Сумма по фильтру", "Total for the filter") : t("Сумма всех оплат", "Total of all payments")} value={<Money value={d.sum_kzt} emphasis />} />
                <Stat label={t("Операций", "Transactions")} value={num(d.total)} />
              </StatRow>
            </div>
            <DataTable caption={t("Оплаты", "Payments")} captionHidden columns={columns} rows={d.items} rowKey={(p) => p.id} />
            <Pager page={d.page} pageSize={d.page_size} total={d.total} onPage={(p) => update({ page: String(p) })} />
          </>
        )}
      </DataState>
    </>
  );
}
