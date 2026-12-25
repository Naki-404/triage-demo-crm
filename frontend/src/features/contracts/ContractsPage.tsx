/** /contracts: every contract the user may see, filtered by status or "with overdue", with the paid share. */
import { Link, useSearchParams } from "react-router-dom";
import { listContracts } from "../../api/reports";
import type { ContractRow } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { num, overdueText, shortDate } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { CopyValue, DataState, DataTable, FilterChips, LabelPill, Money, PageHeader, Pager, SearchForm, type Column } from "../../ui";
import { PaidShare } from "./components/PaidShare";
import { CONTRACT_STATUS, CONTRACT_STATUSES, contractStatusOf, isContractStatus } from "./labels";
import { pageFrom, queryFrom, withChanges } from "../../lib/params";
import styles from "./lists.module.css";

const PAGE_SIZE = 25;

export function ContractsPage() {
  const { lang, can } = useSession();
  const t = useT();
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get("status");
  const status = isContractStatus(rawStatus) ? rawStatus : undefined;
  const overdue = params.get("overdue") === "1";
  const page = pageFrom(params);
  const q = queryFrom(params);
  const allowed = can("clients.read");

  const contracts = useResource(
    (signal) => listContracts({ status, overdue, q, page, page_size: PAGE_SIZE }, { signal }),
    [status, overdue, q, page],
    allowed,
  );
  const update = (changes: Record<string, string | null>) => setParams(withChanges(params, changes));

  const columns: Column<ContractRow>[] = [
    {
      id: "number",
      header: t("Номер", "Number"),
      cell: (c) => (
        <div className={styles.stack}>
          <CopyValue value={c.number}><Link to={`/contracts/${c.id}`} className={styles.mono}>{c.number}</Link></CopyValue>
          <span className={styles.sub}>{shortDate(c.signed_at ?? c.created_at, lang)}</span>
        </div>
      ),
    },
    { id: "client", header: t("Клиент", "Client"), cell: (c) => <Link to={`/clients/${c.client_id}`}>{c.client_name}</Link> },
    {
      id: "status",
      header: t("Статус", "Status"),
      cell: (c) => <LabelPill label={contractStatusOf(c.status)} />,
    },
    { id: "total", header: t("Сумма", "Total"), align: "end", cell: (c) => <Money value={c.total_kzt} /> },
    { id: "paid", header: t("Оплачено", "Paid"), width: "180px", cell: (c) => <PaidShare contract={c} label={t("Оплачено", "Paid")} /> },
    {
      id: "next",
      header: t("След. платёж", "Next due"),
      cell: (c) =>
        c.overdue ? (
          <span className={styles.late}>
            <span className="q-num">{shortDate(c.next_due, lang)}</span> · {overdueText(c.next_due, lang)}
          </span>
        ) : (
          <span className="q-num">{shortDate(c.next_due, lang)}</span>
        ),
    },
    {
      id: "1c",
      header: t("Выгружен в 1С", "Sent to 1C"),
      cell: (c) => (c.exported_1c_at ? <span className="q-num">{shortDate(c.exported_1c_at, lang)}</span> : <span className={styles.quiet}>{t("нет", "no")}</span>),
    },
  ];

  const statusChips = [
    { id: "all", label: t("Все", "All"), pressed: !status && !overdue, onToggle: () => update({ status: null, overdue: null }) },
    ...CONTRACT_STATUSES.map((s) => ({
      id: s,
      label: t(CONTRACT_STATUS[s].ru, CONTRACT_STATUS[s].en),
      pressed: status === s && !overdue,
      onToggle: () => update({ status: s, overdue: null }),
    })),
    // the backend limits "with overdue" to active contracts, so it replaces the status filter
    { id: "overdue", label: t("С просрочкой", "With overdue"), pressed: overdue, onToggle: () => update({ overdue: overdue ? null : "1", status: null }) },
  ];

  const total = contracts.data?.total;
  return (
    <>
      <PageHeader
        title={t("Договоры", "Contracts")}
        meta={total !== undefined ? `${t("Найдено", "Found")}: ${num(total)}` : undefined}
      />
      <div className={styles.filters}>
        <FilterChips label={t("Статус договора", "Contract status")} chips={statusChips} />
        <SearchForm
          key={q ?? ""}
          label={t("Номер или клиент", "Number or client")}
          submitLabel={t("Найти", "Search")}
          initial={q ?? ""}
          onSearch={(text) => update({ q: text || null })}
        />
      </div>
      <DataState
        resource={contracts}
        isEmpty={(d) => d.items.length === 0}
        empty={q || status || overdue ? t("Под эти условия договоров нет", "No contracts match these filters") : t("Договоров пока нет", "No contracts yet")}
      >
        {(d) => (
          <>
            <DataTable caption={t("Договоры", "Contracts")} captionHidden columns={columns} rows={d.items} rowKey={(c) => c.id} />
            <Pager page={d.page} pageSize={d.page_size} total={d.total} onPage={(p) => update({ page: String(p) })} />
          </>
        )}
      </DataState>
    </>
  );
}
