/** /clients: search by name or IIN, paging, create (AM), CSV / XLSX export (AM). Query and page live in the URL. */
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { clientsExportUrl, listClients } from "../../api/customers";
import type { Client } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { maskIin, num, phone, shortDate } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { useResource } from "../../lib/useResource";
import { Button, DataState, DataTable, Field, IconDownload, Input, MaskedValue, PageHeader, Pager, buttonClass, useToast, type Column } from "../../ui";
import styles from "./clients.module.css";
import { ClientCreateDialog } from "./components/ClientCreateDialog";

const PAGE_SIZE = 25;

export function ClientsPage() {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q")?.trim() ?? "";
  const page = positiveInt(params.get("page")) ?? 1;
  const [draft, setDraft] = useState(q);
  const [shownQ, setShownQ] = useState(q);
  // The URL changed under us (back / forward, sidebar link): show its query in the box.
  if (shownQ !== q) {
    setShownQ(q);
    setDraft(q);
  }
  const [creating, setCreating] = useState(false);

  const clients = useResource((signal) => listClients({ q: q || undefined, page, page_size: PAGE_SIZE }, { signal }), [q, page]);

  function go(nextQ: string, nextPage: number) {
    const next = new URLSearchParams();
    if (nextQ) next.set("q", nextQ);
    if (nextPage > 1) next.set("page", String(nextPage));
    setParams(next);
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    go(draft.trim(), 1);
  }

  function onCreated(client: Client) {
    setCreating(false);
    toast({ tone: "ok", text: t(`Клиент «${client.name}» создан`, `Client “${client.name}” created`) });
    navigate(`/clients/${client.id}`);
  }

  const columns: readonly Column<Client>[] = [
    {
      id: "name",
      header: t("Клиент", "Client"),
      cell: (c) => (
        <Link to={`/clients/${c.id}`} className={styles.clientLink}>
          {c.name}
        </Link>
      ),
    },
    { id: "iin", header: t("ИИН", "IIN"), cell: (c) => <MaskedValue value={c.iin} masked={maskIin(c.iin)} label={t("ИИН", "IIN")} /> },
    { id: "phone", header: t("Телефон", "Phone"), cell: (c) => <span className={styles.nowrap}>{phone(c.phone)}</span> },
    { id: "email", header: "Email", cell: (c) => <span className={`${styles.muted} ${styles.email}`}>{c.email || "—"}</span> },
    { id: "created", header: t("Добавлен", "Added"), align: "end", cell: (c) => shortDate(c.created_at, lang) },
  ];

  const total = clients.data?.total;

  return (
    <>
      <PageHeader
        title={t("Клиенты", "Clients")}
        subtitle={total === undefined ? undefined : q ? t(`Найдено: ${num(total)}`, `Found: ${num(total)}`) : t(`${num(total)} в базе`, `${num(total)} in the database`)}
        actions={
          can("clients.write") && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              {t("Новый клиент", "New client")}
            </Button>
          )
        }
      />

      <div className={styles.toolbar}>
        <form className={styles.search} role="search" onSubmit={onSearch}>
          <Field label={t("Поиск по ФИО или ИИН", "Search by name or IIN")}>
            {(p) => <Input {...p} type="search" value={draft} maxLength={100} onChange={(e) => setDraft(e.target.value)} />}
          </Field>
          <Button type="submit">{t("Найти", "Search")}</Button>
          {q && (
            <Button
              variant="quiet"
              onClick={() => {
                setDraft("");
                go("", 1);
              }}
            >
              {t("Сбросить", "Clear")}
            </Button>
          )}
        </form>
        {can("clients.export") && (
          <div className={styles.exports}>
            <a className={buttonClass("secondary", "md")} href={clientsExportUrl("csv")} download>
              <IconDownload aria-hidden="true" />
              {t("Выгрузить CSV", "Export CSV")}
            </a>
            <a className={buttonClass("secondary", "md")} href={clientsExportUrl("xlsx")} download>
              <IconDownload aria-hidden="true" />
              {t("Выгрузить XLSX", "Export XLSX")}
            </a>
          </div>
        )}
      </div>

      <DataState
        resource={clients}
        isEmpty={(data) => data.items.length === 0}
        empty={q ? t(`По запросу «${q}» никого не нашли`, `Nobody matches “${q}”`) : t("Клиентов пока нет", "No clients yet")}
        loadingLabel={t("Загрузка клиентов", "Loading clients")}
      >
        {(data) => (
          <>
            <DataTable caption={t("Клиенты", "Clients")} captionHidden columns={columns} rows={data.items} rowKey={(c) => c.id} />
            <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={(next) => go(q, next)} />
          </>
        )}
      </DataState>

      {can("clients.write") && <ClientCreateDialog open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />}
    </>
  );
}
