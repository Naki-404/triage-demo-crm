/** /assignments/:slug: the registry decides which page renders; an unknown slug is NotFound. */
import { Suspense } from "react";
import { useLocation, useParams } from "react-router-dom";
import { NotFound } from "../../app/NotFound";
import { useT } from "../../app/session";
import { findAssignment } from "./registry";

export function AssignmentPage() {
  // the sidebar routes are static (/assignments/dl-1), so there the slug is the last path segment
  const { pathname } = useLocation();
  const slug = useParams().slug ?? pathname.split("/").filter(Boolean).pop();
  const t = useT();
  const assignment = findAssignment(slug);
  if (!assignment) return <NotFound />;
  const Page = assignment.page;
  return (
    <Suspense fallback={<p role="status">{t("Загружаем задание…", "Loading the assignment…")}</p>}>
      <Page assignment={assignment} />
    </Suspense>
  );
}
