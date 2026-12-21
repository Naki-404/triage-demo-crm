/**
 * Pure helpers of the leads screens: stage labels, URL filter parsing, sort options and form bodies.
 * Sorting goes only through LEAD_SORT_COLUMNS from api/leads (the backend puts `sort` into raw SQL),
 * so nothing typed by the user or found in the URL is ever turned into a sort string directly.
 */
import { isLeadSortColumn, LEAD_SORT_COLUMNS, type LeadListQuery, type LeadSort, type LeadSortColumn } from "../../api/leads";
import { LEAD_STAGES, type Lead, type LeadCreate, type LeadPatch, type LeadStage, type User } from "../../api/types";
import { tr, type Lang } from "../../lib/format";
import { rowOf } from "../../lib/labels";
import { pageFrom, positiveInt } from "../../lib/params";
import type { Tone } from "../../ui";

const STAGE_TEXT: Readonly<Record<LeadStage, readonly [string, string, Tone]>> = {
  new: ["Новый", "New", "neutral"],
  contacted: ["Связались", "Contacted", "info"],
  trial: ["Пробное занятие", "Trial lesson", "info"],
  offer: ["Предложение", "Offer", "warn"],
  won: ["Клиент", "Won", "ok"],
  lost: ["Отказ", "Lost", "danger"],
};

export function isLeadStage(value: unknown): value is LeadStage {
  return typeof value === "string" && (LEAD_STAGES as readonly string[]).includes(value);
}

/** Words for a stage; a stage the server added later is shown as is. */
export function stageLabel(stage: string, lang: Lang): string {
  const row = rowOf(STAGE_TEXT, stage);
  return row ? tr(lang, row[0], row[1]) : stage;
}

export function stageTone(stage: string): Tone {
  return rowOf(STAGE_TEXT, stage)?.[2] ?? "neutral";
}

/**
 * Stages a lead may be moved to. A converted lead (client_id set) stays "won": the backend answers
 * 409 for any other stage, so the UI does not offer one.
 */
export function allowedStages(lead: Pick<Lead, "client_id">): readonly LeadStage[] {
  return lead.client_id !== null ? ["won"] : LEAD_STAGES;
}

const SORT_COLUMN_TEXT: Readonly<Record<LeadSortColumn, readonly [string, string]>> = {
  created_at: ["Дата создания", "Created"],
  updated_at: ["Последнее изменение", "Last change"],
  name: ["Имя", "Name"],
  stage: ["Стадия", "Stage"],
  source: ["Источник", "Source"],
};

export function sortColumnLabel(column: LeadSortColumn, lang: Lang): string {
  const row = SORT_COLUMN_TEXT[column];
  return tr(lang, row[0], row[1]);
}

/** "name:desc" -> {name, desc} only for a whitelisted column; anything else is null (server default order). */
export function parseLeadSort(value: string | null | undefined): LeadSort | null {
  if (!value) return null;
  const [column, direction] = value.split(":");
  if (!isLeadSortColumn(column)) return null;
  return { column, direction: direction === "desc" ? "desc" : "asc" };
}

/** The URL and <select> form of a sort; the inverse of parseLeadSort. Empty for the default order. */
export function formatLeadSort(sort: LeadSort | null): string {
  return sort ? `${sort.column}:${sort.direction}` : "";
}

export type SortOption = { value: string; label: string };

/** Every whitelisted column in both directions, for the sort <select>. */
export function leadSortOptions(lang: Lang): SortOption[] {
  return LEAD_SORT_COLUMNS.flatMap((column) => {
    const name = sortColumnLabel(column, lang);
    const text = column === "created_at" || column === "updated_at"
      ? [tr(lang, "сначала старые", "oldest first"), tr(lang, "сначала новые", "newest first")]
      : [tr(lang, "А–Я", "A–Z"), tr(lang, "Я–А", "Z–A")];
    return [
      { value: `${column}:asc`, label: `${name}, ${text[0]}` },
      { value: `${column}:desc`, label: `${name}, ${text[1]}` },
    ];
  });
}

export type LeadView = "table" | "board";

export type LeadFilters = {
  q: string;
  stage: LeadStage | null;
  source: string;
  sort: LeadSort | null;
  page: number;
  view: LeadView;
};

export const LEAD_PAGE_SIZE = 25;
/** The board shows one larger page of leads split into stage columns. */
export const LEAD_BOARD_SIZE = 200;

/** Filters from the URL; unknown or malformed values fall back to defaults. */
export function parseLeadFilters(params: URLSearchParams): LeadFilters {
  const stage = params.get("stage");
  return {
    q: (params.get("q") ?? "").slice(0, 100),
    stage: isLeadStage(stage) ? stage : null,
    source: (params.get("source") ?? "").slice(0, 64),
    sort: parseLeadSort(params.get("sort")),
    page: pageFrom(params),
    view: params.get("view") === "board" ? "board" : "table",
  };
}

