/** Shown for unknown paths and for routes the role may not open (the same page, so nothing leaks). */
import { ButtonLink, PageHeader } from "../ui";
import { useT } from "./session";

export function NotFound() {
  const t = useT();
  return (
    <>
      <PageHeader
        title={t("Страница не найдена", "Page not found")}
        subtitle={t("Адрес неверный или раздел вам недоступен", "The address is wrong or the section is not available to you")}
      />
      <ButtonLink to="/">{t("К обзору", "Go to overview")}</ButtonLink>
    </>
  );
}
