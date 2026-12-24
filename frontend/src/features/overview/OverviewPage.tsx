/**
 * / (Overview): the desk at a glance. Three independent reads, each gated by can() and each with its own
 * loading, empty and error state: GET /api/dashboard, GET /api/leads/funnel, GET /api/tasks?scope=mine&overdue=true.
 */
import { Link } from "react-router-dom";
import { getDashboard } from "../../api/reports";
import { getLeadFunnel } from "../../api/leads";
import { listTasks } from "../../api/tasks";
import type { Dashboard, DueRow, LeadFunnel, PaymentRow, Task } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { dateTime, daysSince, daysWord, kzt, num, overdueText, pct, shortDate, type Lang } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { DataState, DataTable, LabelPill, LineChart, Money, PageHeader, Section, Stat, StatRow, type Column } from "../../ui";
import { paymentStatusOf } from "../payments/labels";
import {
  compactKzt,
  deltaText,
  deltaTone,
  funnelRows,
  funnelTotal,
  LEAD_STAGE_LABEL,
  periodLabel,
  revenueDelta,
  revenuePoints,
  revenueSummary,
} from "./overview";
import styles from "./OverviewPage.module.css";

const TASKS_SHOWN = 6;

export function OverviewPage() {
  const { lang, can } = useSession();
  const t = useT();
  const dashboard = useResource((signal) => getDashboard({ signal }), [], can("clients.read"));
  const funnel = useResource((signal) => getLeadFunnel({ signal }), [], can("leads.read"));
  const tasks = useResource((signal) => listTasks({ scope: "mine", overdue: true }, { signal }), [], can("tasks.read"));

  const lastMonth = dashboard.data?.revenue_by_month.at(-1)?.month;
  return (
    <>
      <PageHeader
        title={t("Обзор", "Overview")}
        subtitle={lastMonth ? `${t("Расчётный период", "Billing period")}: ${periodLabel(lastMonth, lang)}` : undefined}
      />
      <DataState resource={dashboard}>{(d) => <DeskFigures d={d} lang={lang} />}</DataState>

      <div className={styles.columns}>
        <div className={styles.main}>
          {/* loading and errors of /api/dashboard are shown once, above; these parts follow its data */}
          {dashboard.data && <MoneyLists d={dashboard.data} lang={lang} />}
        </div>
        <div className={styles.rail}>
          {can("tasks.read") && (
            <Section title={t("Мои просроченные задачи", "My overdue tasks")} aside={<Link to="/tasks">{t("Все задачи", "All tasks")}</Link>}>
              <DataState resource={tasks} isEmpty={(list) => list.length === 0} empty={t("Просроченных задач нет", "No overdue tasks")}>
                {(list) => <OverdueTasks tasks={list} lang={lang} />}
              </DataState>
            </Section>
          )}
          {can("leads.read") && (
            <Section title={t("Воронка лидов", "Leads funnel")} aside={<Link to="/leads">{t("Лиды", "Leads")}</Link>}>
              <DataState resource={funnel} isEmpty={(f) => funnelTotal(f) === 0} empty={t("Лидов пока нет", "No leads yet")}>
                {(f) => <Funnel f={f} lang={lang} />}
              </DataState>
            </Section>
          )}
          {dashboard.data && <TopCourses d={dashboard.data} />}
        </div>
      </div>
    </>
  );
}

