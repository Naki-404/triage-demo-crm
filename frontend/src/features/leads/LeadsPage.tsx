/**
 * Leads (/leads): funnel ledger, filters and sort in the URL, a table or a stage board.
 * Reads are AMV; create, stage change and export are AM. A manager gets only their own leads from
 * the backend, so nothing here claims to show "all" leads.
 */
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getLeadFunnel, isLeadSortColumn, leadsExportUrl, listLeads, listLeadSources } from "../../api/leads";
import { LEAD_STAGES, type Lead, type LeadFunnel, type LeadStage } from "../../api/types";
import { listUserDirectory } from "../../api/users";
import { useSession, useT } from "../../app/session";
import { dateTime, num, pct, phone, shortDate } from "../../lib/format";
import { useResource, type ResourceHandle } from "../../lib/useResource";
import {
  Button,
  buttonClass,
  DataState,
  DataTable,
  Field,
  IconDownload,
  Input,
  PageHeader,
  Pager,
  Select,
  StatusPill,
  type Column,
} from "../../ui";
import { LeadBoard } from "./components/LeadBoard";
import { LeadFormDialog } from "./components/LeadFormDialog";
import {
  formatLeadSort,
  isLeadStage,
  LEAD_BOARD_SIZE,
  LEAD_PAGE_SIZE,
  leadFiltersToParams,
  leadListQuery,
  leadSortOptions,
  nameIndex,
  parseLeadFilters,
  parseLeadSort,
  stageLabel,
  stageShare,
  stageTone,
  type LeadFilters,
} from "./leadModel";
import styles from "./leads.module.css";

export function LeadsPage() {
  const { can } = useSession();
  const t = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = parseLeadFilters(params);
  const key = leadFiltersToParams(filters).toString();
  const [creating, setCreating] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const leads = useResource((signal) => listLeads(leadListQuery(filters), { signal }), [key, refresh]);
  const funnel = useResource((signal) => getLeadFunnel({ signal }), [refresh]);
  const sources = useResource((signal) => listLeadSources({ signal }), [refresh]);
  const directory = useResource((signal) => listUserDirectory({ signal }), []);
  const names = nameIndex(directory.status === "ok" ? directory.data : []);
  const sourceList = sources.status === "ok" ? sources.data : [];

  const update = (patch: Partial<LeadFilters>) => {
    // any filter change goes back to page 1 unless the patch sets the page itself
    setParams(leadFiltersToParams({ ...filters, page: 1, ...patch }));
  };
  const changed = () => setRefresh((n) => n + 1);

  return (
    <>
      <PageHeader
        title={t("Лиды", "Leads")}
        subtitle={t("Заявки с сайта, звонков и рекомендаций до перевода в клиенты", "Enquiries from the site, calls and referrals until they become clients")}
        meta={leads.data ? t(`Найдено: ${num(leads.data.total)}`, `Found: ${num(leads.data.total)}`) : undefined}
        actions={
          <>
            {can("leads.export") && (
              <a href={leadsExportUrl()} download className={buttonClass("secondary")}>
                <IconDownload />
                {t("Выгрузить CSV", "Export CSV")}
              </a>
            )}
            {can("leads.write") && (
              <Button variant="primary" onClick={() => setCreating(true)}>
                {t("Новый лид", "New lead")}
              </Button>
            )}
          </>
        }
      />

      <FunnelLedger funnel={funnel} activeStage={filters.view === "table" ? filters.stage : null}
        onStage={(stage) => update({ stage, view: "table" })} />

      <LeadFiltersBar filters={filters} sources={sourceList} onChange={update} />

      {filters.view === "table" ? (
        <DataState resource={leads} isEmpty={(p) => p.items.length === 0}
          empty={hasFilters(filters) ? t("По этим условиям лидов нет", "No leads match these filters") : t("Лидов пока нет", "No leads yet")}>
          {(page) => (
            <>
              <LeadTable leads={page.items} names={names} filters={filters} onSort={(sort) => update({ sort })} />
              <Pager page={page.page} pageSize={LEAD_PAGE_SIZE} total={page.total} onPage={(p) => update({ page: p })} />
            </>
          )}
        </DataState>
      ) : (
        <DataState resource={leads} isEmpty={(p) => p.items.length === 0}
          empty={hasFilters(filters) ? t("По этим условиям лидов нет", "No leads match these filters") : t("Лидов пока нет", "No leads yet")}>
          {(page) => (
            <>
              {page.total > page.items.length && (
                <p className={styles.note} role="note">
                  {t(
                    `На доске первые ${num(LEAD_BOARD_SIZE)} из ${num(page.total)}. Сузьте поиск или откройте таблицу.`,
                    `The board shows the first ${num(LEAD_BOARD_SIZE)} of ${num(page.total)}. Narrow the search or use the table.`,
                  )}
                </p>
              )}
              <LeadBoard leads={page.items} names={names} onChanged={changed} />
            </>
          )}
        </DataState>
      )}

      {can("leads.write") && (
        <LeadFormDialog
          open={creating}
          sources={sourceList}
          onClose={() => setCreating(false)}
          onSaved={(lead) => {
            setCreating(false);
            navigate(`/leads/${lead.id}`);
          }}
        />
      )}
    </>
  );
}

