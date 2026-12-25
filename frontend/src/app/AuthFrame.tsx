/** The frame of every screen before the desk: the ledger sheet on the left, one form on the right. */
import type { ReactNode } from "react";
import styles from "./LoginPage.module.css";
import { LangToggle, ThemeToggle } from "./Preferences";
import { useSession, useT } from "./session";

export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  const { company } = useSession();
  const t = useT();
  return (
    <div className={styles.page}>
      <section className={styles.ledger} aria-hidden="true">
        <div className={styles.ledgerText}>
          <p className={styles.mark}>Qazaq CRM</p>
          <p className={styles.tagline}>{t("Клиенты, договоры и оплаты в тенге", "Clients, contracts and payments in tenge")}</p>
        </div>
      </section>
      <main className={styles.formSide}>
        <div className={styles.corner}>
          <LangToggle />
          <ThemeToggle />
        </div>
        <div className={styles.form}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.company}>{subtitle ?? company}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
