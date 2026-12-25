/**
 * /share/:id#exp=…&sig=…: one contract for the client, opened from the manager's link without signing in.
 * The signature stays in the address bar, so the client can reload or bookmark the page.
 */
import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { getSharedContract } from "../../api/billing";
import type { SharedContract } from "../../api/types";
import { LangToggle, ThemeToggle } from "../../app/Preferences";
import { useSession, useT } from "../../app/session";
import { daysSince, daysWord, shortDate } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { useResource } from "../../lib/useResource";
import { Button, DataTable, ErrorNotice, LabelPill, Money, Section, StatusPill, type Column } from "../../ui";
import { contractStatusOf, INSTALLMENT_STATUS, installmentLabel } from "../contracts/labels";
import { outstanding, paidShare } from "../contracts/money";
import styles from "./SharedContractPage.module.css";
import { isLate, linkQuery, nextInstallment, owesMoney } from "./sharedContract";

export function SharedContractPage({ id: rawId }: { id?: string }) {
  const t = useT();
  const { hash } = useLocation();
  const id = positiveInt(rawId);
  const query = linkQuery(hash);
  const contract = useResource((signal) => getSharedContract(id ?? 0, query ?? { sig: "", exp: null }, { signal }), [id, hash], id !== null && query !== null);

  const number = contract.data?.number;
  useEffect(() => {
    if (!number) return;
    const before = document.title;
    document.title = `${t("Договор", "Contract")} ${number}`;
    return () => {
      document.title = before;
    };
  }, [number, t]);

  if (id === null || query === null || (contract.status === "error" && (contract.error.status === 404 || contract.error.status === 422))) {
    return (
      <Sheet title={t("Ссылка не действует", "This link does not work")}>
        <p className={styles.text}>
          {t(
            "Срок ссылки закончился, или она скопирована не полностью. Попросите менеджера прислать новую.",
            "The link has expired or was not copied in full. Ask your manager for a new one.",
          )}
        </p>
      </Sheet>
    );
  }
  if (contract.status === "error") {
    const busy = contract.error.status === 429;
    return (
      <Sheet title={t("Договор не открылся", "The contract did not open")}>
        {busy ? (
          <p className={styles.text}>{t("Слишком много попыток. Откройте ссылку через 10 минут.", "Too many attempts. Open the link again in 10 minutes.")}</p>
        ) : (
          <ErrorNotice error={contract.error} />
        )}
        <Button onClick={contract.reload}>{t("Повторить", "Try again")}</Button>
      </Sheet>
    );
  }
  if (!contract.data) {
    return (
      <Sheet>
        <p role="status" className={styles.text}>{t("Открываем договор", "Opening the contract")}</p>
      </Sheet>
    );
  }
  return <Contract c={contract.data} />;
}

function Sheet({ title, school, children }: { title?: string; school?: string; children: ReactNode }) {
  const { company } = useSession();
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <span className={styles.school}>{school ?? company}</span>
        <span className={styles.prefs}>
          <LangToggle />
          <ThemeToggle />
        </span>
      </header>
      <main className={styles.sheet}>
        {title && <h1 className={styles.title}>{title}</h1>}
        {children}
      </main>
    </div>
  );
}

function Contract({ c }: { c: SharedContract }) {
  const { lang } = useSession();
  const t = useT();
  const rest = outstanding(c);
  const next = rest > 0 ? nextInstallment(c) : null;
  const late = next !== null && isLate(next, c.status);

  const columns: Column<SharedContract["schedule"][number]>[] = [
    { id: "due", header: t("Срок", "Due"), cell: (i) => <span className="q-num">{shortDate(i.due_date, lang)}</span> },
    {
      id: "status",
      header: t("Статус", "Status"),
      cell: (i) => {
        if (!isLate(i, c.status)) return <LabelPill label={installmentLabel({ status: i.status, overdue: false })} />;
        const days = daysSince(i.due_date);
        return (
          <StatusPill tone="danger">
            {t(INSTALLMENT_STATUS.overdue.ru, INSTALLMENT_STATUS.overdue.en)}
            {days && days > 0 ? ` ${daysWord(days, lang)}` : ""}
          </StatusPill>
        );
      },
    },
    { id: "amount", header: t("Сумма", "Amount"), align: "end", cell: (i) => <Money value={i.amount_kzt} /> },
  ];

  return (
    <Sheet title={`${t("Договор", "Contract")} ${c.number}`} school={c.school}>
      <p className={styles.parties}>
        {c.client && <span>{c.client.name}</span>}
        <LabelPill label={contractStatusOf(c.status)} />
        <span className={styles.quiet}>{c.signed_at ? `${t("подписан", "signed")} ${shortDate(c.signed_at, lang)}` : t("не подписан", "not signed")}</span>
      </p>

      {owesMoney(c.status) && (
        <div className={styles.due}>
          <p className={styles.dueLabel}>{rest > 0 ? t("Осталось оплатить", "Left to pay") : t("Договор оплачен полностью", "The contract is paid in full")}</p>
          {rest > 0 && <p className={styles.dueAmount}><Money value={rest} emphasis /></p>}
          {next && (
            <p className={late ? styles.late : styles.quiet}>
              <Money value={next.amount_kzt} /> {late ? t("нужно было оплатить до", "was due by") : t("нужно оплатить до", "is due by")}{" "}
              <span className="q-num">{shortDate(next.due_date, lang)}</span>
            </p>
          )}
        </div>
      )}

      <dl className={styles.sums}>
        <div>
          <dt>
            {t("Сумма договора", "Contract total")}
            {c.discount_pct > 0 && <>, {t("скидка", "discount")} <span className="q-num">{c.discount_pct} %</span></>}
          </dt>
          <dd><Money value={c.total_kzt} /></dd>
        </div>
        <div>
          <dt>{t("Оплачено", "Paid")}, <span className="q-num">{paidShare(c)} %</span></dt>
          <dd><Money value={c.paid_kzt} /></dd>
        </div>
      </dl>

      {c.schedule.length > 0 && (
        <Section title={t("График платежей", "Payment schedule")}>
          <DataTable caption={t("График платежей", "Payment schedule")} captionHidden columns={columns} rows={c.schedule}
            rowKey={(i) => i.seq} isRowMuted={(i) => i.status === "paid" || i.status === "cancelled"} />
        </Section>
      )}

      {c.courses.length > 0 && (
        <Section title={t("Курсы", "Courses")}>
          <ul className={styles.courses}>
            {c.courses.map((course, n) => (
              <li key={n}>
                <span>{course.title}</span>
                <Money value={course.price_kzt} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className={styles.foot}>
        {t("Если в договоре что-то неверно, напишите своему менеджеру.", "If something here is wrong, write to your manager.")}
        {c.expires_at && ` ${t("Ссылка действует до", "This link works until")} ${shortDate(c.expires_at, lang)}.`}
      </p>
    </Sheet>
  );
}