/** Four ledger totals and the revenue line: the one rich moment of the screen. */
function DeskFigures({ d, lang }: { d: Dashboard; lang: Lang }) {
  const t = useT();
  const delta = revenueDelta(d.revenue_month_kzt, d.revenue_prev_month_kzt);
  const points = revenuePoints(d.revenue_by_month, lang);
  return (
    <>
      <div className={styles.stats}>
        <StatRow>
          <Stat label={t("Клиенты", "Clients")} value={num(d.clients_total)}
            note={`+${num(d.clients_new_30d)} ${t("за 30 дней", "in 30 days")}`} />
          <Stat label={t("Активные договоры", "Active contracts")} value={num(d.contracts_active)}
            note={`${t("черновиков", "drafts")}: ${num(d.contracts_draft)}`} />
          <Stat label={t("Выручка за месяц", "Revenue this month")} value={<Money value={d.revenue_month_kzt} emphasis />}
            delta={{ text: deltaText(delta, lang), tone: deltaTone(delta) }}
            note={`${t("прошлый месяц", "last month")}: ${kzt(d.revenue_prev_month_kzt)}`} />
          <Stat label={t("Просрочено", "Overdue")} value={<Money value={d.overdue_kzt} />}
            note={
              <Link to="/contracts?overdue=1" className={d.overdue_count > 0 ? styles.late : undefined}>
                {t("Платежей", "Installments")}: {num(d.overdue_count)}
              </Link>
            } />
        </StatRow>
      </div>
      <Section title={t("Выручка по месяцам", "Revenue by month")} aside={t("6 месяцев, оплаченные платежи", "6 months, paid payments")}>
        <LineChart
          title={t("Сумма оплат за каждый месяц, ₸", "Payments received each month, ₸")}
          data={points}
          format={kzt}
          formatTick={(v) => compactKzt(v, lang)}
          xLabel={t("Месяц", "Month")}
          yLabel={t("Выручка, ₸", "Revenue, ₸")}
          summary={revenueSummary(points, lang)}
          highlightKey={points.at(-1)?.key}
          tableText={{ show: t("Показать таблицей", "Show as table"), hide: t("Скрыть таблицу", "Hide table") }}
        />
      </Section>
    </>
  );
}

function MoneyLists({ d, lang }: { d: Dashboard; lang: Lang }) {
  const t = useT();
  const paymentColumns: Column<PaymentRow>[] = [
    {
      id: "client",
      header: t("Клиент", "Client"),
      cell: (p) => (
        <div className={styles.stack}>
          <Link to={`/clients/${p.client_id}`}>{p.client_name}</Link>
          <Link to={`/contracts/${p.contract_id}`} className={styles.sub}>{p.contract_number}</Link>
        </div>
      ),
    },
    { id: "date", header: t("Дата", "Date"), cell: (p) => <span className={styles.subInline}>{dateTime(p.paid_at ?? p.created_at, lang)}</span> },
    {
      id: "status",
      header: t("Статус", "Status"),
      cell: (p) => <LabelPill label={paymentStatusOf(p.status)} />,
    },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (p) => <Money value={p.amount_kzt} /> },
  ];
  const dueColumns: Column<DueRow>[] = [
    {
      id: "client",
      header: t("Клиент", "Client"),
      cell: (r) => (
        <div className={styles.stack}>
          <Link to={`/contracts/${r.contract_id}`}>{r.client_name}</Link>
          <span className={styles.sub}>{r.contract_number} · {t("взнос", "installment")} {r.seq}</span>
        </div>
      ),
    },
    {
      id: "due",
      header: t("Срок", "Due"),
      cell: (r) =>
        r.overdue ? (
          <span className={styles.late}>
            <span className="q-num">{shortDate(r.due_date, lang)}</span> · {overdueText(r.due_date, lang)}
          </span>
        ) : (
          <span className="q-num">{shortDate(r.due_date, lang)}</span>
        ),
    },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (r) => <Money value={r.amount_kzt} /> },
  ];
  return (
    <>
      <Section title={t("Последние оплаты", "Recent payments")} aside={<Link to="/payments">{t("Все оплаты", "All payments")}</Link>}>
        {d.recent_payments.length === 0 ? (
          <p className="q-muted">{t("Оплат пока нет", "No payments yet")}</p>
        ) : (
          <DataTable caption={t("Последние оплаты", "Recent payments")} captionHidden columns={paymentColumns} rows={d.recent_payments} rowKey={(p) => p.id} />
        )}
      </Section>
      <Section title={t("Ближайшие платежи", "Upcoming installments")} aside={<Link to="/contracts?overdue=1">{t("С просрочкой", "With overdue")}</Link>}>
        {d.upcoming.length === 0 ? (
          <p className="q-muted">{t("Открытых платежей нет", "Nothing due")}</p>
        ) : (
          <DataTable caption={t("Ближайшие платежи", "Upcoming installments")} captionHidden columns={dueColumns} rows={d.upcoming} rowKey={(r) => r.installment_id} />
        )}
      </Section>
    </>
  );
}