/** Filters back to URL params, leaving defaults out so links stay short. */
export function leadFiltersToParams(f: LeadFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.stage) p.set("stage", f.stage);
  if (f.source) p.set("source", f.source);
  if (f.sort) p.set("sort", formatLeadSort(f.sort));
  if (f.page > 1) p.set("page", String(f.page));
  if (f.view === "board") p.set("view", "board");
  return p;
}

/** The list request: the board ignores the stage filter and paging and asks for one large page. */
export function leadListQuery(f: LeadFilters): LeadListQuery {
  const common = { q: f.q || undefined, source: f.source || undefined, sort: f.sort };
  if (f.view === "board") return { ...common, page: 1, page_size: LEAD_BOARD_SIZE };
  return { ...common, stage: f.stage ?? undefined, page: f.page, page_size: LEAD_PAGE_SIZE };
}

/** Leads grouped by stage in funnel order, every stage present. */
export function groupByStage<T extends Pick<Lead, "stage">>(leads: readonly T[]): Record<LeadStage, T[]> {
  const out = Object.fromEntries(LEAD_STAGES.map((s) => [s, [] as T[]])) as Record<LeadStage, T[]>;
  for (const lead of leads) out[lead.stage]?.push(lead);
  return out;
}

/** id -> display name from /api/users/directory (full name, else the login). */
export function nameIndex(users: readonly Pick<User, "id" | "username" | "full_name">[]): ReadonlyMap<number, string> {
  return new Map(users.map((u) => [u.id, u.full_name?.trim() || u.username]));
}

/** Share of a stage in the funnel, 0..1, for the bar width. */
export function stageShare(count: number, counts: Readonly<Record<LeadStage, number>>): number {
  const max = Math.max(0, ...LEAD_STAGES.map((s) => counts[s] ?? 0));
  return max > 0 ? Math.max(0, count) / max : 0;
}

// ------------------------------------------------------------------------------------------------ forms
export type LeadDraft = { name: string; phone: string; email: string; source: string; comment: string; courseId: string };

export const EMPTY_LEAD_DRAFT: LeadDraft = { name: "", phone: "", email: "", source: "", comment: "", courseId: "" };

export function leadToDraft(lead: Lead): LeadDraft {
  return {
    name: lead.name,
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    source: lead.source,
    comment: lead.comment ?? "",
    courseId: lead.course_id === null ? "" : String(lead.course_id),
  };
}

export type DraftErrors<K extends string> = Partial<Record<K, readonly [string, string]>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Client-side checks that mirror the backend schema limits; the server stays authoritative. */
export function validateLeadDraft(d: LeadDraft): DraftErrors<"name" | "email" | "phone" | "source" | "comment"> {
  const errors: DraftErrors<"name" | "email" | "phone" | "source" | "comment"> = {};
  if (!d.name.trim()) errors.name = ["Укажите имя", "Enter a name"];
  else if (d.name.trim().length > 255) errors.name = ["Не длиннее 255 символов", "255 characters at most"];
  if (d.email.trim() && !EMAIL_RE.test(d.email.trim())) errors.email = ["Адрес выглядит неверно", "This address looks wrong"];
  if (d.phone.trim().length > 32) errors.phone = ["Не длиннее 32 символов", "32 characters at most"];
  if (d.source.trim().length > 64) errors.source = ["Не длиннее 64 символов", "64 characters at most"];
  if (d.comment.length > 2000) errors.comment = ["Не длиннее 2000 символов", "2000 characters at most"];
  return errors;
}

function blankToNull(value: string): string | null {
  const v = value.trim();
  return v ? v : null;
}

function courseIdOf(value: string): number | null {
  return positiveInt(value);
}

/** POST /api/leads body; an empty source is left out so the backend default ("site") applies. */
export function leadCreateBody(d: LeadDraft): LeadCreate {
  const body: LeadCreate = {
    name: d.name.trim(),
    phone: blankToNull(d.phone),
    email: blankToNull(d.email),
    comment: blankToNull(d.comment),
    course_id: courseIdOf(d.courseId),
  };
  const source = d.source.trim();
  if (source) body.source = source;
  return body;
}

/** PATCH body with only the fields that changed; an empty object means nothing to save. */
export function leadPatchBody(lead: Lead, d: LeadDraft): LeadPatch {
  const next = leadCreateBody(d);
  const patch: LeadPatch = {};
  if (next.name !== lead.name) patch.name = next.name;
  if ((next.phone ?? null) !== lead.phone) patch.phone = next.phone ?? null;
  if ((next.email ?? null) !== lead.email) patch.email = next.email ?? null;
  if ((next.comment ?? null) !== lead.comment) patch.comment = next.comment ?? null;
  if ((next.course_id ?? null) !== lead.course_id) patch.course_id = next.course_id ?? null;
  if (next.source !== undefined && next.source !== lead.source) patch.source = next.source;
  return patch;
}

/** Kazakhstan IIN: exactly 12 digits (the checksum is verified by the backend). */
export function isIinShape(value: string): boolean {
  return /^\d{12}$/.test(value.trim());
}
