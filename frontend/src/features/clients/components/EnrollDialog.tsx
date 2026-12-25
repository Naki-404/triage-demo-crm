import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { enroll, listPackages } from "../../../api/commerce";
import type { Course, Enrollment } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { kzt } from "../../../lib/format";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, DataState, Dialog, ErrorNotice, Field, Input, Select } from "../../../ui";
import styles from "../clients.module.css";
import { issueFor } from "../labels";

type Props = {
  open: boolean;
  clientId: number;
  courses: readonly Course[];
  onClose: () => void;
  onEnrolled: (rows: Enrollment[]) => void;
};

/** POST /api/enrollments (AM): one course, or a package (several enrollments). */
export function EnrollDialog({ open, clientId, courses, onClose, onEnrolled }: Props) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t("Запись на курс", "Enroll in a course")}>
      <EnrollForm clientId={clientId} courses={courses} onCancel={onClose} onEnrolled={onEnrolled} />
    </Dialog>
  );
}

type Mode = "course" | "package";

function EnrollForm({ clientId, courses, onCancel, onEnrolled }: { clientId: number; courses: readonly Course[]; onCancel: () => void; onEnrolled: (rows: Enrollment[]) => void }) {
  const { user } = useSession();
  const t = useT();
  const [mode, setMode] = useState<Mode>("course");
  const [itemId, setItemId] = useState("");
  const [discount, setDiscount] = useState("0");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // Packages are asked for only when the user switches to them.
  const packages = useResource((signal) => listPackages({ signal }), [], mode === "package");

  const activeCourses = courses.filter((c) => c.is_active);
  const discountNum = Number(discount);
  const discountValid = /^\d{1,3}$/.test(discount) && discountNum >= 0 && discountNum <= 100;
  const pickError = submitted && !itemId ? (mode === "course" ? t("Выберите курс", "Choose a course") : t("Выберите пакет", "Choose a package")) : undefined;
  const discountError = !discountValid ? t("Целое число от 0 до 100", "A whole number from 0 to 100") : issueFor(error, "discount_pct");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!itemId || !discountValid) return;
    setPending(true);
    setError(null);
    try {
      const id = Number(itemId);
      const rows = await enroll({
        client_id: clientId,
        course_id: mode === "course" ? id : null,
        package_id: mode === "package" ? id : null,
        discount_pct: discountNum,
      });
      onEnrolled(rows);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <fieldset className={styles.fieldset} disabled={pending}>
        <legend className={styles.legend}>{t("Что записываем", "What to enroll in")}</legend>
        <div className={styles.segmented}>
          {(["course", "package"] as const).map((m) => (
            <label key={m} className={styles.choice}>
              <input
                type="radio"
                name="enroll-mode"
                value={m}
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  setItemId("");
                }}
              />
              <span className={styles.choiceLabel}>{m === "course" ? t("Курс", "Course") : t("Пакет курсов", "Course package")}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {mode === "course" ? (
        <Field label={t("Курс", "Course")} required error={pickError}>
          {(p) => (
            <Select {...p} value={itemId} disabled={pending} onChange={(e) => setItemId(e.target.value)}>
              <option value="">{t("Выберите курс", "Choose a course")}</option>
              {activeCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {kzt(c.price_kzt)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <DataState resource={packages} isEmpty={(list) => list.every((p) => !p.is_active)} empty={t("Активных пакетов нет", "No active packages")}>
          {(list) => (
            <Field label={t("Пакет", "Package")} required error={pickError}>
              {(p) => (
                <Select {...p} value={itemId} disabled={pending} onChange={(e) => setItemId(e.target.value)}>
                  <option value="">{t("Выберите пакет", "Choose a package")}</option>
                  {list
                    .filter((pkg) => pkg.is_active)
                    .map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.title} · {kzt(pkg.price_kzt)} · {t(`${pkg.course_ids.length} курс.`, `${pkg.course_ids.length} courses`)}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          )}
        </DataState>
      )}

      <Field
        label={t("Скидка, %", "Discount, %")}
        error={discountError}
        hint={user ? t(`Ваш предел скидки: ${user.max_discount_pct} %`, `Your discount limit: ${user.max_discount_pct} %`) : undefined}
      >
        {(p) => <Input {...p} type="number" inputMode="numeric" min={0} max={100} step={1} value={discount} disabled={pending} className={styles.mono} onChange={(e) => setDiscount(e.target.value)} />}
      </Field>

      {error && <ErrorNotice error={error} title={t("Запись не создана", "The enrollment was not created")} />}
      <div className={styles.formActions}>
        <Button onClick={onCancel} disabled={pending}>
          {t("Отмена", "Cancel")}
        </Button>
        <Button type="submit" variant="primary" busy={pending}>
          {t("Записать", "Enroll")}
        </Button>
      </div>
    </form>
  );
}
