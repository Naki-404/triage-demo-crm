import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Dashboard } from "../api";
import { Empty, PageHead, SectionHead, StatusBadge } from "../components/ui";
import { dateTime, kzt, Lang, monthLabel, shortDate, tr } from "../format";

function RevenueChart({ data, lang }: { data: Dashboard["revenue_by_month"]; lang: Lang }) {
  const W = 960;
  const H = 180;
  const padX = 8;
  const padTop = 14;
  const padBot = 24;
  const values = data.map((m) => Number(m.amount_kzt));
  const peak = Math.max(1, ...values);
  const n = Math.max(values.length, 2);
  const x = (i: number) => padX + (i * (W - padX * 2)) / (n - 1);
  const y = (v: number) => padTop + (1 - v / peak) * (H - padTop - padBot);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)} ${H - padBot} L${padX} ${H - padBot} Z`;
  const last = pts.length - 1;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr(lang, "Выручка по месяцам", "Revenue by month")}>
      {[0, 0.5, 1].map((f) => (
        <line key={f} className="grid-line" x1={0} x2={W} y1={padTop + f * (H - padTop - padBot)} y2={padTop + f * (H - padTop - padBot)} />
      ))}
      <path className="area" d={area} />
      <path className="line" d={line} />
      {pts.map(([px, py], i) => (
        <circle key={i} className={`dot${i === last ? " lead" : ""}`} cx={px} cy={py} r={i === last ? 3.5 : 2.5} />
      ))}
      {data.map((m, i) => (
        <text key={m.month} className="axis" x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
          {monthLabel(m.month, lang)}
        </text>
      ))}
    </svg>
  );
}

export function DashboardPage({ lang }: { lang: Lang }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.dashboard().then(setData).catch((err) => setError(err instanceof Error ? err.message : "Error"));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="faint">{tr(lang, "Загрузка", "Loading")}</p>;

  const month = Number(data.revenue_month_kzt);
  const prev = Number(data.revenue_prev_month_kzt);
  const delta = prev ? Math.round(((month - prev) / prev) * 100) : null;
  const topPeak = Math.max(1, ...data.top_courses.map((c) => c.enrollments));
  const period = data.revenue_by_month.length
    ? monthLabel(data.revenue_by_month[data.revenue_by_month.length - 1].month, lang)
    : "";

  return (
    <div>
      <PageHead title={tr(lang, "Обзор", "Overview")} subtitle={`${tr(lang, "Расчётный период", "Period")} · ${period}`} />

      <div className="summary">
        <div className="cell">
          <div className="k">{tr(lang, "Клиенты", "Clients")}</div>
          <div className="v">{data.clients_total}</div>
          <div className="n">+{data.clients_new_30d} {tr(lang, "за 30 дней", "in 30 days")}</div>
        </div>
        <div className="cell">
          <div className="k">{tr(lang, "Активные договоры", "Active contracts")}</div>
          <div className="v">{data.contracts_active}</div>
          <div className="n">{data.contracts_draft} {tr(lang, "черновиков", "drafts")}</div>
        </div>
        <div className="cell">
          <div className="k">{tr(lang, "Выручка за месяц", "Revenue this month")}</div>
          <div className={`v${month > 0 ? " lead" : ""}`}>{kzt(month)}</div>
          <div className="n">
            {delta === null ? tr(lang, "нет данных за прошлый", "no prior month") : `${delta >= 0 ? "+" : ""}${delta}% ${tr(lang, "к прошлому", "vs last month")}`}
          </div>
        </div>
        <div className="cell">
          <div className="k">{tr(lang, "Просрочено", "Overdue")}</div>
          <div className="v">{kzt(data.overdue_kzt)}</div>
          <div className="n">
            <Link to="/contracts?overdue=1" className="due">
              {data.overdue_count} {tr(lang, "платежей", "installments")}
            </Link>
          </div>
        </div>
      </div>

      <section className="section">
        <SectionHead
          title={tr(lang, "Выручка по месяцам", "Revenue by month")}
          right={<span className="meta">{tr(lang, "6 месяцев", "6 months")}</span>}
        />
        <RevenueChart data={data.revenue_by_month} lang={lang} />
      </section>

      <div className="split section">
        <div>
          <SectionHead
            title={tr(lang, "Последние оплаты", "Recent payments")}
            right={<Link to="/payments" className="meta">{tr(lang, "Все оплаты", "All payments")}</Link>}
          />
          {data.recent_payments.length === 0 ? (
            <Empty text={tr(lang, "Оплат пока нет", "No payments yet")} />
          ) : (
            <table className="table">
              <tbody>
                {data.recent_payments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/clients/${p.client_id}`}>{p.client_name}</Link>
                    </td>
                    <td className="mono faint">{p.contract_number}</td>
                    <td className="sub">{dateTime(p.paid_at ?? p.created_at)}</td>
                    <td><StatusBadge kind="payment" status={p.status} lang={lang} /></td>
                    <td className="num">{kzt(p.amount_kzt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="rail">
          <SectionHead title={tr(lang, "Ближайшие платежи", "Upcoming installments")} />
          {data.upcoming.length === 0 ? (
            <Empty text={tr(lang, "Нет открытых платежей", "Nothing due")} />
          ) : (
            <div className="ledger">
              {data.upcoming.map((d) => (
                <div className="ledger-row" key={d.installment_id}>
                  <span className={`ledger-dot${d.overdue ? " overdue" : ""}`} />
                  <div className="grow">
                    <Link to={`/contracts/${d.contract_id}`}>{d.client_name}</Link>
                    <div className="sub">
                      {shortDate(d.due_date)} · {tr(lang, "платёж", "payment")} {d.seq}
                      {d.overdue ? ` · ${tr(lang, "просрочен", "overdue")}` : ""}
                    </div>
                  </div>
                  <span className="num">{kzt(d.amount_kzt)}</span>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 36 }}>
            <SectionHead title={tr(lang, "Популярные курсы", "Top courses")} />
            {data.top_courses.length === 0 ? (
              <Empty text={tr(lang, "Записей пока нет", "No enrollments yet")} />
            ) : (
              <div className="ranked">
                {data.top_courses.map((c, i) => (
                  <div key={c.code}>
                    <div className="line">
                      <span>{c.title}</span>
                      <span className="mono faint">{c.enrollments}</span>
                    </div>
                    <div className="bar-wrap">
                      <div className={`bar${i === 0 ? " lead" : ""}`} style={{ width: `${(c.enrollments / topPeak) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
