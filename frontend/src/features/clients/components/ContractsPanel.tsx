import { Link } from "react-router-dom";
import type { Contract } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { shortDate } from "../../../lib/format";
import type { ResourceHandle } from "../../../lib/useResource";
import { DataState, DataTable, Money, StatusPill, type Column } from "../../../ui";
import styles from "../clients.module.css";
import { CONTRACT_STATUS, labelOf, toneOf } from "../labels";

export function ContractsPanel({ contracts }: { contracts: ResourceHandle<Contract[]> }) {
  const { lang } = useSession();
  const t = useT();
  const columns: readonly Column<Contract>[] = [
    {
      id: "number",
      header: t("Номер", "Number"),
      cell: (c) => (
        <Link to={`/contracts/${c.id}`} className={`${styles.rowLink} ${styles.mono}`}>
          {c.number}
        </Link>
      ),
    },
    { id: "status", header: t("Статус", "Status"), cell: (c) => <StatusPill tone={toneOf(CONTRACT_STATUS, c.status)}>{labelOf(CONTRACT_STATUS, c.status, lang)}</StatusPill> },
    { id: "date", header: t("Дата", "Date"), cell: (c) => shortDate(c.signed_at ?? c.created_at, lang) },
    { id: "discount", header: t("Скидка", "Discount"), align: "end", cell: (c) => (c.discount_pct ? `${c.discount_pct} %` : "—") },
    { id: "total", header: t("Сумма", "Total"), align: "end", cell: (c) => <Money value={c.total_kzt} /> },
  ];
  return (
    <DataState resource={contracts} isEmpty={(list) => list.length === 0} empty={t("Договоров пока нет", "No contracts yet")}>
      {(list) => <DataTable caption={t("Договоры клиента", "Client contracts")} captionHidden columns={columns} rows={list} rowKey={(c) => c.id} />}
    </DataState>
  );
}
