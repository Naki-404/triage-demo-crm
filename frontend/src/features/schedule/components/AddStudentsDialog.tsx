/** From the group page: seat clients who are enrolled in the course and have no group yet (AM). */
import { useState } from "react";
import { listCandidates, setEnrollmentGroup } from "../../../api/schedule";
import type { GroupMember } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, DataState, Dialog, Field, Input, useToast } from "../../../ui";
import { refusalText } from "../schedule";
import styles from "../schedule.module.css";

type Props = { open: boolean; groupId: number; free: number; onClose: () => void; onSeated: () => void };

export function AddStudentsDialog({ open, groupId, free, onClose, onSeated }: Props) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t("Добавить учеников", "Add students")}
      description={t(`Клиенты, записанные на этот курс и ещё без группы. Свободных мест: ${free}`, `Clients enrolled in this course without a group. Free seats: ${free}`)}
      footer={<Button onClick={onClose}>{t("Готово", "Done")}</Button>}>
      {open && <Candidates groupId={groupId} free={free} onSeated={onSeated} />}
    </Dialog>
  );
}

function Candidates({ groupId, free, onSeated }: { groupId: number; free: number; onSeated: () => void }) {
  const { lang } = useSession();
  const t = useT();
  const toast = useToast();
  const candidates = useResource((signal) => listCandidates(groupId, { signal }), [groupId]);
  const [filter, setFilter] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const add = async (m: GroupMember) => {
    setBusyId(m.enrollment_id);
    try {
      await setEnrollmentGroup(m.enrollment_id, groupId);
      toast({ tone: "ok", text: t(`В группе: ${m.client_name}`, `Added: ${m.client_name}`) });
      candidates.reload();
      onSeated();
    } catch (err) {
      const x = toApiError(err);
      toast({ tone: "error", text: refusalText(x.detail, lang), requestId: x.requestId });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DataState resource={candidates} isEmpty={(list) => list.length === 0} empty={t("Все записанные на курс уже распределены по группам", "Everyone enrolled in the course already has a group")}>
      {(list) => {
        const needle = filter.trim().toLocaleLowerCase();
        const shown = list.filter((m) => m.client_name.toLocaleLowerCase().includes(needle));
        return (
          <div className={styles.form}>
            {list.length > 8 && (
              <Field label={t("Найти по имени", "Find by name")}>
                {(p) => <Input {...p} type="search" value={filter} autoComplete="off" onChange={(e) => setFilter(e.target.value)} />}
              </Field>
            )}
            {shown.length === 0 && <p className={styles.quiet}>{t("Никого не найдено", "Nobody found")}</p>}
            {shown.length > 0 && (
              <ul className={styles.choices}>
                {shown.map((m) => (
                  <li key={m.enrollment_id} className={styles.choice}>
                    <span className={styles.choiceText}>
                      <span>{m.client_name}</span>
                      <span className={styles.quiet}>{m.contract_number ?? t("без договора", "not billed")}</span>
                    </span>
                    <Button size="sm" busy={busyId === m.enrollment_id} disabled={free === 0 || busyId !== null}
                      aria-label={t(`Добавить: ${m.client_name}`, `Add ${m.client_name}`)} onClick={() => void add(m)}>
                      {t("Добавить", "Add")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      }}
    </DataState>
  );
}
