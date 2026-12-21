import { describe, expect, it } from "vitest";
import { leadSortParam, LEAD_SORT_COLUMNS } from "../../api/leads";
import { LEAD_STAGES, type Lead } from "../../api/types";
import {
  allowedStages,
  EMPTY_LEAD_DRAFT,
  formatLeadSort,
  groupByStage,
  isIinShape,
  LEAD_BOARD_SIZE,
  LEAD_PAGE_SIZE,
  leadCreateBody,
  leadFiltersToParams,
  leadListQuery,
  leadPatchBody,
  leadSortOptions,
  leadToDraft,
  nameIndex,
  parseLeadFilters,
  parseLeadSort,
  stageLabel,
  stageTone,
  stageShare,
  validateLeadDraft,
} from "./leadModel";

const lead: Lead = {
  id: 7,
  name: "Мадина Сейткали",
  phone: "+77010000000",
  email: null,
  source: "instagram",
  stage: "contacted",
  comment: null,
  course_id: 3,
  owner_id: 2,
  client_id: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-02T10:00:00Z",
};

describe("lead sort stays on the whitelist", () => {
  it("parses a whitelisted column with its direction", () => {
    expect(parseLeadSort("name:desc")).toEqual({ column: "name", direction: "desc" });
    expect(parseLeadSort("stage")).toEqual({ column: "stage", direction: "asc" });
  });

  it("drops anything that is not a whitelisted column", () => {
    for (const bad of ["1=1", "name;drop table leads", "id:desc", "leads.name", "comment:asc", "NAME:asc", " name", ""]) {
      expect(parseLeadSort(bad)).toBeNull();
    }
    expect(parseLeadSort(null)).toBeNull();
  });

  it("never lets a direction other than asc/desc through", () => {
    const sort = parseLeadSort("name:desc, (select 1)");
    expect(sort).toEqual({ column: "name", direction: "asc" });
    expect(leadSortParam(sort)).toBe("name:asc");
  });

  it("offers every whitelisted column in both directions and each option round-trips", () => {
    const options = leadSortOptions("ru");
    expect(options).toHaveLength(LEAD_SORT_COLUMNS.length * 2);
    for (const o of options) expect(formatLeadSort(parseLeadSort(o.value))).toBe(o.value);
    expect(leadSortOptions("en").map((o) => o.value)).toEqual(options.map((o) => o.value));
  });

  it("a smuggled URL sort never reaches the list query", () => {
    const f = parseLeadFilters(new URLSearchParams("sort=created_at%20desc%3B--&q=x"));
    expect(f.sort).toBeNull();
    expect(leadListQuery(f).sort).toBeNull();
  });
});

describe("lead filters in the URL", () => {
  it("parses known values and falls back on unknown ones", () => {
    const f = parseLeadFilters(new URLSearchParams("q=Мад&stage=trial&source=site&sort=name:desc&page=3&view=board"));
    expect(f).toEqual({ q: "Мад", stage: "trial", source: "site", sort: { column: "name", direction: "desc" }, page: 3, view: "board" });
    const bad = parseLeadFilters(new URLSearchParams("stage=hacked&page=-2&view=grid"));
    expect(bad).toEqual({ q: "", stage: null, source: "", sort: null, page: 1, view: "table" });
  });

  it("caps q and source at the backend limits", () => {
    const f = parseLeadFilters(new URLSearchParams({ q: "a".repeat(150), source: "s".repeat(80) }));
    expect(f.q).toHaveLength(100);
    expect(f.source).toHaveLength(64);
  });

  it("round-trips and leaves defaults out", () => {
    const params = new URLSearchParams("q=x&stage=won&sort=source:asc&page=2");
    expect(leadFiltersToParams(parseLeadFilters(params)).toString()).toBe("q=x&stage=won&sort=source%3Aasc&page=2");
    expect(leadFiltersToParams(parseLeadFilters(new URLSearchParams())).toString()).toBe("");
  });

  it("the table pages and filters by stage; the board asks for one large page of every stage", () => {
    const f = parseLeadFilters(new URLSearchParams("stage=offer&page=2&q=a"));
    expect(leadListQuery(f)).toEqual({ q: "a", source: undefined, sort: null, stage: "offer", page: 2, page_size: LEAD_PAGE_SIZE });
    expect(leadListQuery({ ...f, view: "board" })).toEqual({ q: "a", source: undefined, sort: null, page: 1, page_size: LEAD_BOARD_SIZE });
  });
});

