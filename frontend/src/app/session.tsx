/**
 * Session: who is signed in, the UI language, whether the stand UI is on, and can(action).
 * Boot makes exactly two calls (/api/auth/me and /api/stand/public); a 401 from any later call
 * resets the session to the login screen.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as authApi from "../api/auth";
import { setUnauthorizedHandler } from "../api/client";
import { getStandPublic } from "../api/stand";
import type { User } from "../api/types";
import { isLang, tr, type Lang } from "../lib/format";
import { readStored, writeStored } from "../lib/storage";
import { canDeleteTask, canRole, type Action } from "./permissions";

export { ACTIONS, PERMISSIONS, canDeleteTask, canRole, type Action } from "./permissions";

const LANG_KEY = "crm-lang";

export type SessionStatus = "booting" | "anonymous" | "signed-in";

export type SessionValue = {
  status: SessionStatus;
  user: User | null;
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Stand screen allowed by the server (/api/stand/public). */
  standUi: boolean;
  company: string;
  can: (action: Action) => boolean;
  /** After a successful login, or after the profile changed. */
  setUser: (user: User) => void;
  signOut: () => Promise<void>;
  /** The session ended by itself (expired or closed elsewhere), not by "Log out". */
  ended: boolean;
};

const SessionContext = createContext<SessionValue | null>(null);

function initialLang(): Lang {
  const saved = readStored(LANG_KEY);
  return isLang(saved) ? saved : "ru";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("booting");
  const [user, setUserState] = useState<User | null>(null);
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [standUi, setStandUi] = useState(false);
  const [company, setCompany] = useState("Bilim Academy");
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([
      authApi.me({ signal: ctrl.signal }).catch(() => null),
      getStandPublic({ signal: ctrl.signal }).catch(() => null),
    ]).then(([me, pub]) => {
      if (ctrl.signal.aborted) return;
      setUserState(me);
      setStandUi(Boolean(pub?.stand_ui));
      if (pub?.company) setCompany(pub.company);
      setStatus(me ? "signed-in" : "anonymous");
    });
    return () => ctrl.abort();
  }, []);

  useEffect(
    () =>
      setUnauthorizedHandler(() => {
        setUserState(null);
        setStatus("anonymous");
        setEnded(true);
      }),
    [],
  );

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    writeStored(LANG_KEY, next);
  }, []);

  const setUser = useCallback((next: User) => {
    setUserState(next);
    setStatus("signed-in");
    setEnded(false);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // network down or the session already gone: the server session expires on its own,
      // and the user still leaves this screen
    } finally {
      setUserState(null);
      setStatus("anonymous");
    }
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      user,
      lang,
      setLang,
      standUi,
      company,
      can: (action) => canRole(user?.role, action, { standUi }),
      setUser,
      signOut,
      ended,
    }),
    [status, user, lang, setLang, standUi, company, setUser, signOut, ended],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

/** The signed-in user; only for components rendered inside the Shell. */
export function useUser(): User {
  const { user } = useSession();
  if (!user) throw new Error("useUser called without a signed-in user");
  return user;
}

/** `t("Клиенты", "Clients")` in the current language. */
export function useT(): (ru: string, en: string) => string {
  const { lang } = useSession();
  return useCallback((ru: string, en: string) => tr(lang, ru, en), [lang]);
}

/** Task delete gate bound to the current user. */
export function useCanDeleteTask(): (task: { created_by: number }) => boolean {
  const { user } = useSession();
  return useCallback((task) => canDeleteTask(user, task), [user]);
}
