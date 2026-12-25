import { useRef, useState, type ReactNode } from "react";
import type { ApiError } from "../api/client";
import { toApiError } from "../lib/useResource";
import { Button } from "./Button";
import { ErrorNotice } from "./DataState";
import { Dialog } from "./Dialog";
import { useUiText } from "./uiText";

export type ConfirmDialogProps<T> = {
  open: boolean;
  title: string;
  /** What happens, in plain words; rendered as the dialog description. */
  description: ReactNode;
  confirmLabel: string;
  /** "danger" for delete and reset; "primary" for a reversible yes. */
  tone?: "danger" | "primary";
  /** Title of the error shown inside the dialog when the action fails. */
  errorTitle?: string;
  onClose: () => void;
  /** Runs the action. While it runs the dialog cannot be closed; a failure stays inside with its request id. */
  onConfirm: () => Promise<T>;
  /** Called with the action's result; the caller closes the dialog here. */
  onDone: (result: T) => void;
};

/** A yes / no question for an irreversible action. Focus starts on Cancel. */
export function ConfirmDialog<T>({
  open,
  title,
  description,
  confirmLabel,
  tone = "danger",
  errorTitle,
  onClose,
  onConfirm,
  onDone,
}: ConfirmDialogProps<T>) {
  const text = useUiText();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    let result: T;
    try {
      result = await onConfirm();
    } catch (err) {
      setBusy(false);
      setError(toApiError(err));
      return;
    }
    setBusy(false);
    onDone(result);
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="sm"
      dismissible={!busy}
      initialFocus={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} variant="quiet" onClick={close} disabled={busy}>
            {text.cancel}
          </Button>
          <Button variant={tone} onClick={() => void confirm()} busy={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {error && <ErrorNotice error={error} title={errorTitle ?? text.actionFailed} />}
    </Dialog>
  );
}
