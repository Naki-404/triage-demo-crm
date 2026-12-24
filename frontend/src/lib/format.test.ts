import { describe, expect, it } from "vitest";
import { daysSince, daysWord, isLang, kzt, maskIin, monthLabel, num, overdueText, parseDate, pct, phone, shortDate, toNumber, tr } from "./format";

/** Intl uses no-break spaces for grouping; compare with plain spaces. */
const plain = (s: string) => s.replace(/\s/g, " ");

describe("tr / isLang", () => {
  it("picks the language", () => {
    expect(tr("ru", "Клиенты", "Clients")).toBe("Клиенты");
    expect(tr("en", "Клиенты", "Clients")).toBe("Clients");
  });
  it("accepts only ru and en", () => {
    expect(isLang("ru")).toBe(true);
    expect(isLang("kk")).toBe(false);
    expect(isLang(null)).toBe(false);
  });
});

describe("money", () => {
  it("formats whole tenge with grouping and the tenge sign", () => {
    expect(plain(kzt("1250000.00"))).toBe("1 250 000 ₸");
    expect(plain(kzt(0))).toBe("0 ₸");
    expect(plain(kzt(null))).toBe("0 ₸");
  });
  it("treats garbage as zero", () => {
    expect(toNumber("abc")).toBe(0);
    expect(plain(num("98765"))).toBe("98 765");
  });
  it("formats percentages and a dash for no value", () => {
    expect(pct(12.5, "en")).toBe("12.5 %");
    expect(pct(null)).toBe("—");
  });
});

describe("dates", () => {
  it("reads a server date-time without a zone as UTC and keeps an explicit zone", () => {
    expect(parseDate("2026-12-20T10:57:00.123456")?.toISOString()).toBe("2026-12-20T10:57:00.123Z");
    expect(parseDate("2026-12-20 10:57:00")?.toISOString()).toBe("2026-12-20T10:57:00.000Z");
    expect(parseDate("2026-12-20T10:57:00+05:00")?.toISOString()).toBe("2026-12-20T05:57:00.000Z");
  });
  it("reads YYYY-MM-DD as a local calendar date", () => {
    const d = parseDate("2026-12-18");
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(11);
    expect(d?.getDate()).toBe(18);
  });
  it("prints a dash for empty values and the raw text for garbage", () => {
    expect(shortDate(null)).toBe("—");
    expect(shortDate("soon")).toBe("soon");
    expect(shortDate("2026-12-18")).toBe("18.12.2026");
  });
  it("labels months", () => {
    expect(monthLabel("2026-01", "en")).toBe("Jan");
    expect(monthLabel("bad", "en")).toBe("bad");
  });
  it("counts days since a date", () => {
    expect(daysSince("2026-12-08", new Date(2026, 11, 18))).toBe(10);
    expect(daysSince("2026-12-20", new Date(2026, 11, 18))).toBe(-2);
    expect(daysSince(undefined)).toBeNull();
  });
});

describe("Russian plurals", () => {
  it.each([
    [1, "1 день"],
    [2, "2 дня"],
    [5, "5 дней"],
    [11, "11 дней"],
    [21, "21 день"],
    [22, "22 дня"],
    [112, "112 дней"],
  ])("%i -> %s", (n, text) => expect(daysWord(n, "ru")).toBe(text));
  it("uses day/days in English", () => {
    expect(daysWord(1, "en")).toBe("1 day");
    expect(daysWord(3, "en")).toBe("3 days");
  });
});

describe("personal data", () => {
  it("masks the middle of an IIN", () => {
    expect(maskIin("990101300123")).toBe("990101••••23");
    expect(maskIin("")).toBe("—");
  });
  it("formats Kazakh phone numbers", () => {
    expect(phone("87012345678")).toBe("+7 701 234 56 78");
    expect(phone("+7 (701) 234-56-78")).toBe("+7 701 234 56 78");
    expect(phone("12")).toBe("12");
  });
});

describe("overdueText", () => {
  const today = new Date(2026, 11, 22);
  it("counts the days with the right ending", () => {
    expect(overdueText("2026-12-21", "ru", today)).toBe("просрочен 1 день");
    expect(overdueText("2026-12-19", "ru", today)).toBe("просрочен 3 дня");
    expect(overdueText("2026-12-11", "ru", today)).toBe("просрочен 11 дней");
    expect(overdueText("2026-12-21", "en", today)).toBe("overdue 1 day");
  });
  it("stays plain without a past date", () => expect(overdueText(null, "ru", today)).toBe("просрочен"));
});
