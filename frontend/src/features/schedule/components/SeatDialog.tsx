/** From the client card: choose, change or free the group of one enrollment (AM). */
import { useState, type FormEvent } from "react";
import { ApiError } from "../../../api/client";
import { listGroups, setEnrollmentGroup } from "../../../api/schedule";
import type { Enrollment, Group } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { dateTime } from "../../../lib/format";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, DataState, Dialog, ErrorNotice } from "../../../ui";
import { freeSeats, refusalText } from "../schedule";
import styles from "../schedule.module.css";

type Props = { enrollment: Enrollment | null; clientName: string; courseTitle: string; onClose: () => void; onSaved: (saved: Enrollment) => void };

export function SeatDialog({ enrollment, clientName, courseTitle, onClose, onSaved }: Props) {
  const t = useT();
  return (
    <Dialog open={enrollment !== null} onClose={onClose} title={t("Группа", "Group")} description={`${clientName} · ${courseTitle}`}>
      {enrollment && <SeatForm enrollment={enrollment} onCancel={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function SeatForm({ enrollment, onCancel, onSaved }: { enrollment: Enrollment; onCancel: () => void; onSaved: (saved: Enrollment) => void }) {
  const { lang } = useSession();
  const t = useT();
  const groups = useResource((signal) => listGroups({ course_id: enrollment.course_id }, { signal }), [enrollment.course_id]);
  const [picked, setPicked] = useState<number | null>(enrollment.group_id);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const save = async (groupId: number | null) => {
    setBusy(true);
    setFailure(null);
    try {
      onSaved(await setEnrollmentGroup(enrollment.id, groupId));
    } catch (err) {
      const x = toApiError(err);
      setFailure(new ApiError(x.status, refusalText(x.detail, lang), x.requestId, x.issues));
      setBusy(false);
    }
  };
  const seats = (g: Group) => {
    const free = freeSeats(g);
    return free ? t(`свободно ${free} из ${g.capacity}`, `${free} of ${g.capacity} free`) : t("мест нет", "full");
  };

  return (
    <form className={styles.form} onSubmit={(e: FormEvent) => { e.preventDefault(); void save(picked); }}>
      <DataState resource={groups} isEmpty={(list) => list.length === 0} empty={t("По этому курсу пока нет групп. Их заводит администратор", "This course has no groups yet. An administrator adds them")}>
        {(list) => (
          <fieldset className={styles.fieldset} disabled={busy}>
            <legend className="q-sr-only">{t("Группы курса", "Groups of the course")}</legend>
            <ul className={styles.choices}>
              {list.map((g) => (
                <li key={g.id}>
                  <label className={styles.choice}>
                    <input type="radio" name="seat-group" checked={picked === g.id} disabled={freeSeats(g) === 0 && g.id !== enrollment.group_id} onChange={() => setPicked(g.id)} />
                    <span className={styles.choiceText}>
                      <span className={styles.choiceName}>{g.name}</span>
                      <span className={styles.quiet}>
                        {g.teacher} · {g.room ?? t("онлайн", "online")}
                        {g.next_lesson_at && ` · ${t("ближайшее", "next")} ${dateTime(g.next_lesson_at, lang)}`}
                      </span>
                    </span>
                    <span className={styles.quiet}>{seats(g)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </DataState>
      {failure && <ErrorNotice error={failure} title={t("Не сохранено", "Not saved")} />}
      <div className={styles.formActions}>
        {enrollment.group_id !== null && (
          <div className={styles.lessonActions}>
            <Button onClick={() => void save(null)} disabled={busy}>{t("Убрать из группы", "Remove from the group")}</Button>
          </div>
        )}
        <Button variant="quiet" onClick={onCancel} disabled={busy}>{t("Отмена", "Cancel")}</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={picked === null || picked === enrollment.group_id}>{t("Сохранить", "Save")}</Button>
      </div>
    </form>
  );
}
