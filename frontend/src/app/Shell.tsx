/** App frame: skip link, grouped sidebar navigation, user footer, and <main> for the routed page. */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { IconClose, IconMenu, RouteFocusContext } from "../ui";
import { LangToggle, ThemeToggle } from "./Preferences";
import { roleLabel } from "./roles";
import { navFor } from "./routes";
import { useSession, useT, useUser } from "./session";
import styles from "./Shell.module.css";

/** Focus target for PageHeader: null on the first load, the pathname after each navigation. */
function useRouteFocus(): string | null {
  const { pathname } = useLocation();
  const first = useRef(pathname);
  const [navigated, setNavigated] = useState(false);
  useEffect(() => {
    if (pathname === first.current && !navigated) return;
    setNavigated(true);
    window.scrollTo(0, 0);
  }, [pathname, navigated]);
  return navigated ? pathname : null;
}

export function Shell({ children }: { children: ReactNode }) {
  const user = useUser();
  const { standUi, company, signOut } = useSession();
  const t = useT();
  const focusFor = useRouteFocus();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const navId = useId();
  const sections = navFor(user.role, standUi);
  const role = roleLabel(user.role);

  useEffect(() => setMenuOpen(false), [pathname]);

  // the open mobile menu closes on Escape and hands focus back to its button
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className={styles.shell}>
      <a href="#main" className={styles.skip}>
        {t("Перейти к содержимому", "Skip to content")}
      </a>

      <aside className={styles.side}>
        <div className={styles.brand}>
          <Link to="/" className={styles.wordmark}>Qazaq CRM</Link>
          <span className={styles.company}>{company}</span>
          <button
            ref={menuButton}
            type="button"
            className={styles.menuButton}
            aria-expanded={menuOpen}
            aria-controls={navId}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <IconClose /> : <IconMenu />}
            {t("Меню", "Menu")}
          </button>
        </div>

        <nav id={navId} className={styles.nav} data-open={menuOpen} aria-label={t("Разделы", "Sections")}>
          <div className={styles.groups}>
          {sections.map((section) => (
            <div key={section.id} className={styles.group}>
              <p id={`${navId}-${section.id}`} className={styles.groupLabel} data-lab={section.id === "lab" || undefined}>
                {t(section.ru, section.en)}
              </p>
              <ul className={styles.links} aria-labelledby={`${navId}-${section.id}`}>
                {section.items.map((item) => (
                  <li key={item.id}>
                    <NavLink to={item.path} end={item.path === "/" || item.path === "/assignments"} className={styles.link}>
                      {t(item.ru, item.en)}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          </div>

          <div className={styles.foot}>
            <NavLink to="/profile" className={styles.who}>
              <span className={styles.name}>{user.full_name || user.username}</span>
              <span className={styles.role}>{t(role.ru, role.en)}</span>
            </NavLink>
            <div className={styles.prefs}>
              <LangToggle />
              <ThemeToggle />
            </div>
            <button type="button" className={styles.logout} onClick={() => void signOut()}>
              {t("Выйти", "Log out")}
            </button>
          </div>
        </nav>
      </aside>

      <main id="main" tabIndex={-1} className={styles.main}>
        <RouteFocusContext.Provider value={focusFor}>{children}</RouteFocusContext.Provider>
      </main>
    </div>
  );
}