function OverdueTasks({ tasks, lang }: { tasks: readonly Task[]; lang: Lang }) {
  const t = useT();
  const shown = tasks.slice(0, TASKS_SHOWN);
  return (
    <>
      <ul className={styles.list}>
        {shown.map((task) => {
          const late = daysSince(task.due_date);
          return (
            <li key={task.id} className={styles.item}>
              <div className={styles.stack}>
                <Link to={`/tasks/${task.id}`}>{task.title}</Link>
                {task.client_name && <span className={styles.subText}>{task.client_name}</span>}
              </div>
              <span className={styles.late}>
                {late !== null && late > 0 ? `${daysWord(late, lang)} ${t("просрочки", "late")}` : shortDate(task.due_date, lang)}
              </span>
            </li>
          );
        })}
      </ul>
      {tasks.length > shown.length && (
        <p className={styles.more}>
          <Link to="/tasks">{t(`Ещё ${tasks.length - shown.length}`, `${tasks.length - shown.length} more`)}</Link>
        </p>
      )}
    </>
  );
}

function Funnel({ f, lang }: { f: LeadFunnel; lang: Lang }) {
  const t = useT();
  return (
    <>
      <ol className={styles.ranked} aria-label={t("Лиды по этапам", "Leads by stage")}>
        {funnelRows(f).map((row) => (
          <li key={row.stage}>
            <div className={styles.rankLine}>
              <span>{t(LEAD_STAGE_LABEL[row.stage].ru, LEAD_STAGE_LABEL[row.stage].en)}</span>
              <span className="q-num">{num(row.count)}</span>
            </div>
            <div className={styles.track} aria-hidden="true">
              <div className={row.stage === "won" ? styles.barLead : styles.bar} style={{ width: `${(row.ratio * 100).toFixed(1)}%` }} />
            </div>
          </li>
        ))}
      </ol>
      <dl className={styles.facts}>
        <div>
          <dt>{t(LEAD_STAGE_LABEL.lost.ru, LEAD_STAGE_LABEL.lost.en)}</dt>
          <dd className="q-num">{num(f.stages.lost)}</dd>
        </div>
        <div>
          <dt>{t("Новых за 30 дней", "New in 30 days")}</dt>
          <dd className="q-num">{num(f.created_30d)}</dd>
        </div>
        <div>
          <dt>{t("Конверсия закрытых", "Conversion of closed")}</dt>
          <dd className="q-num">{f.conversion_pct === null ? "—" : pct(f.conversion_pct, lang)}</dd>
        </div>
      </dl>
    </>
  );
}

function TopCourses({ d }: { d: Dashboard }) {
  const t = useT();
  const peak = Math.max(1, ...d.top_courses.map((c) => c.enrollments));
  return (
    <Section title={t("Популярные курсы", "Top courses")} aside={<Link to="/courses">{t("Каталог", "Catalogue")}</Link>}>
      {d.top_courses.length === 0 ? (
        <p className="q-muted">{t("Записей пока нет", "No enrollments yet")}</p>
      ) : (
        <ol className={styles.ranked} aria-label={t("Курсы по числу записей", "Courses by enrollments")}>
          {d.top_courses.map((c, i) => (
            <li key={c.code}>
              <div className={styles.rankLine}>
                <span>{c.title}</span>
                <span className="q-num">
                  {num(c.enrollments)}
                  <span className="q-sr-only"> {t("записей", "enrollments")}</span>
                </span>
              </div>
              <div className={styles.track} aria-hidden="true">
                <div className={i === 0 ? styles.barLead : styles.bar} style={{ width: `${((c.enrollments / peak) * 100).toFixed(1)}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
