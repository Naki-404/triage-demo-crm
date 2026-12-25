/** Pure timetable rules: weeks, days, form drafts and the words for the server's refusals. Dates are Almaty calendar dates. */
import type { Group, GroupCreate, GroupPatch, Lesson, LessonPatch, LessonSeriesIn } from "../../api/types";
import type { Lang } from "../../lib/format";

const DAY_MS = 86_400_000;
const ALMATY_MS = 5 * 3_600_000; // UTC+5, no daylight saving
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 0 = Monday, as the API counts. */
export const WEEKDAYS: readonly { ru: string; en: string }[] = [
  { ru: "Пн", en: "Mon" }, { ru: "Вт", en: "Tue" }, { ru: "Ср", en: "Wed" }, { ru: "Чт", en: "Thu" },
  { ru: "Пт", en: "Fri" }, { ru: "Сб", en: "Sat" }, { ru: "Вс", en: "Sun" },
];

/** Calendar arithmetic runs on UTC midnights, so the browser's zone cannot shift a day. */
function toMs(day: string): number | null {
  if (!DATE.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  // Date.parse rolls 2026-02-31 over in some engines; the round trip catches it
  return Number.isNaN(ms) || fromMs(ms) !== day ? null : ms;
}

function fromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isDay(value: string): boolean {
  const ms = toMs(value);
  return ms !== null && value >= "2000-01-01" && value <= "2100-12-31";
}

export function todayAlmaty(now: number = Date.now()): string {
  return fromMs(now + ALMATY_MS);
}

export function addDays(day: string, n: number): string {
  return fromMs((toMs(day) ?? 0) + n * DAY_MS);
}

export function weekdayOf(day: string): number {
  return (new Date(toMs(day) ?? 0).getUTCDay() + 6) % 7;
}

export function mondayOf(day: string): string {
  return addDays(day, -weekdayOf(day));
}

/** The Monday of the week in the address bar, or of the current week when it is missing or not a date. */
export function weekFrom(value: string | null, today: string): string {
  return mondayOf(value && isDay(value) ? value : today);
}

export function weekDays(monday: string): string[] {
  return WEEKDAYS.map((_, i) => addDays(monday, i));
}

function intl(day: string, lang: Lang, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-GB", { ...options, timeZone: "UTC" }).format(toMs(day) ?? 0);
}

/** «28 декабря» */
export function dayMonth(day: string, lang: Lang): string {
  return intl(day, lang, { day: "numeric", month: "long" });
}

/** «пн, 28 декабря» */
export function dayTitle(day: string, lang: Lang): string {
  return intl(day, lang, { weekday: "short", day: "numeric", month: "long" });
}

/** «28 декабря – 3 января 2027» */
export function weekTitle(monday: string, lang: Lang): string {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  const first = sameMonth ? String(Number(monday.slice(8))) : dayMonth(monday, lang);
  return `${first} – ${dayMonth(sunday, lang)} ${sunday.slice(0, 4)}`;
}

export function byDay(lessons: readonly Lesson[]): Map<string, Lesson[]> {
  const map = new Map<string, Lesson[]>();
  for (const lesson of lessons) map.set(lesson.date, [...(map.get(lesson.date) ?? []), lesson]);
  return map;
}

/** Splits a group's lessons at `now`: what is still ahead (soonest first) and what has begun (latest first). */
export function splitLessons(lessons: readonly Lesson[], now: number = Date.now()): { ahead: Lesson[]; past: Lesson[] } {
  const ahead: Lesson[] = [];
  const past: Lesson[] = [];
  for (const lesson of lessons) (Date.parse(`${lesson.starts_at}Z`) > now ? ahead : past).push(lesson);
  return { ahead, past: past.reverse() };
}

/** Free seats; never negative. */
export function freeSeats(group: Pick<Group, "capacity" | "members_count">): number {
  return Math.max(0, group.capacity - group.members_count);
}

// ------------------------------------------------------------------------------------------ forms
type Pair = readonly [string, string];

export type GroupDraft = { courseId: string; name: string; teacher: string; room: string; capacity: string };
export type GroupErrors = Partial<Record<keyof GroupDraft, Pair>>;

export function groupDraft(group: Group | null): GroupDraft {
  if (!group) return { courseId: "", name: "", teacher: "", room: "", capacity: "12" };
  return { courseId: String(group.course_id), name: group.name, teacher: group.teacher, room: group.room ?? "", capacity: String(group.capacity) };
}

function wholeIn(raw: string, min: number, max: number): number | null {
  const text = raw.trim();
  if (!/^\d{1,4}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
}

export function validateGroup(d: GroupDraft, taken = 0): GroupErrors {
  const e: GroupErrors = {};
  if (!d.courseId) e.courseId = ["Выберите курс", "Choose a course"];
  if (!d.name.trim() || d.name.trim().length > 64) e.name = ["От 1 до 64 символов", "1 to 64 characters"];
  if (!d.teacher.trim() || d.teacher.trim().length > 255) e.teacher = ["Укажите преподавателя", "Enter the teacher"];
  if (d.room.trim().length > 64) e.room = ["Не длиннее 64 символов", "At most 64 characters"];
  const capacity = wholeIn(d.capacity, 1, 500);
  if (capacity === null) e.capacity = ["Целое число от 1 до 500", "A whole number from 1 to 500"];
  else if (capacity < taken) e.capacity = [`В группе уже ${taken} чел.`, `The group already has ${taken}`];
  return e;
}

export function groupCreateBody(d: GroupDraft): GroupCreate {
  return { course_id: Number(d.courseId), name: d.name.trim(), teacher: d.teacher.trim(), room: d.room.trim() || null, capacity: Number(d.capacity) };
}

export function groupPatchBody(group: Group, d: GroupDraft): GroupPatch {
  const next = groupCreateBody(d);
  const body: GroupPatch = {};
  if (next.name !== group.name) body.name = next.name;
  if (next.teacher !== group.teacher) body.teacher = next.teacher;
  if (next.room !== group.room) body.room = next.room;
  if (next.capacity !== group.capacity) body.capacity = next.capacity;
  return body;
}

export type LessonDraft = { date: string; start: string; duration: string; topic: string; weekdays: number[]; count: string };
export type LessonErrors = Partial<Record<keyof LessonDraft, Pair>>;

/** A new series starts on `today` with that weekday chosen; an existing lesson fills its own values. */
export function lessonDraft(lesson: Lesson | null, today: string): LessonDraft {
  if (lesson) return { date: lesson.date, start: lesson.start, duration: String(lesson.duration_min), topic: lesson.topic ?? "", weekdays: [], count: "1" };
  return { date: today, start: "19:00", duration: "90", topic: "", weekdays: [weekdayOf(today)], count: "8" };
}

export function validateLesson(d: LessonDraft): LessonErrors {
  const e: LessonErrors = {};
  if (!isDay(d.date)) e.date = ["Укажите дату", "Enter a date"];
  if (!TIME.test(d.start)) e.start = ["Укажите время", "Enter a time"];
  if (wholeIn(d.duration, 15, 600) === null) e.duration = ["От 15 до 600 минут", "15 to 600 minutes"];
  if (d.topic.trim().length > 255) e.topic = ["Не длиннее 255 символов", "At most 255 characters"];
  const count = wholeIn(d.count, 1, 100);
  if (count === null) e.count = ["Целое число от 1 до 100", "A whole number from 1 to 100"];
  else if (count > 1 && d.weekdays.length === 0) e.weekdays = ["Выберите дни недели", "Choose the weekdays"];
  return e;
}

export function seriesBody(d: LessonDraft): LessonSeriesIn {
  const count = Number(d.count);
  return {
    first_date: d.date, start: d.start, duration_min: Number(d.duration), topic: d.topic.trim() || null, count,
    weekdays: count === 1 ? [] : [...d.weekdays].sort((a, b) => a - b),
  };
}

export function lessonPatchBody(lesson: Lesson, d: LessonDraft): LessonPatch {
  const body: LessonPatch = {};
  if (d.date !== lesson.date) body.date = d.date;
  if (d.start !== lesson.start) body.start = d.start;
  if (Number(d.duration) !== lesson.duration_min) body.duration_min = Number(d.duration);
  const topic = d.topic.trim() || null;
  if (topic !== lesson.topic) body.topic = topic;
  return body;
}

/** First and last date of the series the form describes, so a person sees where it ends before saving. */
export function seriesSpan(d: LessonDraft): { first: string; last: string } | null {
  if (Object.keys(validateLesson(d)).length) return null;
  const { weekdays, count } = seriesBody(d);
  if (weekdays.length === 0) return { first: d.date, last: d.date };
  let day = d.date;
  let first = "";
  for (let left = count; ; day = addDays(day, 1)) {
    if (!weekdays.includes(weekdayOf(day))) continue;
    first ||= day;
    left -= 1;
    if (left === 0) return { first, last: day };
  }
}

const REFUSALS: readonly [RegExp, (...m: string[]) => string][] = [
  [/^The teacher is busy on (\S+) (\S+): group (.+)$/, (d, h, g) => `Преподаватель занят ${d} в ${h}: группа ${g}`],
  [/^The room is taken on (\S+) (\S+): group (.+)$/, (d, h, g) => `Кабинет занят ${d} в ${h}: группа ${g}`],
  [/^The group already has a lesson on (\S+) (\S+)$/, (d, h) => `У группы уже есть занятие ${d} в ${h}`],
  [/^A group with this name already exists$/, () => "Группа с таким названием уже есть"],
  [/^The group already has more students than that$/, () => "В группе уже больше учеников"],
  [/^The group is closed$/, () => "Группа закрыта"],
  [/^The group is full$/, () => "В группе нет свободных мест"],
  [/^Lessons of the series overlap each other$/, () => "Занятия серии накладываются друг на друга: сократите длительность"],
  [/^The contract of this enrollment is cancelled$/, () => "Договор по этой записи расторгнут"],
  [/^A lesson that has already begun cannot be deleted$/, () => "Начавшееся занятие удалить нельзя, его можно отменить"],
];

/** The server's refusal in Russian when it is one a person can act on; otherwise its own text. */
export function refusalText(detail: string, lang: Lang): string {
  if (lang === "ru") {
    for (const [pattern, say] of REFUSALS) {
      const m = pattern.exec(detail);
      if (m) return say(...m.slice(1));
    }
  }
  return detail;
}
