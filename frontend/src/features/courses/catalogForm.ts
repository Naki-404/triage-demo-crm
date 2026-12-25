/** Drafts of the course and package forms: checks that mirror schemas.py and request bodies with only what changed. */
import type { Course, CourseCreate, CoursePatch, Package, PackageCreate, PackagePatch } from "../../api/types";
import { toNumber } from "../../lib/format";
import { parseAmount } from "../contracts/money";

/** Course-only and package-only fields sit in one draft: the two forms differ by a single field. */
export type CatalogDraft = { code: string; title: string; description: string; price: string; courseIds: number[]; onSale: boolean };
export type CatalogKind = "course" | "package";
export type CatalogField = "code" | "title" | "description" | "price" | "courseIds";
export type CatalogErrors = Partial<Record<CatalogField, readonly [string, string]>>;

export const EMPTY_DRAFT: CatalogDraft = { code: "", title: "", description: "", price: "", courseIds: [], onSale: true };

const CODE = /^[A-Z0-9][A-Z0-9-]{1,31}$/;

export function draftOf(item: Course | Package): CatalogDraft {
  return {
    code: item.code,
    title: item.title,
    description: "description" in item ? (item.description ?? "") : "",
    price: String(toNumber(item.price_kzt)),
    courseIds: "course_ids" in item ? [...item.course_ids] : [],
    onSale: item.is_active,
  };
}

export function validateCatalog(draft: CatalogDraft, kind: CatalogKind, mode: "create" | "edit"): CatalogErrors {
  const errors: CatalogErrors = {};
  if (mode === "create" && !CODE.test(draft.code.trim().toUpperCase())) {
    errors.code = ["2–32 символа: латинские буквы, цифры и дефис", "2–32 characters: latin letters, digits and hyphens"];
  }
  const title = draft.title.trim();
  if (!title) errors.title = ["Укажите название", "Enter a title"];
  else if (title.length > 255) errors.title = ["Не длиннее 255 символов", "At most 255 characters"];
  if (draft.description.trim().length > 2000) errors.description = ["Не длиннее 2000 символов", "At most 2000 characters"];
  if (!parseAmount(draft.price).ok) errors.price = ["Сумма в тенге больше нуля, например 125 000", "An amount in tenge above zero, e.g. 125 000"];
  if (kind === "package" && draft.courseIds.length < 2) errors.courseIds = ["Выберите не меньше двух курсов", "Choose at least two courses"];
  return errors;
}

function priceOf(draft: CatalogDraft): string {
  const check = parseAmount(draft.price);
  return check.ok ? check.value : draft.price;
}

export function courseCreateBody(draft: CatalogDraft): CourseCreate {
  return { code: draft.code.trim().toUpperCase(), title: draft.title.trim(), description: draft.description.trim() || null, price_kzt: priceOf(draft) };
}

export function packageCreateBody(draft: CatalogDraft): PackageCreate {
  return { code: draft.code.trim().toUpperCase(), title: draft.title.trim(), price_kzt: priceOf(draft), course_ids: draft.courseIds };
}

function commonPatch(item: Course | Package, draft: CatalogDraft): { title?: string; price_kzt?: string; is_active?: boolean } {
  const body: { title?: string; price_kzt?: string; is_active?: boolean } = {};
  if (draft.title.trim() !== item.title) body.title = draft.title.trim();
  if (toNumber(priceOf(draft)) !== toNumber(item.price_kzt)) body.price_kzt = priceOf(draft);
  if (draft.onSale !== item.is_active) body.is_active = draft.onSale;
  return body;
}

export function coursePatchBody(course: Course, draft: CatalogDraft): CoursePatch {
  const body: CoursePatch = commonPatch(course, draft);
  const description = draft.description.trim() || null;
  if (description !== (course.description || null)) body.description = description;
  return body;
}

export function packagePatchBody(pkg: Package, draft: CatalogDraft): PackagePatch {
  const body: PackagePatch = commonPatch(pkg, draft);
  const same = draft.courseIds.length === pkg.course_ids.length && draft.courseIds.every((id) => pkg.course_ids.includes(id));
  if (!same) body.course_ids = draft.courseIds;
  return body;
}

/** The refusals a person can act on, in their language; anything else keeps the server's text. */
export function catalogErrorText(detail: string): readonly [string, string] {
  let m = /^The code (\S+) is already taken$/.exec(detail);
  if (m) return [`Код ${m[1]} уже занят`, detail];
  m = /^The course is part of packages on sale: (.+)$/.exec(detail);
  if (m) return [`Курс входит в пакеты, которые сейчас в продаже: ${m[1]}. Сначала уберите его из пакета или снимите пакет с продажи`, detail];
  if (detail === "A package can only contain courses that are on sale") return ["В пакет можно включить только курсы, которые сейчас в продаже", detail];
  return [detail, detail];
}
