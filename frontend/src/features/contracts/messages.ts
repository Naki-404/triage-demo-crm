/** What to tell a person when a money action fails, keeping the status and request id for support. */
import { ApiError } from "../../api/client";
import { MANAGER_REFUND_LIMIT_KZT } from "../../api/types";
import { kzt, tr, type Lang } from "../../lib/format";
import type { AmountProblem } from "./money";

export type MoneyAction = "sign" | "payment" | "refund" | "share";

/** A clear sentence for the known answers of each action; other errors keep the server's detail. */
export function actionErrorText(action: MoneyAction, err: ApiError, lang: Lang): string {
  if (err.status === 0) return tr(lang, "Сервер не ответил. Проверьте соединение и повторите", "The server did not answer. Check the connection and try again");
  if (err.status === 404) return tr(lang, "Договор или платёж не найден или недоступен вам", "The contract or payment was not found or is not yours");
  if (action === "refund") {
    if (err.status === 403)
      return tr(
        lang,
        `Возврат больше ${kzt(MANAGER_REFUND_LIMIT_KZT)} может провести только администратор. Передайте запрос администратору`,
        `Refunds above ${kzt(MANAGER_REFUND_LIMIT_KZT)} need an administrator. Pass the request to an administrator`,
      );
    if (err.status === 409) return tr(lang, "Вернуть можно только оплаченный платёж", "Only a paid payment can be refunded");
    if (err.status === 400) return tr(lang, "Сумма возврата больше суммы платежа", "The refund is larger than the payment");
  }
  if (action === "sign" && err.status === 409) return tr(lang, "Подписать можно только черновик", "Only a draft can be signed");
  if (action === "payment" && err.status === 409)
    return tr(lang, "Оплату можно принять только по активному договору", "Payments are taken on active contracts only");
  if (err.status === 403) return tr(lang, "У вашей роли нет права на это действие", "Your role may not do this");
  return err.detail;
}

/** The same error with the friendly text, so ErrorNotice still shows HTTP status and request id. */
export function friendlyError(action: MoneyAction, err: ApiError, lang: Lang): ApiError {
  return new ApiError(err.status, actionErrorText(action, err, lang), err.requestId, err.issues);
}

export function amountProblemText(problem: AmountProblem, lang: Lang, max?: number): string {
  switch (problem) {
    case "empty":
      return tr(lang, "Укажите сумму", "Enter an amount");
    case "invalid":
      return tr(lang, "Сумма в тенге, например 125 000 или 125 000,50", "An amount in tenge, e.g. 125 000 or 125 000.50");
    case "not_positive":
      return tr(lang, "Сумма должна быть больше нуля", "The amount must be above zero");
    case "above_max":
      return max === undefined
        ? tr(lang, "Сумма слишком велика", "The amount is too large")
        : tr(lang, `Не больше ${kzt(max)}`, `At most ${kzt(max)}`);
  }
}
