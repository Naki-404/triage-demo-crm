import { useId, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { createContract, planInstallments } from "../../../api/commerce";
import type { Contract, Course, Enrollment } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Money, Select } from "../../../ui";
import styles from "../clients.module.css";
import { PAYMENT_PLANS, isPaymentPlan, issueFor, paymentPlanLabel, pickedTotal, suggestContractNumber, type PaymentPlan } from "../labels";

/** Result of the two-step create: the contract, and the installment error if only the second step failed. */
export type ContractCreated = { contract: Contract; planError: ApiError | null };

type Props = {
  open: boolean;
  clientId: number;
  /** Enrollments without a contract. */
  unbilled: readonly Enrollment[];
  courseById: ReadonlyMap<number, Course>;
  onClose: () => void;
  onCreated: (result: ContractCreated) => void;
};

/** POST /api/contracts, then POST /contracts/{id}/installments for 3 / 6 / 12 months (AM). */
export function ContractCreateDialog({ open, clientId, unbilled, courseById, onClose, onCreated }: Props) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t("Новый договор", "New contract")} size="lg">
      <ContractForm clientId={clientId} unbilled={unbilled} courseById={courseById} onCancel={onClose} onCreated={onCreated} />
    </Dialog>
  );
}

function ContractForm({ clientId, unbilled, courseById, onCancel, onCreated }: Omit<Props, "open" | "onClose"> & { onCancel: () => void }) {
  const { lang } = useSession();
  const t = useT();
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => new Set(unbilled.map((e) => e.id)));
  const [number, setNumber] = useState(() => suggestContractNumber(clientId));
  const [plan, setPlan] = useState<PaymentPlan>(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const pickErrorId = useId();
  const total = pickedTotal(unbilled, picked);
  const numberError =
    submitted && number.trim().length < 3 ? t("Не короче 3 символов", "At least 3 characters") : issueFor(error, "number");
  const pickError = submitted && picked.size === 0 ? t("Отметьте хотя бы один курс", "Pick at least one course") : undefined;

  function toggle(id: number, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (picked.size === 0 || number.trim().length < 3) return;
    setPending(true);
    setError(null);
    let contract: Contract;
    try {
      contract = await createContract({ client_id: clientId, number: number.trim(), enrollment_ids: unbilled.filter((en) => picked.has(en.id)).map((en) => en.id) });
    } catch (err) {
      setError(toApiError(err));
      setPending(false);
      return;
    }
    let planError: ApiError | null = null;
    if (plan !== 0) {
      try {
        await planInstallments(contract.id, { months: plan });
      } catch (err) {
        planError = toApiError(err);
      }
    }
    setPending(false);
    onCreated({ contract, planError });
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <fieldset className={styles.fieldset} disabled={pending} aria-describedby={pickError ? pickErrorId : undefined}>
        <legend className={styles.legend}>{t("Курсы без договора", "Courses not billed yet")}</legend>
        {unbilled.map((en) => {
          const course = courseById.get(en.course_id);
          return (
            <label key={en.id} className={styles.choice}>
              <input type="checkbox" checked={picked.has(en.id)} onChange={(ev) => toggle(en.id, ev.target.checked)} />
              <span className={styles.choiceLabel}>
                {course ? course.title : `#${en.course_id}`}
                {en.discount_pct > 0 && <span className={styles.muted}> · −{en.discount_pct} %</span>}
              </span>
              <Money value={en.price_kzt} />
            </label>
          );
        })}
        {pickError && (
          <p id={pickErrorId} className={styles.panelNote} role="alert">
            {pickError}
          </p>
        )}
      </fieldset>

      <div className={styles.formRow}>
        <Field label={t("Номер договора", "Contract number")} required error={numberError}>
          {(p) => <Input {...p} value={number} minLength={3} maxLength={64} className={styles.mono} disabled={pending} onChange={(e) => setNumber(e.target.value)} />}
        </Field>
        <Field label={t("Оплата", "Payment plan")}>
          {(p) => (
            <Select
              {...p}
              value={plan}
              disabled={pending}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (isPaymentPlan(v)) setPlan(v);
              }}
            >
              {PAYMENT_PLANS.map((m) => (
                <option key={m} value={m}>
                  {paymentPlanLabel(m, lang)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      <div className={styles.total}>
        <span className={styles.totalLabel}>{t("Итого по договору", "Contract total")}</span>
        <span className={styles.totalFigure}>
          <Money value={total} emphasis />
          {plan !== 0 && total > 0 && (
            <span className={styles.perMonth}>
              <Money value={total / plan} /> {t("в месяц", "a month")}
            </span>
          )}
        </span>
      </div>

      {error && <ErrorNotice error={error} title={t("Договор не создан", "The contract was not created")} />}
      <div className={styles.formActions}>
        <Button onClick={onCancel} disabled={pending}>
          {t("Отмена", "Cancel")}
        </Button>
        <Button type="submit" variant="primary" busy={pending}>
          {t("Оформить договор", "Create contract")}
        </Button>
      </div>
    </form>
  );
}