describe("stages", () => {
  it("has a label for every stage in both languages", () => {
    for (const s of LEAD_STAGES) {
      expect(stageLabel(s, "ru")).not.toBe(s);
      expect(stageLabel(s, "en")).toBeTruthy();
    }
  });

  it("shows a stage the server added later as is, in a neutral tone", () => {
    expect(stageLabel("nurture", "en")).toBe("nurture");
    expect(stageTone("nurture")).toBe("neutral");
  });

  it("keeps a converted lead in won", () => {
    expect(allowedStages(lead)).toEqual(LEAD_STAGES);
    expect(allowedStages({ client_id: 12 })).toEqual(["won"]);
  });

  it("groups by stage in funnel order with empty columns", () => {
    const groups = groupByStage([lead, { ...lead, id: 8, stage: "won" }, { ...lead, id: 9 }]);
    expect(Object.keys(groups)).toEqual([...LEAD_STAGES]);
    expect(groups.contacted.map((l) => l.id)).toEqual([7, 9]);
    expect(groups.won).toHaveLength(1);
    expect(groups.new).toEqual([]);
  });

  it("scales funnel bars to the largest stage", () => {
    const counts = { new: 10, contacted: 5, trial: 0, offer: 0, won: 2, lost: 0 };
    expect(stageShare(10, counts)).toBe(1);
    expect(stageShare(5, counts)).toBe(0.5);
    expect(stageShare(0, { new: 0, contacted: 0, trial: 0, offer: 0, won: 0, lost: 0 })).toBe(0);
  });
});

describe("lead forms", () => {
  it("requires a name and checks email shape and limits", () => {
    expect(Object.keys(validateLeadDraft(EMPTY_LEAD_DRAFT))).toEqual(["name"]);
    const errors = validateLeadDraft({ ...EMPTY_LEAD_DRAFT, name: "A", email: "nope", source: "x".repeat(65) });
    expect(Object.keys(errors).sort()).toEqual(["email", "source"]);
    expect(validateLeadDraft({ ...EMPTY_LEAD_DRAFT, name: "A", email: "a@b.kz" })).toEqual({});
  });

  it("builds a create body with nulls for blanks and no source when empty", () => {
    expect(leadCreateBody({ ...EMPTY_LEAD_DRAFT, name: "  Руслан ", courseId: "4" })).toEqual({
      name: "Руслан", phone: null, email: null, comment: null, course_id: 4,
    });
    expect(leadCreateBody({ ...EMPTY_LEAD_DRAFT, name: "A", source: " referral " }).source).toBe("referral");
  });

  it("patches only what changed", () => {
    expect(leadPatchBody(lead, leadToDraft(lead))).toEqual({});
    const draft = { ...leadToDraft(lead), phone: "", comment: "перезвонить", courseId: "" };
    expect(leadPatchBody(lead, draft)).toEqual({ phone: null, comment: "перезвонить", course_id: null });
  });

  it("never sends a stage, owner or client from the edit form", () => {
    const body = leadPatchBody(lead, { ...leadToDraft(lead), name: "Новое имя" });
    expect(Object.keys(body)).toEqual(["name"]);
  });

  it("checks the IIN shape", () => {
    expect(isIinShape("990101300123")).toBe(true);
    expect(isIinShape("12345")).toBe(false);
    expect(isIinShape("99010130012a")).toBe(false);
  });

  it("names directory users by full name, else login", () => {
    const names = nameIndex([{ id: 1, username: "admin", full_name: null }, { id: 2, username: "m", full_name: "Айгерим Н" }]);
    expect(names.get(1)).toBe("admin");
    expect(names.get(2)).toBe("Айгерим Н");
  });
});

describe("stand-sensitive rules in this module", () => {
  // source text of every non-test file of leads and tasks, bundled by Vite at test time
  const modules = import.meta.glob(["./**/*.{ts,tsx}", "../tasks/**/*.{ts,tsx}", "!./**/*.test.ts", "!../tasks/**/*.test.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const sources = Object.values(modules);

  it("scans both modules", () => {
    expect(Object.keys(modules)).toEqual(expect.arrayContaining(["./LeadsPage.tsx", "../tasks/TaskPage.tsx"]));
  });

  it("adds no HTML sink and does not read redirect headers", () => {
    for (const src of sources) {
      expect(src).not.toMatch(/dangerouslySetInnerHTML|innerHTML\s*=/);
      expect(src).not.toMatch(/X-Redirect-To/i);
    }
  });

  it("builds no sort string by hand: listLeads gets a parsed LeadSort", () => {
    for (const src of sources) expect(src).not.toMatch(/sort:\s*[`"']/);
  });
});
