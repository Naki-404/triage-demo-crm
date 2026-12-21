/**
 * Refund a paid payment (AM). A manager is warned before sending an amount above MANAGER_REFUND_LIMIT_KZT
 * (no `refunds.over_limit`); the backend stays authoritative and answers 403, which is shown in plain words.
 */
import { useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { createRefund } from "../../../api/billing";
import { MANAGER_REFUND_LIMIT_KZT, type PaymentRow, type Refund } from "../../../api/types";
import { useT } from "../../../app/session";
import { dateTime, kzt, toNumber, tr, type Lang } from "../../../lib/format";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Textarea } from "../../../ui";
import { amountProblemText, friendlyError } from "../messages";
import { parseAmount, refundableRest, refundOverLimit, type AmountProblem } from "../money";
import styles from "./dialogs.module.css";

type Props = {
  payment: PaymentRow | null;
  onClose: () => void;
  lang: Lang;
  /** can("refunds.over_limit"): an admin is never warned. */
  canOverLimit: boolean;
  onRefunded: (refund: Refund) => void;
};

export function RefundDialog({ payment, onClose, lang, canOverLimit, onRefunded }: Props) {
  return (
    <Dialog open={payment !== null} onClose={onClose} title={tr(lang, "Возврат оплаты", "Refund a payment")}>
      {payment && <RefundForm payment={payment} lang={lang} canOverLimit={canOverLimit} onCancel={onClose} onRefunded={onRefunded} />}
    </Dialog>
  );
}

const REASON_MAX = 255;

function RefundForm({ payment, lang, canOverLimit, onCancel, onRefunded }: Omit<Props, "payment" | "onClose"> & { payment: PaymentRow; onCancel: () => void }) {
  const t = useT();
  const max = toNumber(payment.amount_kzt);
  const rest = refundableRest(payment);
  const [amount, setAmount] = useState(() => String(rest));
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<AmountProblem | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  const parsed = parseAmount(amount, max);
  const overLimit = parsed.ok && refundOverLimit(parsed.amount, canOverLimit);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsed.ok) {
      setProblem(parsed.problem);
      amountRef.current?.focus();
      return;
    }
    if (overLimit) return; // the server would answer 403; the hint above says why, so no request is sent
    setProblem(null);
    setError(null);
    setBusy(true);
    try {
      onRefunded(await createRefund(payment.id, { amount_kzt: parsed.value, reason: reason.trim() || null }));
    } catch (err) {
      setError(friendlyError("refund", toApiError(err), lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <dl className={styles.facts}>
        <div>
          <dt>{t("Оплата", "Payment")}</dt>
          <dd className="q-num">{dateTime(payment.paid_at ?? payment.created_at, lang)}</dd>
        </div>
        <div>
          <dt>{t("Сумма оплаты", "Payment amount")}</dt>
          <dd className="q-num">{kzt(payment.amount_kzt)}</dd>
        </div>
        {toNumber(payment.refunded_kzt) > 0 && (
          <div>
            <dt>{t("Уже возвращено", "Already refunded")}</dt>
            <dd className="q-num">{kzt(payment.refunded_kzt)}</dd>
          </div>
        )}
      </dl>
      <Field label={t("Сумма возврата, ₸", "Refund amount, ₸")} required error={problem ? amountProblemText(problem, lang, max) : undefined}
        hint={canOverLimit ? undefined : t(`Менеджер может вернуть до ${kzt(MANAGER_REFUND_LIMIT_KZT)} за раз`, `A manager may refund up to ${kzt(MANAGER_REFUND_LIMIT_KZT)} at a time`)}>
        {(p) => <Input {...p} ref={amountRef} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      {/* mounted from the start so the warning is announced when it appears */}
      <p role="status" className={styles.warning}>
        {overLimit
          ? t(
              `Сумма больше ${kzt(MANAGER_REFUND_LIMIT_KZT)}: такой возврат проводит только администратор, сервер его отклонит`,
              `Above ${kzt(MANAGER_REFUND_LIMIT_KZT)}: only an administrator can make this refund, the server will refuse it`,
            )
          : ""}
      </p>
      <Field label={t("Причина", "Reason")} hint={`${reason.length} / ${REASON_MAX}`}>
        {(p) => <Textarea {...p} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      {error && <ErrorNotice error={error} title={t("Возврат не проведён", "The refund was not made")} />}
      <div className={styles.actions}>
        <Button variant="quiet" onClick={onCancel}>{t("Отмена", "Cancel")}</Button>
        <Button type="submit" variant="danger" busy={busy} disabled={overLimit}>{t("Оформить возврат", "Refund")}</Button>
      </div>
    </form>
  );
}
