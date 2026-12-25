/** GET /api/auth/sessions and DELETE /api/auth/sessions/{id}. The current session is ended with "Log out", not here. */
import { useState } from "react";
import { listSessions, revokeOtherSessions, revokeSession } from "../../../api/auth";
import type { SessionOut } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { dateTime } from "../../../lib/format";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, DataState, DataTable, StatusPill, useToast, type Column } from "../../../ui";
import { deviceLabel } from "../profileForm";
import styles from "../profile.module.css";

export function SessionsList() {
  const { can, lang } = useSession();
  const t = useT();
  const toast = useToast();
  const sessions = useResource((signal) => listSessions({ signal }), [], can("profile.edit"));
  const [busyId, setBusyId] = useState<number | null>(null);

  const revoke = async (s: SessionOut) => {
    setBusyId(s.id);
    try {
      await revokeSession(s.id);
      toast({ tone: "ok", text: t("Сеанс завершён", "Session ended") });
      sessions.reload();
    } catch (err) {
      const error = toApiError(err);
      toast({ tone: "error", text: `${t("Не удалось завершить сеанс", "Could not end the session")}: ${error.detail}`, requestId: error.requestId });
    } finally {
      setBusyId(null);
    }
  };

  const [endingAll, setEndingAll] = useState(false);
  const revokeOthers = async () => {
    setEndingAll(true);
    try {
      const { ended } = await revokeOtherSessions();
      toast({ tone: "ok", text: t(`Завершено сеансов: ${ended}`, `Sessions ended: ${ended}`) });
      sessions.reload();
    } catch (err) {
      const error = toApiError(err);
      toast({ tone: "error", text: `${t("Не удалось завершить сеансы", "Could not end the sessions")}: ${error.detail}`, requestId: error.requestId });
    } finally {
      setEndingAll(false);
    }
  };

  const columns: Column<SessionOut>[] = [
    {
      id: "device",
      header: t("Устройство", "Device"),
      cell: (s) => (
        <div className={styles.device}>
          <span title={s.user_agent ?? undefined}>{deviceLabel(s.user_agent)}</span>
          {s.current && <StatusPill tone="info">{t("Это устройство", "This device")}</StatusPill>}
        </div>
      ),
    },
    { id: "ip", header: "IP", cell: (s) => <span className="q-num">{s.ip ?? "—"}</span> },
    { id: "created", header: t("Вход", "Signed in"), cell: (s) => <span className="q-num">{dateTime(s.created_at, lang)}</span> },
    { id: "seen", header: t("Активность", "Last seen"), cell: (s) => <span className="q-num">{dateTime(s.last_seen_at, lang)}</span> },
    { id: "expires", header: t("Истекает", "Expires"), cell: (s) => <span className="q-num">{dateTime(s.expires_at, lang)}</span> },
    {
      id: "actions",
      header: <span className="q-sr-only">{t("Действия", "Actions")}</span>,
      align: "end",
      cell: (s) =>
        s.current ? (
          <span className="q-muted">{t("текущий", "current")}</span>
        ) : (
          <Button size="sm" variant="quiet" busy={busyId === s.id} onClick={() => void revoke(s)}
            aria-label={t(`Завершить сеанс: ${deviceLabel(s.user_agent)}`, `End session: ${deviceLabel(s.user_agent)}`)}>
            {t("Завершить", "End")}
          </Button>
        ),
    },
  ];

  return (
    <DataState resource={sessions} isEmpty={(list) => list.length === 0} empty={t("Открытых сеансов нет", "No open sessions")}>
      {(list) => (
        <div className={styles.form}>
          <DataTable caption={t("Сеансы", "Sessions")} captionHidden columns={columns} rows={list} rowKey={(s) => s.id} />
          {list.some((s) => !s.current) && (
            <div className={styles.actions}>
              <Button busy={endingAll} onClick={() => void revokeOthers()}>{t("Выйти на всех других устройствах", "Sign out on all other devices")}</Button>
            </div>
          )}
        </div>
      )}
    </DataState>
  );
}
