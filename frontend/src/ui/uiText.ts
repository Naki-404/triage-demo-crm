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
  show: "Показать",
  hide: "Скрыть",
  showPassword: "Показать пароль",
  hidePassword: "Скрыть пароль",
  capsLock: "Включён Caps Lock",
  copy: "копировать",
  copyAction: "Копировать",
  copied: "Скопировано",
  copyFailed: "не вышло",
  copyByHand: "Не удалось скопировать: выделите текст и нажмите Ctrl+C",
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
  show: "Show",
  hide: "Hide",
  showPassword: "Show password",
  hidePassword: "Hide password",
  capsLock: "Caps Lock is on",
  copy: "copy",
  copyAction: "Copy",
  copied: "Copied",
  copyFailed: "failed",
  copyByHand: "Could not copy: select the text and press Ctrl+C",
};

const TEXT: Readonly<Record<UiLang, UiText>> = { ru: RU, en: EN };

/** Strings for the current UI language. */
export function useUiText(): UiText {
  return TEXT[useContext(UiLangContext)];
}
