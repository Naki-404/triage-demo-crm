/**
 * /admin/users (admin only): staff accounts, roles, access and password resets.
 * Endpoints: GET/POST /api/users, PATCH /api/users/{id}, POST /api/users/{id}/reset-password and /unlock,
 * DELETE /api/users/{id}/sessions.
 * The one-time link and the temporary password are shown once in AccessDialog and dropped when it closes.
 * Resetting your own password is not offered here: the backend ends every session of the reset user,
 * including the caller's, so an admin would be logged out before seeing the password. Profile -> Password
 * is the way to change your own.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import type { UserAdmin, UserCreated } from "../../api/types";
import { endUserSessions, listUsers, resetUserPassword, unlockUser } from "../../api/users";
import { roleLabel } from "../../app/roles";
import { useSession, useT, useUser } from "../../app/session";
import { dateTime, num, timeOnly } from "../../lib/format";
import { toApiError, useResource } from "../../lib/useResource";
import { Button, ConfirmDialog, DataState, DataTable, Field, Input, PageHeader, StatusPill, useToast, type Column } from "../../ui";
import { AccessDialog, type Handover } from "./components/AccessDialog";
import { UserFormDialog, type UserFormTarget } from "./components/UserFormDialog";
import { matchesUser } from "./userForm";
import styles from "./users.module.css";

export function UsersPage() {
  const { can, lang } = useSession();
  const me = useUser();
  const t = useT();
  const toast = useToast();
  const allowed = can("users.manage");
  const users = useResource((signal) => listUsers({ signal }), [], allowed);

  const [query, setQuery] = useState("");
  const [form, setForm] = useState<UserFormTarget | null>(null);
  const [handover, setHandover] = useState<Handover | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [resetTarget, setResetTarget] = useState<UserAdmin | null>(null);

  /** Only what the one-time dialog shows moves on, and only into it. */
  const showAccess = (kind: Handover["kind"], out: UserCreated) =>
    setHandover({
      kind,
      username: out.user.username,
      password: out.temporary_password,
      link: `${window.location.origin}${out.link_path}`,
      expiresAt: out.link_expires_at,
    });

  /** Unlock and "end sessions": one call, a toast, a fresh list. */
  const act = async (user: UserAdmin, call: (id: number) => Promise<UserAdmin>, done: string) => {
    setBusyId(user.id);
    try {
      await call(user.id);
      toast({ tone: "ok", text: done });
      users.reload();
    } catch (err) {
      const error = toApiError(err);
      toast({ tone: "error", text: error.detail, requestId: error.requestId });
    } finally {
      setBusyId(null);
    }
  };

  const onCreated = (out: UserCreated) => {
    setForm(null);
    showAccess("created", out);
    users.reload();
  };

  const onSaved = (user: UserAdmin) => {
    setForm(null);
    toast({ tone: "ok", text: t(`Пользователь ${user.username} сохранён`, `User ${user.username} saved`) });
    users.reload();
  };

  const columns: Column<UserAdmin>[] = [
    {
      id: "user",
      header: t("Пользователь", "User"),
      cell: (u) => (
        <div className={styles.who}>
          <span className="q-num">
            {u.username}
            {u.id === me.id && <span className={styles.self}> · {t("вы", "you")}</span>}
          </span>
          {u.full_name && <span className={styles.fullName}>{u.full_name}</span>}
          <span className={styles.email}>{u.email}</span>
        </div>
      ),
    },
    {
      id: "role",
      header: t("Роль", "Role"),
      cell: (u) => {
        const role = roleLabel(u.role);
        return t(role.ru, role.en);
      },
    },
    {
      id: "status",
      header: t("Доступ", "Access"),
      cell: (u) => {
        if (!u.is_active) return <StatusPill>{t("Отключён", "Switched off")}</StatusPill>;
        if (u.locked_until) return <StatusPill tone="danger">{t("Вход закрыт до", "Locked until")} {timeOnly(u.locked_until, lang)}</StatusPill>;
        if (u.must_change_password) return <StatusPill tone="warn">{t("Ждёт первого входа", "Waiting for first sign-in")}</StatusPill>;
        return <StatusPill tone="ok">{t("Активен", "Active")}</StatusPill>;
      },
    },
    { id: "clients", header: t("Клиенты", "Clients"), align: "end", cell: (u) => num(u.clients_count) },
    { id: "tasks", header: t("Открытые задачи", "Open tasks"), align: "end", cell: (u) => num(u.open_tasks) },
    { id: "login", header: t("Последний вход", "Last sign-in"), cell: (u) => <span className="q-num">{dateTime(u.last_login_at, lang)}</span> },
    {
      id: "actions",
      header: <span className="q-sr-only">{t("Действия", "Actions")}</span>,
      align: "end",
      cell: (u) => (
        <div className={styles.rowActions}>
          <Button size="sm" variant="quiet" onClick={() => setForm({ mode: "edit", user: u })}
            aria-label={t(`Изменить ${u.username}`, `Edit ${u.username}`)}>
            {t("Изменить", "Edit")}
          </Button>
          {u.locked_until && (
            <Button size="sm" variant="quiet" busy={busyId === u.id}
              onClick={() => void act(u, unlockUser, t(`Вход для ${u.username} открыт`, `${u.username} can sign in again`))}
              aria-label={t(`Открыть вход ${u.username}`, `Unlock ${u.username}`)}>
              {t("Открыть вход", "Unlock")}
            </Button>
          )}
          {u.id !== me.id && u.open_sessions > 0 && (
            <Button size="sm" variant="quiet" busy={busyId === u.id}
              onClick={() => void act(u, endUserSessions, t(`Сеансы ${u.username} завершены`, `Sessions of ${u.username} ended`))}
              aria-label={t(`Завершить сеансы ${u.username}`, `End sessions of ${u.username}`)}>
              {t("Завершить сеансы", "End sessions")} ({num(u.open_sessions)})
            </Button>
          )}
          {u.id === me.id ? (
            <Link to="/profile" className={styles.selfHint}>
              {t("Свой пароль меняется в профиле", "Change your own password in Profile")}
            </Link>
          ) : (
            <Button size="sm" variant="quiet" onClick={() => setResetTarget(u)}
              aria-label={t(`Сбросить пароль ${u.username}`, `Reset password of ${u.username}`)}>
              {t("Сбросить пароль", "Reset password")}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("Пользователи", "Users")}
        subtitle={t("Учётные записи сотрудников: роли, доступ и сброс пароля", "Staff accounts: roles, access and password resets")}
        actions={
          allowed && (
            <Button variant="primary" onClick={() => setForm({ mode: "create" })}>
              {t("Новый пользователь", "New user")}
            </Button>
          )
        }
      />

      <div className={styles.toolbar}>
        <Field label={t("Поиск", "Search")} className={styles.search}>
          {(p) => (
            <Input {...p} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Имя, логин или почта", "Name, login or e-mail")} />
          )}
        </Field>
        {users.data && (
          <p className={styles.count}>
            {t("Всего", "Total")} <span className="q-num">{num(users.data.length)}</span>
            {" · "}
            {t("активных", "active")} <span className="q-num">{num(users.data.filter((u) => u.is_active).length)}</span>
          </p>
        )}
      </div>

      <DataState resource={users} isEmpty={(list) => list.length === 0} empty={t("Пользователей нет", "No users yet")}>
        {(list) => {
          const visible = list.filter((u) => matchesUser(u, query));
          return visible.length === 0 ? (
            <p className={styles.none}>{t("Никто не подходит под запрос", "Nobody matches the search")}</p>
          ) : (
            <DataTable
              caption={t("Пользователи", "Users")}
              captionHidden
              columns={columns}
              rows={visible}
              rowKey={(u) => u.id}
              isRowMuted={(u) => !u.is_active}
            />
          );
        }}
      </DataState>

      <UserFormDialog target={form} selfId={me.id} onClose={() => setForm(null)} onCreated={onCreated} onSaved={onSaved} />

      <ConfirmDialog
        open={resetTarget !== null && resetTarget.id !== me.id}
        title={t("Сбросить пароль?", "Reset the password?")}
        description={
          resetTarget &&
          t(
            `Старый пароль ${resetTarget.username} перестанет работать, все сеансы завершатся. Вы получите ссылку, по которой сотрудник задаст новый.`,
            `The old password of ${resetTarget.username} stops working and all sessions end. You get a link with which they set a new one.`,
          )
        }
        confirmLabel={t("Сбросить", "Reset")}
        errorTitle={t("Не удалось сбросить пароль", "Could not reset the password")}
        onClose={() => setResetTarget(null)}
        onConfirm={() => {
          // never for the signed-in admin: the backend would end this very session (see the header comment)
          if (!resetTarget || resetTarget.id === me.id) return Promise.reject(new Error("Self reset is done in Profile"));
          return resetUserPassword(resetTarget.id);
        }}
        onDone={(out) => {
          setResetTarget(null);
          showAccess("reset", out);
          users.reload();
        }}
      />

      <AccessDialog handover={handover} onClose={() => setHandover(null)} />
    </>
  );
}
