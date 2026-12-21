/** /assignments/:slug: the registry decides which page renders; an unknown slug is NotFound. */
import { Suspense } from "react";
import { useParams } from "react-router-dom";
import { NotFound } from "../../app/NotFound";
import { useT } from "../../app/session";
import { findAssignment } from "./registry";

export function AssignmentPage() {
  const { slug } = useParams();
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