function hasFilters(f: LeadFilters): boolean {
  return Boolean(f.q || f.source || (f.view === "table" && f.stage));
}

// ----------------------------------------------------------------------------------------- funnel ledger
function FunnelLedger({ funnel, activeStage, onStage }: {
  funnel: ResourceHandle<LeadFunnel>;
  activeStage: LeadStage | null;
  onStage: (stage: LeadStage | null) => void;
}) {
  const { lang } = useSession();
  const t = useT();
  return (
    <section className={styles.funnel} aria-label={t("Воронка", "Funnel")}>
      <DataState resource={funnel} loadingLabel={t("Загрузка воронки", "Loading the funnel")}>
        {(f) => (
          <>
            <ol className={styles.funnelStages}>
              {LEAD_STAGES.map((stage) => {
                const count = f.stages[stage] ?? 0;
                const active = activeStage === stage;
                return (
                  <li key={stage}>
                    <button type="button" className={styles.funnelStage} aria-pressed={active}
                      onClick={() => onStage(active ? null : stage)}>
                      <span className={styles.funnelName}>{stageLabel(stage, lang)}</span>
                      <span className={`${styles.funnelCount} q-num`}>{num(count)}</span>
                      <span className={styles.funnelBar} aria-hidden="true">
                        <span style={{ width: `${Math.round(stageShare(count, f.stages) * 100)}%` }} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <dl className={styles.funnelTotals}>
              <div>
                <dt>{t("Новых за 30 дней", "New in 30 days")}</dt>
                <dd className="q-num">{num(f.created_30d)}</dd>
              </div>
              <div>
                <dt>{t("Конверсия закрытых", "Closed conversion")}</dt>
                <dd className="q-num">{pct(f.conversion_pct, lang)}</dd>
              </div>
            </dl>
          </>
        )}
      </DataState>
    </section>
  );
}

// ----------------------------------------------------------------------------------------------- filters
function LeadFiltersBar({ filters, sources, onChange }: {
  filters: LeadFilters;
  sources: readonly string[];
  onChange: (patch: Partial<LeadFilters>) => void;
}) {
  const { lang } = useSession();
  const t = useT();
  const [q, setQ] = useState(filters.q);
  // the URL can change from outside (back button, funnel click); follow it
  const [seenQ, setSeenQ] = useState(filters.q);
  if (seenQ !== filters.q) {
    setSeenQ(filters.q);
    setQ(filters.q);
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onChange({ q: q.trim().slice(0, 100) });
  };

  return (
    <div className={styles.toolbar}>
      <form role="search" className={styles.search} onSubmit={submit}>
        <Field label={t("Поиск", "Search")} hint={t("Имя, телефон или почта", "Name, phone or email")}>
          {(p) => <Input {...p} type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />}
        </Field>
        <Button type="submit">{t("Найти", "Search")}</Button>
      </form>

      {filters.view === "table" && (
        <Field label={t("Стадия", "Stage")}>
          {(p) => (
            <Select {...p} value={filters.stage ?? ""} onChange={(e) => onChange({ stage: isLeadStage(e.target.value) ? e.target.value : null })}>
              <option value="">{t("Все стадии", "Any stage")}</option>
              {LEAD_STAGES.map((s) => (
                <option key={s} value={s}>{stageLabel(s, lang)}</option>
              ))}
            </Select>
          )}
        </Field>
      )}

      <Field label={t("Источник", "Source")}>
        {(p) => (
          <Select {...p} value={filters.source} onChange={(e) => onChange({ source: e.target.value })}>
            <option value="">{t("Все источники", "Any source")}</option>
            {sources.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
            {filters.source && !sources.includes(filters.source) && <option value={filters.source}>{filters.source}</option>}
          </Select>
        )}
      </Field>

      <Field label={t("Порядок", "Order")}>
        {(p) => (
          // the value goes through parseLeadSort, so only whitelisted columns ever reach the request
          <Select {...p} value={formatLeadSort(filters.sort)} onChange={(e) => onChange({ sort: parseLeadSort(e.target.value) })}>
            <option value="">{t("Сначала новые (по умолчанию)", "Newest first (default)")}</option>
            {leadSortOptions(lang).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
        )}
      </Field>

      <div className={styles.viewSwitch} role="group" aria-label={t("Вид", "View")}>
        <Button size="sm" variant={filters.view === "table" ? "secondary" : "quiet"} aria-pressed={filters.view === "table"}
          onClick={() => onChange({ view: "table" })}>
          {t("Таблица", "Table")}
        </Button>
        <Button size="sm" variant={filters.view === "board" ? "secondary" : "quiet"} aria-pressed={filters.view === "board"}
          onClick={() => onChange({ view: "board" })}>
          {t("Доска по стадиям", "Stage board")}
        </Button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------- table
function LeadTable({ leads, names, filters, onSort }: {
  leads: readonly Lead[];
  names: ReadonlyMap<number, string>;
  filters: LeadFilters;
  onSort: (sort: LeadFilters["sort"]) => void;
}) {
  const { lang } = useSession();
  const t = useT();
  const columns: Column<Lead>[] = [
    { id: "name", header: t("Имя", "Name"), sortable: true,
      cell: (l) => <Link to={`/leads/${l.id}`} className={styles.rowLink}>{l.name}</Link> },
    { id: "phone", header: t("Телефон", "Phone"), cell: (l) => <span className="q-num">{phone(l.phone).replace(/ (?=\d{2}(?: |$))/g, "\u00a0")}</span> },
    { id: "source", header: t("Источник", "Source"), sortable: true, cell: (l) => l.source },
    { id: "stage", header: t("Стадия", "Stage"), sortable: true,
      cell: (l) => <StatusPill tone={stageTone(l.stage)}>{stageLabel(l.stage, lang)}</StatusPill> },
    { id: "owner", header: t("Ответственный", "Owner"), cell: (l) => names.get(l.owner_id) ?? `#${l.owner_id}` },
    { id: "client", header: t("Клиент", "Client"),
      cell: (l) => (l.client_id !== null ? <Link to={`/clients/${l.client_id}`}>{t("Карточка", "Card")} #{l.client_id}</Link> : <span className="q-muted">—</span>) },
    { id: "created_at", header: t("Создан", "Created"), sortable: true, align: "end",
      cell: (l) => <time dateTime={l.created_at} title={dateTime(l.created_at, lang)}>{shortDate(l.created_at, lang)}</time> },
  ];
  return (
    <DataTable
      caption={t("Лиды", "Leads")}
      captionHidden
      columns={columns}
      rows={leads}
      rowKey={(l) => l.id}
      sort={filters.sort}
      // header ids outside the whitelist are ignored rather than sent
      onSort={(next) => onSort(next && isLeadSortColumn(next.column) ? { column: next.column, direction: next.direction } : null)}
      isRowMuted={(l) => l.stage === "lost"}
    />
  );
}
