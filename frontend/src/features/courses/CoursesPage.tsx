/** /courses: the course catalogue and the packages built from it (read only for every role). */
import { listCourses, listPackages } from "../../api/commerce";
import type { Course } from "../../api/types";
import { useSession, useT } from "../../app/session";

import { useResource } from "../../lib/useResource";
import { DataState, DataTable, Money, PageHeader, Section, StatusPill, type Column } from "../../ui";
import { byActiveThenCode, packageView } from "./catalog";
import styles from "./CoursesPage.module.css";

export function CoursesPage() {
  const { can, company } = useSession();
  const t = useT();
  const allowed = can("clients.read");
  // both lists are needed to show what a package contains, so they load together
  const catalog = useResource(
    async (signal) => {
      const [courses, packages] = await Promise.all([listCourses({ signal }), listPackages({ signal })]);
      return { courses: [...courses].sort(byActiveThenCode), packages: [...packages].sort(byActiveThenCode) };
    },
    [],
    allowed,
  );

  const status = (active: boolean) =>
    active ? <StatusPill tone="ok">{t("В продаже", "On sale")}</StatusPill> : <StatusPill>{t("Снят с продажи", "Withdrawn")}</StatusPill>;

  const columns: Column<Course>[] = [
    { id: "code", header: t("Код", "Code"), width: "110px", cell: (c) => <span className={styles.code}>{c.code}</span> },
    {
      id: "title",
      header: t("Курс", "Course"),
      cell: (c) => (
        <div className={styles.course}>
          <span>{c.title}</span>
          {c.description && <span className={styles.description}>{c.description}</span>}
        </div>
      ),
    },
    { id: "status", header: t("Статус", "Status"), cell: (c) => status(c.is_active) },
    { id: "price", header: t("Цена", "Price"), align: "end", cell: (c) => <Money value={c.price_kzt} /> },
  ];

  return (
    <>
      <PageHeader title={t("Курсы и пакеты", "Courses and packages")} subtitle={`${t("Каталог", "Catalogue of")} ${company}`} />
      <DataState resource={catalog}>
        {({ courses, packages }) => {
          const byId = new Map(courses.map((c) => [c.id, c]));
          return (
            <>
              <Section title={t("Курсы", "Courses")} aside={<span className="q-num">{courses.length}</span>}>
                {courses.length === 0 ? (
                  <p className={styles.empty}>{t("Каталог пуст", "The catalogue is empty")}</p>
                ) : (
                  <DataTable caption={t("Курсы", "Courses")} captionHidden columns={columns} rows={courses} rowKey={(c) => c.id} />
                )}
              </Section>
              <Section title={t("Пакеты", "Packages")} aside={<span className="q-num">{packages.length}</span>}>
                {packages.length === 0 ? (
                  <p className={styles.empty}>{t("Пакетов нет", "No packages")}</p>
                ) : (
                  <ul className={styles.packages}>
                    {packages.map((p) => {
                      const v = packageView(p, byId);
                      return (
                        <li key={p.id} className={styles.package}>
                          <div className={styles.packageHead}>
                            <h3 className={styles.packageTitle}>{p.title}</h3>
                            <span className={styles.code}>{p.code}</span>
                            {!p.is_active && status(false)}
                          </div>
                          <ul className={styles.contents} aria-label={t("Состав пакета", "Package contents")}>
                            {v.courses.map((c) => (
                              <li key={c.id}>
                                <span>{c.title}</span>
                                <Money value={c.price_kzt} className={styles.part} />
                              </li>
                            ))}
                            {v.missing.map((id) => (
                              <li key={id}>
                                <span className={styles.description}>{t("Курс", "Course")} #{id}</span>
                              </li>
                            ))}
                          </ul>
                          <dl className={styles.total}>
                            <div>
                              <dt>{t("Цена пакета", "Package price")}</dt>
                              <dd><Money value={p.price_kzt} emphasis /></dd>
                            </div>
                            {v.saving !== null && (
                              <div>
                                <dt>{t("Выгода против покупки по отдельности", "Saving against buying separately")}</dt>
                                <dd><Money value={v.saving} /></dd>
                              </div>
                            )}
                          </dl>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            </>
          );
        }}
      </DataState>
    </>
  );
}
