import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { IconArrowLeft } from "./icons";
import styles from "./PageHeader.module.css";

/**
 * The Shell puts the current pathname here after a navigation (null on first load), and the page
 * heading takes focus so screen-reader users hear where they landed.
 */
export const RouteFocusContext = createContext<string | null>(null);

export type PageHeaderProps = {
  title: string;
  subtitle?: ReactNode;
  /** Buttons on the right: one primary at most. */
  actions?: ReactNode;
  back?: { to: string; label: string };
  /** Quiet mono line under the title (ids, counts, dates). */
  meta?: ReactNode;
};

/** Page title (the only h1) with optional back link, subtitle, meta and actions. */
export function PageHeader({ title, subtitle, actions, back, meta }: PageHeaderProps) {
  const focusFor = useContext(RouteFocusContext);
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusFor) ref.current?.focus({ preventScroll: true });
  }, [focusFor]);

  return (
    <header className={styles.header}>
      {back && (
        <Link to={back.to} className={styles.back}>
          <IconArrowLeft />
          {back.label}
        </Link>
      )}
      <div className={styles.row}>
        <div className={styles.titles}>
          <h1 ref={ref} tabIndex={-1} className={styles.title}>{title}</h1>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          {meta && <p className={styles.meta}>{meta}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  );
}
