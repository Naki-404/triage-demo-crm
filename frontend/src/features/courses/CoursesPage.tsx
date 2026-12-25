/** /courses: the course catalogue and the packages built from it. Everyone reads what is on sale; an admin edits and also sees the rest. */
import { useState } from "react";
import { listCourses, listPackages } from "../../api/commerce";
import type { Course } from "../../api/types";
import { useSession, useT } from "../../app/session";

import { useResource } from "../../lib/useResource";
import { Button, DataState, DataTable, Money, PageHeader, Section, StatusPill, useToast, type Column } from "../../ui";
import { byActiveThenCode, packageView } from "./catalog";
import { CatalogFormDialog, type CatalogTarget } from "./components/CatalogFormDialog";
import styles from "./CoursesPage.module.css";

export function CoursesPage() {
  const { can, company } = useSession();
  const t = useT();
  const toast = useToast();
  const allowed = can("clients.read");
  const manage = can("catalog.manage");
  const [target, setTarget] = useState<CatalogTarget | null>(null);
  // both lists are needed to show what a package contains, so they load together
  const catalog = useResource(
    async (signal) => {
      const [courses, packages] = await Promise.all([listCourses({ signal }, manage), listPackages({ signal }, manage)]);
      return { courses: [...courses].sort(byActiveThenCode), packages: [...packages].sort(byActiveThenCode) };
    },
    [manage],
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
    ...(manage
      ? [{
          id: "edit",
          header: <span className="q-sr-only">{t("Действие", "Action")}</span>,
          align: "end" as const,
          cell: (c: Course) => (
            <Button size="sm" variant="quiet" aria-label={t(`Изменить курс ${c.title}`, `Edit course ${c.title}`)} onClick={() => setTarget({ kind: "course", item: c })}>
              {t("Изменить", "Edit")}
            </Button>
          ),
        }]
      : []),
  ];

  return (
    <>
      <PageHeader title={t("Курсы и пакеты", "Courses and packages")} subtitle={`${t("Каталог", "Catalogue of")} ${company}`}
        actions={
          manage && (
            <>
              <Button onClick={() => setTarget({ kind: "package", item: null })}>{t("Новый пакет", "New package")}</Button>
              <Button variant="primary" onClick={() => setTarget({ kind: "course", item: null })}>{t("Новый курс", "New course")}</Button>
            </>
          )
        }
      />
      <DataState resource={catalog}>
        {({ courses, packages }) => {
          const byId = new Map(courses.map((c) => [c.id, c]));
          return (
            <>
              <Section title={t("Курсы", "Courses")} aside={<span className="q-num">{courses.length}</span>}>
                {courses.length === 0 ? (
                  <p className={styles.empty}>{t("Каталог пуст", "The catalogue is empty")}</p>
                ) : (
                  <DataTable caption={t("Курсы", "Courses")} captionHidden columns={columns} rows={courses} rowKey={(c) => c.id} isRowMuted={(c) => !c.is_active} />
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
                            {manage && (
                              <Button size="sm" variant="quiet" className={styles.packageActions} aria-label={t(`Изменить пакет ${p.title}`, `Edit package ${p.title}`)}
                                onClick={() => setTarget({ kind: "package", item: p })}>
                                {t("Изменить", "Edit")}
                              </Button>
                            )}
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
      {manage && (
        <CatalogFormDialog
          target={target}
          courses={catalog.data?.courses ?? []}
          onClose={() => setTarget(null)}
          onSaved={(title) => {
            setTarget(null);
            toast({ tone: "ok", text: t(`Сохранено: ${title}`, `Saved: ${title}`) });
            catalog.reload();
          }}
        />
      )}
    </>
  );
}
