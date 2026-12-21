/** Built-in strings of the ui/ primitives in both languages; App feeds the language through UiLangContext. */
import { createContext, useContext } from "react";

export type UiLang = "ru" | "en";

export const UiLangContext = createContext<UiLang>("ru");

const RU = {
  loading: "Загрузка",
  empty: "Записей нет",
  retry: "Повторить",
  error: "Не удалось загрузить",
  requestId: "ID запроса",
  close: "Закрыть",
  dismiss: "Скрыть",
  prev: "Назад",
  next: "Вперёд",
  pager: "Страницы",
  of: "из",
  required: "обязательно",
  sortAsc: "по возрастанию",
  sortDesc: "по убыванию",
  notifications: "Уведомления",
  cancel: "Отмена",
  actionFailed: "Не удалось выполнить",
};

export type UiText = Readonly<Record<keyof typeof RU, string>>;

const EN: UiText = {
  loading: "Loading",
  empty: "Nothing here yet",
  retry: "Retry",
  error: "Could not load",
  requestId: "Request ID",
  close: "Close",
  dismiss: "Dismiss",
  prev: "Previous",
  next: "Next",
  pager: "Pages",
  of: "of",
  required: "required",
  sortAsc: "ascending",
  sortDesc: "descending",
  notifications: "Notifications",
  cancel: "Cancel",
  actionFailed: "Could not complete",
};

const TEXT: Readonly<Record<UiLang, UiText>> = { ru: RU, en: EN };

/** Strings for the current UI language. */
export function useUiText(): UiText {
  return TEXT[useContext(UiLangContext)];
}
