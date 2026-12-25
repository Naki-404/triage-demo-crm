import { describe, expect, it } from "vitest";
import type { Group, Lesson } from "../../api/types";
import {
  addDays, byDay, freeSeats, groupDraft, groupPatchBody, isDay, lessonDraft, lessonPatchBody, mondayOf, refusalText, seriesBody, seriesSpan,
  splitLessons, todayAlmaty, validateGroup, validateLesson, weekdayOf, weekDays, weekFrom, weekTitle,
} from "./schedule";

const lesson = (patch: Partial<Lesson> = {}): Lesson => ({
  id: 1, group_id: 1, group_name: "PY-1", course_id: 1, course_title: "Python", teacher: "Асель", room: "201", date: "2026-12-28",
  start: "19:00", end: "20:30", starts_at: "2026-12-28T14:00:00", duration_min: 90, topic: null, cancelled: false, ...patch,
});
const group: Group = {
  id: 1, name: "PY-1", course_id: 1, course_code: "PY", course_title: "Python", teacher: "Асель", room: "201", capacity: 12, is_active: true,
  members_count: 5, lessons_total: 0, lessons_left: 0, next_lesson_at: null,
};

describe("weeks", () => {
  it("starts a week on Monday and crosses the year", () => {
    expect(mondayOf("2027-01-03")).toBe("2026-12-28");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
    expect(weekDays("2026-12-28")[6]).toBe("2027-01-03");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(weekdayOf("2027-01-03")).toBe(6);
  });
  it("reads today in Almaty, not in UTC", () => {
    expect(todayAlmaty(Date.parse("2026-12-25T18:59:00Z"))).toBe("2026-12-25");
    expect(todayAlmaty(Date.parse("2026-12-25T19:00:00Z"))).toBe("2026-12-26");
  });
  it("ignores a broken week in the address", () => {
    for (const bad of [null, "", "abc", "2026-02-31", "0001-01-01", "2026-1-1"]) expect(weekFrom(bad, "2026-12-25")).toBe("2026-12-21");
    expect(weekFrom("2026-12-31", "2026-12-25")).toBe("2026-12-28");
    expect(isDay("2026-13-01")).toBe(false);
  });
  it("names the week", () => {
    expect(weekTitle("2026-12-21", "ru")).toBe("21 – 27 декабря 2026");
    expect(weekTitle("2026-12-28", "ru")).toBe("28 декабря – 3 января 2027");
  });
});

describe("lessons", () => {
  it("groups by the Almaty date", () => {
    const map = byDay([lesson(), lesson({ id: 2 }), lesson({ id: 3, date: "2026-12-30" })]);
    expect(map.get("2026-12-28")?.map((x) => x.id)).toEqual([1, 2]);
    expect(map.get("2026-12-29")).toBeUndefined();
  });
  it("splits at now, soonest and latest first", () => {
    const list = [1, 2, 3, 4].map((id) => lesson({ id, starts_at: `2026-12-2${id}T14:00:00` }));
    const { ahead, past } = splitLessons(list, Date.parse("2026-12-22T15:00:00Z"));
    expect(ahead.map((x) => x.id)).toEqual([3, 4]);
    expect(past.map((x) => x.id)).toEqual([2, 1]);
  });
});

describe("lesson form", () => {
  const draft = { ...lessonDraft(null, "2026-12-25"), weekdays: [2, 0], count: "3" };
  it("starts from today's weekday", () => expect(lessonDraft(null, "2026-12-25").weekdays).toEqual([4]));
  it("describes the series and its last date", () => {
    expect(seriesBody(draft)).toEqual({ first_date: "2026-12-25", start: "19:00", duration_min: 90, topic: null, count: 3, weekdays: [0, 2] });
    expect(seriesSpan(draft)).toEqual({ first: "2026-12-28", last: "2027-01-04" });
  });
  it("sends a single lesson on its own date", () => {
    expect(seriesBody({ ...draft, count: "1" }).weekdays).toEqual([]);
    expect(seriesSpan({ ...draft, count: "1" })).toEqual({ first: "2026-12-25", last: "2026-12-25" });
  });
  it("finds what is missing", () => {
    expect(Object.keys(validateLesson({ ...draft, date: "", start: "25:00", duration: "5", count: "0" }))).toEqual(["date", "start", "duration", "count"]);
    expect(validateLesson({ ...draft, weekdays: [] }).weekdays).toBeDefined();
    expect(seriesSpan({ ...draft, weekdays: [] })).toBeNull();
  });
  it("patches only what changed", () => {
    expect(lessonPatchBody(lesson(), lessonDraft(lesson(), "2026-12-25"))).toEqual({});
    expect(lessonPatchBody(lesson({ topic: "Циклы" }), { ...lessonDraft(lesson(), "2026-12-25"), start: "18:00" })).toEqual({ start: "18:00", topic: null });
  });
});

describe("group form", () => {
  it("patches only what changed and clears the room", () => {
    expect(groupPatchBody(group, groupDraft(group))).toEqual({});
    expect(groupPatchBody(group, { ...groupDraft(group), room: " ", capacity: "14" })).toEqual({ room: null, capacity: 14 });
  });
  it("keeps the seats already taken", () => {
    expect(validateGroup({ ...groupDraft(group), capacity: "4" }, 5).capacity).toBeDefined();
    expect(validateGroup(groupDraft(group), 5)).toEqual({});
    expect(Object.keys(validateGroup(groupDraft(null)))).toEqual(["courseId", "name", "teacher"]);
  });
  it("never counts negative seats", () => expect(freeSeats({ capacity: 3, members_count: 5 })).toBe(0));
});

describe("refusals", () => {
  it("says in Russian who is busy and when", () => {
    expect(refusalText("The teacher is busy on 28.12.2026 19:00: group PY-101/1", "ru")).toBe("Преподаватель занят 28.12.2026 в 19:00: группа PY-101/1");
    expect(refusalText("The room is taken on 28.12.2026 19:00: group A B", "ru")).toBe("Кабинет занят 28.12.2026 в 19:00: группа A B");
  });
  it("keeps an unknown text", () => expect(refusalText("Not found", "ru")).toBe("Not found"));
});
