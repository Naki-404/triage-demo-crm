import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IconClose } from "./icons";
import styles from "./Toast.module.css";
import { useUiText } from "./uiText";

export type ToastTone = "ok" | "info" | "error";
export type ToastInput = { tone?: ToastTone; text: string; requestId?: string | null };
type ToastItem = ToastInput & { id: number; tone: ToastTone };

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

const AUTO_HIDE_MS = 5000;

type Timer = { handle: ReturnType<typeof setTimeout> | null; deadline: number; remaining: number };

/**
 * Hosts the toasts; both live regions are mounted from the start so announcements are not lost.
 * A confirmation hides itself after AUTO_HIDE_MS, but the clock stops while the pointer is over it or
 * focus is inside it (WCAG 2.2.1), and restarts with the time that was left.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const text = useUiText();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, Timer>());

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer?.handle) clearTimeout(timer.handle);
    timers.current.delete(id);
  }, []);

  const start = useCallback(
    (id: number, ms: number) => {
      timers.current.set(id, { handle: setTimeout(() => dismiss(id), ms), deadline: Date.now() + ms, remaining: ms });
    },
    [dismiss],
  );

  const pause = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (!timer?.handle) return;
    clearTimeout(timer.handle);
    timers.current.set(id, { handle: null, deadline: 0, remaining: Math.max(0, timer.deadline - Date.now()) });
  }, []);

  const resume = useCallback(
    (id: number) => {
      const timer = timers.current.get(id);
      if (timer && !timer.handle) start(id, Math.max(timer.remaining, 1000));
    },
    [start],
  );

  const push = useCallback(
    (input: ToastInput) => {
      const item: ToastItem = { ...input, tone: input.tone ?? "info", id: nextId.current++ };
      setItems((list) => [...list.slice(-3), item]);
      // errors stay until dismissed; confirmations fade on their own
      if (item.tone !== "error") start(item.id, AUTO_HIDE_MS);
    },
    [start],
  );

  useEffect(() => {
    const map = timers.current;
    return () =>
      map.forEach((t) => {
        if (t.handle) clearTimeout(t.handle);
      });
  }, []);

  const render = (tone: "polite" | "assertive") =>
    items
      .filter((t) => (tone === "assertive") === (t.tone === "error"))
      .map((t) => (
        <div
          key={t.id}
          className={`${styles.toast} ${styles[t.tone]}`}
          onPointerEnter={() => pause(t.id)}
          onPointerLeave={(e) => {
            if (!e.currentTarget.contains(document.activeElement)) resume(t.id);
          }}
          onFocus={() => pause(t.id)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(":hover")) resume(t.id);
          }}
        >
          <div className={styles.text}>
            <p>{t.text}</p>
            {t.requestId && <p className={styles.request}>{t.requestId}</p>}
          </div>
          <button type="button" className={styles.close} onClick={() => dismiss(t.id)} aria-label={text.dismiss}>
            <IconClose />
          </button>
        </div>
      ));

  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <section className={styles.stack} aria-label={text.notifications}>
        <div role="status" aria-live="polite">{render("polite")}</div>
        <div role="alert" aria-live="assertive">{render("assertive")}</div>
      </section>
    </ToastContext.Provider>
  );
}

/** `toast({ tone: "ok", text: "Сохранено" })`; for errors pass the ApiError's requestId. */
export function useToast(): (toast: ToastInput) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
