import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import styles from "./Dialog.module.css";
import { IconClose } from "./icons";
import { useUiText } from "./uiText";

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Action row at the bottom (Cancel / Save). */
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  /**
   * false: Escape and a backdrop click do nothing; only an explicit button closes the dialog.
   * For dialogs whose content is lost on close (a one-time password) or that must not close mid-request.
   */
  dismissible?: boolean;
  /** Element to focus when the dialog opens; otherwise see focusInitial(). */
  initialFocus?: RefObject<HTMLElement | null>;
};

/**
 * Backdrop close predicate. A click on the ::backdrop has the <dialog> itself as its target, but so does a
 * drag that starts on a field inside and is released outside (the click goes to the common ancestor).
 * Close only when the press and the click both landed on the dialog element.
 */
export function isBackdropClick(downTarget: EventTarget | null, clickTarget: EventTarget | null, dialog: EventTarget | null): boolean {
  return dialog !== null && downTarget === dialog && clickTarget === dialog;
}

const FIELD = "input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled)";
const FOCUSABLE = `${FIELD}, button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])`;

/** First form field of the content; else its first focusable; else the first footer button (Cancel in a confirm). */
function focusInitial(dialog: HTMLDialogElement, preferred: HTMLElement | null | undefined): void {
  const content = dialog.querySelector<HTMLElement>("[data-dialog-content]");
  const footer = dialog.querySelector<HTMLElement>("[data-dialog-footer]");
  const target =
    preferred ??
    content?.querySelector<HTMLElement>(FIELD) ??
    content?.querySelector<HTMLElement>(FOCUSABLE) ??
    footer?.querySelector<HTMLElement>(FOCUSABLE);
  target?.focus();
}

/** Where focus goes after close: the opener if it still exists, else the page heading. */
function restoreFocus(opener: Element | null): void {
  if (opener instanceof HTMLElement && opener.isConnected) {
    opener.focus();
    return;
  }
  document.querySelector<HTMLElement>("#main h1, h1")?.focus();
}

/**
 * Modal on the native <dialog>: showModal() makes the page behind inert (focus trap) and implies
 * aria-modal. Escape and a backdrop click call onClose unless `dismissible` is false; focus moves to the
 * first field (or `initialFocus`) on open and back to the opener, or the page h1, on close.
 */
export function Dialog({ open, onClose, title, description, children, footer, size = "md", dismissible = true, initialFocus }: DialogProps) {
  const text = useUiText();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const pressTarget = useRef<EventTarget | null>(null);
  const titleId = useId();
  const descId = useId();

  // latest props for the native "close" listener, which is attached once
  const latest = useRef({ open, dismissible, onClose });
  useEffect(() => {
    latest.current = { open, dismissible, onClose };
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
      focusInitial(dialog, initialFocus?.current);
    } else if (!open && dialog.open) {
      dialog.close();
    }
    // initialFocus is a ref object: reading .current at open time is the intent
  }, [open, initialFocus]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onNativeClose = () => {
      const { open: stillOpen, dismissible: canDismiss, onClose: close } = latest.current;
      if (stillOpen) {
        // the browser closed it on its own (a repeated Escape is honoured even when cancel is prevented)
        if (canDismiss) close();
        else {
          dialog.showModal();
          focusInitial(dialog, null);
          return;
        }
      }
      restoreFocus(opener.current);
    };
    dialog.addEventListener("close", onNativeClose);
    return () => dialog.removeEventListener("close", onNativeClose);
  }, []);

  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${styles[size]}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      aria-modal="true"
      onKeyDown={(e) => {
        // a cancelled keydown means no close request at all, so the browser cannot force-close the dialog
        if (e.key === "Escape" && !dismissible) e.preventDefault();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      onPointerDown={(e) => {
        pressTarget.current = e.target;
      }}
      onClick={(e) => {
        const closeIt = dismissible && isBackdropClick(pressTarget.current, e.target, e.currentTarget);
        pressTarget.current = null;
        if (closeIt) onClose();
      }}
    >
      {open && (
        <div className={styles.body}>
          <header className={styles.head}>
            <h2 id={titleId} className={styles.title}>{title}</h2>
            <button type="button" className={styles.close} onClick={onClose} aria-label={text.close}>
              <IconClose />
            </button>
          </header>
          {description && <p id={descId} className={styles.description}>{description}</p>}
          <div className={styles.content} data-dialog-content="">{children}</div>
          {footer && <footer className={styles.footer} data-dialog-footer="">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
