/** "Take a payment" at the desk (AM): amount and method; the server settles the earliest installments it covers. */
import { useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { takePayment } from "../../../api/reports";
import type { ContractDetail, PaymentMethod } from "../../../api/types";
import { useT } from "../../../app/session";
import { kzt, tr, type Lang } from "../../../lib/format";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Select } from "../../../ui";
import { isPaymentMethod, PAYMENT_METHODS } from "../labels";
import { amountProblemText, friendlyError } from "../messages";
import { outstanding, parseAmount, suggestedPayment, type AmountProblem } from "../money";
import styles from "./dialogs.module.css";

type Props = { open: boolean; onClose: () => void; contract: ContractDetail; lang: Lang; onPaid: (next: ContractDetail) => void };

export function PaymentDialog({ open, onClose, contract, lang, onPaid }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={tr(lang, "Принять оплату", "Take a payment")}
      description={`${tr(lang, "Договор", "Contract")} ${contract.number} · ${contract.client_name}`}>
      {/* the form mounts on open, so every opening starts from fresh values */}
      <PaymentForm contract={contract} lang={lang} onCancel={onClose} onPaid={onPaid} />
    </Dialog>
  );
}

function PaymentForm({ contract, lang, onCancel, onPaid }: { contract: ContractDetail; lang: Lang; onCancel: () => void; onPaid: (next: ContractDetail) => void }) {
  const t = useT();
  const rest = outstanding(contract);
  const [amount, setAmount] = useState(() => String(suggestedPayment(contract)));
  const [method, setMethod] = useState<PaymentMethod>("kaspi");
  const [problem, setProblem] = useState<AmountProblem | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const check = parseAmount(amount, rest);
    if (!check.ok) {
      setProblem(check.problem);
      amountRef.current?.focus();
      return;
    }
    setProblem(null);
    setError(null);
    setBusy(true);
    try {
      onPaid(await takePayment(contract.id, { amount_kzt: check.value, method }));
    } catch (err) {
      setError(friendlyError("payment", toApiError(err), lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <dl className={styles.facts}>
        <div>
          <dt>{t("Остаток по договору", "Left to pay")}</dt>
          <dd className="q-num">{kzt(rest)}</dd>
        </div>
      </dl>
      <Field label={t("Сумма, ₸", "Amount, ₸")} required error={problem ? amountProblemText(problem, lang, rest) : undefined}
        hint={t("Предложена сумма ближайшего взноса", "The next installment is filled in")}>
        {(p) => <Input {...p} ref={amountRef} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <Field label={t("Способ оплаты", "Method")}>
        {(p) => (
          <Select {...p} value={method} onChange={(e) => isPaymentMethod(e.target.value) && setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.id} value={m.id}>{t(m.ru, m.en)}</option>
            ))}
          </Select>
        )}
      </Field>
      {error && <ErrorNotice error={error} title={t("Оплата не проведена", "The payment was not recorded")} />}
      <div className={styles.actions}>
        <Button variant="quiet" onClick={onCancel}>{t("Отмена", "Cancel")}</Button>
        <Button type="submit" variant="primary" busy={busy}>{t("Провести оплату", "Record the payment")}</Button>
      </div>
    </form>
  );
}
