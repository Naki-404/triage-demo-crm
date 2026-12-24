/** Root: session, UI language for the primitives, toasts, then login or the Shell with the route table. */
import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ToastProvider, UiLangContext } from "../ui";
import { ErrorBoundary } from "./ErrorBoundary";
import { RequireRole } from "./guards";
import { LoginPage } from "./LoginPage";
import { NotFound } from "./NotFound";
import { REDIRECTS, ROUTES } from "./routes";
import { SessionProvider, useSession, useT } from "./session";
import { Shell } from "./Shell";
import styles from "./App.module.css";

// not in the route table: these two replace the Shell
const WelcomePage = lazy(async () => ({ default: (await import("../features/account/WelcomePage")).WelcomePage }));
const ForcedPasswordPage = lazy(async () => ({ default: (await import("../features/account/ForcedPasswordPage")).ForcedPasswordPage }));

function Loading() {
  const t = useT();
  return (
    <p className={styles.loading} role="status">
      {t("Загрузка", "Loading")}
    </p>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        {REDIRECTS.map((r) => (
          <Route key={r.from} path={r.from} element={<Navigate to={r.to} replace />} />
        ))}
        {ROUTES.map((route) => {
          const Page = route.page;
          return (
            <Route
              key={route.id}
              path={route.path}
              element={
                <RequireRole route={route}>
                  <Page />
                </RequireRole>
              }
            />
          );
        })}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

/** One boundary per address: a broken screen shows a calm message inside the Shell, and leaving it resets. */
function RouteBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const t = useT();
  const text = {
    title: t("Экран не открылся", "This screen did not open"),
    body: t(
      "При показе страницы произошла ошибка. Остальные разделы работают; перезагрузка страницы обычно помогает.",
      "Something went wrong while showing this page. Other sections still work; reloading the page usually helps.",
    ),
    chunk: t(
      "Не удалось загрузить код раздела: возможно, приложение обновилось. Перезагрузите страницу.",
      "The code for this section did not load, probably because the app was updated. Reload the page.",
    ),
    reload: t("Перезагрузить страницу", "Reload the page"),
    details: t("Текст ошибки", "Error text"),
  };
  return (
    <ErrorBoundary key={pathname} text={text}>
      {children}
    </ErrorBoundary>
  );
}

function AppBody() {
  const { status, lang, user } = useSession();
  const { pathname } = useLocation();
  // a one-time link works whoever is signed in here at the moment
  const welcome = pathname === "/welcome";
  const temporary = status === "signed-in" && user?.must_change_password === true;
  return (
    <UiLangContext.Provider value={lang}>
      <ToastProvider>
        {status === "booting" && (
          <div className={styles.boot}>
            <Loading />
          </div>
        )}
        {status !== "booting" && (welcome || temporary) && (
          <RouteBoundary>
            <Suspense fallback={<div className={styles.boot}><Loading /></div>}>{welcome ? <WelcomePage /> : <ForcedPasswordPage />}</Suspense>
          </RouteBoundary>
        )}
        {status === "anonymous" && !welcome && <LoginPage />}
        {status === "signed-in" && !welcome && !temporary && (
          <Shell>
            <RouteBoundary>
              <AppRoutes />
            </RouteBoundary>
          </Shell>
        )}
      </ToastProvider>
    </UiLangContext.Provider>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <AppBody />
    </SessionProvider>
  );
}
