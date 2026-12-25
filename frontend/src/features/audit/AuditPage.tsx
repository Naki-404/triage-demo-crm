/**
 * /admin/audit (admin only): who did what, filterable by action, user and text, with a CSV export of the same filter.
 * Endpoints: GET /api/audit, GET /api/audit/export (browser download), GET /api/users (user filter options).
 */
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { auditExportUrl, listAudit } from "../../api/audit";
import type { AuditEntry, UserAdmin } from "../../api/types";
import { listUsers } from "../../api/users";
import { useSession, useT } from "../../app/session";
import { dateTime, num } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { Button, DataState, DataTable, Field, IconDownload, Input, PageHeader, Pager, Select, buttonClass, type Column } from "../../ui";
import { AUDIT_PAGE_SIZE, exportQuery, filtersFromParams, hasFilters, listQuery, paramsFromFilters, splitAction, type AuditFilters } from "./auditFilters";
import styles from "./audit.module.css";

export function AuditPage() {
  const { can, lang } = useSession();
  const t = useT();
  const allowed = can("audit.read");
  const [params, setParams] = useSearchParams();
  const filters = filtersFromParams(params);
  const key = params.toString();

  const audit = useResource((signal) => listAudit(listQuery(filters), { signal }), [key], allowed);
  const users = useResource((signal) => listUsers({ signal }), [], allowed && can("users.manage"));

  const apply = (next: AuditFilters) => setParams(paramsFromFilters(next));

  const columns: Column<AuditEntry>[] = [
    { id: "time", header: t("Время", "Time"), width: "150px", cell: (e) => <span className="q-num">{dateTime(e.created_at, lang)}</span> },
    {
      id: "user",
      header: t("Пользователь", "User"),
      cell: (e) => (e.username ? <span className="q-num">{e.username}</span> : <span className="q-muted">{t("система", "system")}</span>),
    },
    {
      id: "action",
      header: t("Действие", "Action"),
      cell: (e) => {
        const [group, verb] = splitAction(e.action);
        return (
          <span className={styles.action}>
            <span className={styles.actionGroup}>{group}</span>
            {verb}
          </span>
        );
      },
    },
    { id: "detail", header: t("Подробности", "Detail"), cell: (e) => <span className={styles.detail}>{e.detail || "—"}</span> },
    {
      id: "request",
      header: t("ID запроса", "Request ID"),
      cell: (e) => (e.request_id ? <code className={styles.request}>{e.request_id}</code> : <span className="q-muted">—</span>),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("Журнал аудита", "Audit log")}
        subtitle={t("Действия сотрудников в CRM, новые сверху", "Staff actions in the CRM, newest first")}
        actions={
          allowed && (
            <a className={buttonClass("secondary")} href={auditExportUrl(exportQuery(filters))} download>
              <IconDownload />
              {t("Выгрузить CSV", "Export CSV")}
            </a>
          )
        }
      />

      <AuditFilterForm
        key={key}
        filters={filters}
        actions={audit.data?.actions ?? []}
        users={users.data ?? []}
        onApply={apply}
      />

      <DataState
        resource={audit}
        isEmpty={(page) => page.items.length === 0}
        empty={hasFilters(filters) ? t("Под фильтр ничего не попало", "Nothing matches the filter") : t("Журнал пока пуст", "The log is empty")}
      >
        {(page) => (
          <>
            <p className={styles.count}>
              {t("Записей", "Entries")}: <span className="q-num">{num(page.total)}</span>
            </p>
            <DataTable caption={t("Журнал аудита", "Audit log")} captionHidden columns={columns} rows={page.items} rowKey={(e) => e.id} />
            <Pager page={page.page} pageSize={AUDIT_PAGE_SIZE} total={page.total} onPage={(p) => apply({ ...filters, page: p })} />
          </>
        )}
      </DataState>
    </>
  );
}

type FormProps = {
  filters: AuditFilters;
  actions: readonly string[];
  users: readonly UserAdmin[];
  onApply: (next: AuditFilters) => void;
};

/** Draft filters; nothing is requested until the form is applied. Remounted (key) when the address changes. */
function AuditFilterForm({ filters, actions, users, onApply }: FormProps) {
  const t = useT();
  const [action, setAction] = useState(filters.action);
  const [userId, setUserId] = useState(filters.userId === null ? "" : String(filters.userId));
  const [q, setQ] = useState(filters.q);

  // keep the current choice selectable even before the option lists arrive
  const actionOptions = action && !actions.includes(action) ? [action, ...actions] : actions;
  const userKnown = users.some((u) => String(u.id) === userId);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = /^\d+$/.test(userId) ? Number(userId) : null;
    onApply({ action, userId: parsed, q: q.trim(), page: 1 });
  };

  return (
    <form className={styles.filters} onSubmit={submit} role="search" aria-label={t("Фильтр журнала", "Log filter")}>
      <Field label={t("Действие", "Action")}>
        {(p) => (
          <Select {...p} value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{t("Все действия", "All actions")}</option>
            {actionOptions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t("Пользователь", "User")}>
        {(p) => (
          <Select {...p} value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{t("Все пользователи", "All users")}</option>
            {userId && !userKnown && <option value={userId}>#{userId}</option>}
            {users.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.username}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t("Текст", "Text")} className={styles.text}>
        {(p) => (
          <Input {...p} type="search" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={t("В действии или подробностях", "In action or detail")} />
        )}
      </Field>
      <div className={styles.filterActions}>
        <Button type="submit" variant="primary">
          {t("Показать", "Apply")}
        </Button>
        {hasFilters(filters) && (
          <Button variant="quiet" onClick={() => onApply({ action: "", userId: null, q: "", page: 1 })}>
            {t("Сбросить", "Clear")}
          </Button>
        )}
      </div>
    </form>
  );
}
