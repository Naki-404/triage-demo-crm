/**
 * Kazakhstan IIN check, the same rules as backend/app/iin.py (validate_iin with both weight sets):
 * 12 digits, a century digit 1..6, a real birth date not in the future, and the check digit.
 * The backend stays authoritative (and a stand fault can make it stricter); this only saves a round trip.
 */
import type { Lang } from "../../lib/format";
import { tr } from "../../lib/format";

export type IinProblem = "format" | "century" | "date" | "future" | "checksum";

export type IinCheck = { readonly ok: true; readonly birthDate: string } | { readonly ok: false; readonly problem: IinProblem };

const W1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const W2 = [3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2] as const;

/** 7th digit: century and sex; 0 and 7..9 are not issued. */
const CENTURY_BY_DIGIT: Readonly<Record<string, number>> = { "1": 1800, "2": 1800, "3": 1900, "4": 1900, "5": 2000, "6": 2000 };

function weighted(digits: readonly number[], weights: readonly number[]): number {
  return digits.reduce((sum, d, i) => sum + d * (weights[i] ?? 0), 0) % 11;
}

/** Check digit for the first 11 digits; null when neither weight set gives one. */
export function iinCheckDigit(first11: string): number | null {
  const digits = [...first11].map(Number);
  const first = weighted(digits, W1);
  if (first !== 10) return first;
  const second = weighted(digits, W2);
  return second === 10 ? null : second;
}

function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function checkIin(iin: string, today: Date = new Date()): IinCheck {
  if (!/^\d{12}$/.test(iin)) return { ok: false, problem: "format" };
  const century = CENTURY_BY_DIGIT[iin.charAt(6)];
  if (century === undefined) return { ok: false, problem: "century" };
  const year = century + Number(iin.slice(0, 2));
  const month = Number(iin.slice(2, 4));
  const day = Number(iin.slice(4, 6));
  const born = new Date(year, month - 1, day);
  if (born.getFullYear() !== year || born.getMonth() !== month - 1 || born.getDate() !== day) return { ok: false, problem: "date" };
  const birthDate = isoDate(born);
  if (birthDate > isoDate(today)) return { ok: false, problem: "future" };
  const expected = iinCheckDigit(iin.slice(0, 11));
  if (expected === null || expected !== Number(iin.charAt(11))) return { ok: false, problem: "checksum" };
  return { ok: true, birthDate };
}

export function iinProblemText(problem: IinProblem, lang: Lang): string {
  switch (problem) {
    case "format":
      return tr(lang, "ИИН состоит из 12 цифр", "An IIN has 12 digits");
    case "century":
      return tr(lang, "7-я цифра ИИН должна быть от 1 до 6", "The 7th digit of an IIN must be 1 to 6");
    case "date":
      return tr(lang, "В ИИН закодирована несуществующая дата рождения", "The IIN encodes a birth date that does not exist");
    case "future":
      return tr(lang, "Дата рождения в ИИН ещё не наступила", "The birth date in the IIN is in the future");
    case "checksum":
      return tr(lang, "Контрольная цифра ИИН не сходится", "The IIN check digit does not match");
  }
}
