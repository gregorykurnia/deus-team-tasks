// What Companies shows (guide 6.5, 4.9, 5.6, 5.7): the view held in the address, the list it makes, the words for its
// filters, sort and empty states, and what each cell says. Pure; the screen only draws it. The address holds only the
// view's own params, so ?company= and ?task= pass.
import {
  COMES_BACK,
  COMPANY_GROUP_LABELS,
  COMPANY_GROUPS,
  choicesOf,
  companiesInGroup,
  defaultCompanySort,
  filterCompanies,
  GBA_TRIALS,
  isCompanyParked,
  TEAM_PIC,
  matchesCompanySearch,
  NO_VALUE,
  sortCompanies,
  type CompanyGroup,
  type CompanySortDir,
  type ProductOption,
  type WhereToAct,
} from "./companies";
import { addedOnLabel } from "./companyDates";
import type { PipelineEntry } from "./clientTypes";
import type { ChoiceOption, CompanyField, CompanySettings, OptionColour } from "./companySettings";
import { LEAD_COLUMN_WIDTHS } from "./companySettingsModel";
import { daysBetween, plural, shortDate, todayIso, weekdayDate } from "./dates";
import { GONE_COLD_DAYS } from "./urgency";

export const PAGE_SIZE = 100;

export interface CompanyViewState {
  group: CompanyGroup;
  q: string;
  status: string | null; // an option name, or "-" for no status
  priority: string | null; // the same
  product: string | null; // a product's merged key
  trial: string | null; // a GBA module (N22), or "-" for none
  pic: string | null; // the team's PIC, or "-" for none
  act: WhereToAct | null; // Active only
  parked: boolean; // Active only: the parked companies rather than those in play (N20)
  sort: string | null; // "company" or a field's key; null is the group's default
  dir: CompanySortDir | null;
}

export const DEFAULT_GROUP: CompanyGroup = "active";
export const VIEW_PARAMS = ["group", "q", "status", "priority", "product", "trial", "pic", "act", "view", "sort", "dir"] as const;

const GROUP_SLUGS: Record<CompanyGroup, string> = {
  toApproach: "to-approach",
  active: "active",
  dealDone: "deal-done",
  noOrNotNow: "no-or-not-now",
};
const ACT_SLUGS: Record<WhereToAct, string> = {
  goneCold: "gone-cold",
  followUp: "follow-up",
  highPriority: "high-priority",
  targetClose: "target-close",
};
const fromSlug = <T extends string>(slugs: Record<T, string>, slug: string | null): T | null =>
  (Object.keys(slugs) as T[]).find((k) => slugs[k] === slug) ?? null;

export function parseCompanyView(params: URLSearchParams): CompanyViewState {
  const group = fromSlug(GROUP_SLUGS, params.get("group")) ?? DEFAULT_GROUP;
  const sort = params.get("sort") || null;
  const dir = params.get("dir");
  return {
    group,
    q: params.get("q") ?? "",
    status: params.get("status") || null,
    priority: params.get("priority") || null,
    product: params.get("product") || null,
    trial: params.get("trial") || null,
    pic: params.get("pic") || null,
    act: group === "active" ? fromSlug(ACT_SLUGS, params.get("act")) : null,
    parked: group === "active" && params.get("view") === "parked",
    sort,
    dir: sort && (dir === "asc" || dir === "desc") ? dir : null,
  };
}

// The view as address params, on top of the ones that aren't its own. Defaults stay out of the address.
export function viewParams(state: CompanyViewState, current: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const params = new URLSearchParams(current);
  VIEW_PARAMS.forEach((key) => params.delete(key));
  const put = (key: string, value: string | null | undefined) => value && params.set(key, value);
  if (state.group !== DEFAULT_GROUP) put("group", GROUP_SLUGS[state.group]);
  put("q", state.q);
  put("status", state.status);
  put("priority", state.priority);
  put("product", state.product);
  put("trial", state.trial);
  put("pic", state.pic);
  if (state.group === "active" && state.act) put("act", ACT_SLUGS[state.act]);
  if (state.group === "active" && state.parked) put("view", "parked");
  if (state.sort) {
    put("sort", state.sort);
    put("dir", state.dir ?? naturalDir(state.sort));
  }
  return params;
}

/* ---------- The group's fields ---------- */

// The fields a group has, whether or not its list shows them. Filters and sorts go by these.
export function groupFields(settings: CompanySettings, group: CompanyGroup): CompanyField[] {
  return settings.fields[group];
}

// What the list shows (C2): the fields switched on for the group, in their order.
export function shownFields(settings: CompanySettings, group: CompanyGroup): CompanyField[] {
  return settings.fields[group].filter((f) => f.shown);
}

const hasField = (fields: CompanyField[], key: string) => fields.some((f) => f.key === key);

// Status and Priority filters exist where the group has the field; Product too (guide 6.5). GBA trials, where the list
// shows it (N22): every group has the field, and most keep it hidden.
// PIC, where the list shows it.
export function availableFilters(fields: CompanyField[]): { status: boolean; priority: boolean; product: boolean; trial: boolean; pic: boolean } {
  return {
    status: hasField(fields, "status"),
    priority: hasField(fields, "priority"),
    product: hasField(fields, "product"),
    trial: fields.some((f) => f.key === GBA_TRIALS && f.shown),
    pic: fields.some((f) => f.key === TEAM_PIC && f.shown),
  };
}

/* ---------- Filters ---------- */

// The filters that count in this group: one for a field the group doesn't have is let go (the address may be older).
export function appliedFilters(state: CompanyViewState, fields: CompanyField[]) {
  const has = availableFilters(fields);
  return {
    search: state.q.trim() || undefined,
    status: has.status ? state.status : null,
    priority: has.priority ? state.priority : null,
    productKey: has.product ? state.product : null,
    trial: has.trial ? state.trial : null,
    pic: has.pic ? state.pic : null,
    whereToAct: state.group === "active" ? state.act : null,
  };
}

export function filtersOn(state: CompanyViewState, fields: CompanyField[]): boolean {
  const f = appliedFilters(state, fields);
  return !!(f.search || f.status || f.priority || f.productKey || f.trial || f.pic || f.whereToAct);
}

// Clear filters keeps the group and the sort, and drops the rest.
export function clearedFilters(state: CompanyViewState): CompanyViewState {
  return { ...state, q: "", status: null, priority: null, product: null, trial: null, pic: null, act: null };
}

// Filters that aren't the search: "Clear filters" rather than "Clear search" (guide 6.5).
export function narrowedBeyondSearch(state: CompanyViewState, fields: CompanyField[]): boolean {
  const f = appliedFilters(state, fields);
  return !!(f.status || f.priority || f.productKey || f.trial || f.pic || f.whereToAct);
}

// "-" is a company with no value, and its filter says "None".
export function filterValueLabel(value: string): string {
  return value === NO_VALUE ? "None" : value;
}

/* ---------- Sort ---------- */

function naturalDir(key: string): CompanySortDir {
  return key === "date" || key === "addedAt" ? "desc" : "asc";
}

export interface SortChoice {
  key: string;
  label: string;
}

export const COMES_BACK_LABEL = "Comes back";

// The sort menu: the company's name, then every field the group has, and when parked companies come back.
export function sortChoices(fields: CompanyField[], parked = false): SortChoice[] {
  const choices = [{ key: "company", label: "Company" }, ...fields.map((f) => ({ key: f.key, label: f.label }))];
  return parked ? [...choices, { key: COMES_BACK, label: COMES_BACK_LABEL }] : choices;
}

export function effectiveSort(state: CompanyViewState, fields: CompanyField[]): { key: string; dir: CompanySortDir } {
  if (state.sort && (state.sort === "company" || hasField(fields, state.sort) || (state.parked && state.sort === COMES_BACK))) {
    return { key: state.sort, dir: state.dir ?? naturalDir(state.sort) };
  }
  return defaultCompanySort(state.group, state.parked);
}

// Direction labels are in words (guide 5.6): [ascending, descending].
export function directionLabels(key: string, field: CompanyField | undefined): [string, string] {
  if (key === "company") return ["A to Z", "Z to A"];
  if (key === "date") return ["Longest ago first", "Most recent first"];
  if (key === "addedAt") return ["Oldest first", "Newest first"];
  if (key === "priority") return ["High first", "Low first"];
  if (key === COMES_BACK) return ["Soonest first", "Latest first"];
  switch (field?.type) {
    case "date":
      return ["Earliest first", "Latest first"];
    case "number":
      return ["Smallest first", "Largest first"];
    case "choice":
      return ["In option order", "Reverse order"];
    default:
      return ["A to Z", "Z to A"];
  }
}

export function sortLabel(key: string, fields: CompanyField[]): string {
  if (key === COMES_BACK) return COMES_BACK_LABEL;
  return key === "company" ? "Company" : (fields.find((f) => f.key === key)?.label ?? key);
}

export function sortSummary(sort: { key: string; dir: CompanySortDir }, fields: CompanyField[]): string {
  const dirs = directionLabels(sort.key, fields.find((f) => f.key === sort.key));
  return `${sortLabel(sort.key, fields)}, ${dirs[sort.dir === "asc" ? 0 : 1].toLowerCase()}`;
}

// A column head sorts by its field; pressing the one in use turns the order round (guide 5.6).
export function sortedByHead(state: CompanyViewState, fields: CompanyField[], key: string): CompanyViewState {
  const now = effectiveSort(state, fields);
  const dir: CompanySortDir = now.key === key ? (now.dir === "asc" ? "desc" : "asc") : naturalDir(key);
  return { ...state, sort: key, dir };
}

/* ---------- The list ---------- */

export interface CompanyListing {
  scoped: PipelineEntry[]; // everyone in the group (in Active, those in play or those parked, as the view says)
  sorted: PipelineEntry[]; // narrowed, then in order
  elsewhere: { group: CompanyGroup; count: number }[]; // other groups the search finds something in
}

export function listCompanies(
  companies: PipelineEntry[],
  state: CompanyViewState,
  settings: CompanySettings,
  today: string = todayIso()
): CompanyListing {
  const fields = groupFields(settings, state.group);
  const inGroup = companiesInGroup(companies, state.group);
  const scoped = state.group === "active" ? inGroup.filter((c) => isCompanyParked(c, today) === state.parked) : inGroup;
  const narrowed = filterCompanies(scoped, appliedFilters(state, fields), today);
  const sort = effectiveSort(state, fields);
  const field = fields.find((f) => f.key === sort.key);
  const order = field?.type === "choice" ? settings.options[sort.key]?.map((o) => o.name) : undefined; // priority too
  const sorted = sortCompanies(narrowed, sort.key, sort.dir, { numeric: field?.type === "number", today, order });
  const q = state.q.trim();
  const elsewhere = q
    ? COMPANY_GROUPS.filter((g) => g !== state.group)
        .map((g) => ({ group: g, count: companiesInGroup(companies, g).filter((c) => matchesCompanySearch(c, q)).length }))
        .filter((x) => x.count > 0)
    : [];
  return { scoped, sorted, elsewhere };
}

// The product filter's words: the spelling most companies use, or the key if nobody uses it any more.
export function productLabel(key: string, choices: ProductOption[]): string {
  return choices.find((p) => p.key === key)?.label ?? key;
}

/* ---------- Where to act (guide 4.10, B6) ---------- */

export interface ActCard {
  id: WhereToAct;
  label: string;
  hint: string; // on hover
  icon: "snow" | "hourglass" | "flag" | "clock";
  tone: "red" | "amber" | "violet" | "blue";
}

export const ACT_CARDS: ActCard[] = [
  { id: "goneCold", label: "Gone cold", hint: `No action for ${GONE_COLD_DAYS} days or more`, icon: "snow", tone: "red" },
  { id: "followUp", label: "Waiting on our follow-up", hint: "Status is Follow-up due", icon: "hourglass", tone: "amber" },
  { id: "highPriority", label: "High priority", hint: "Priority is High", icon: "flag", tone: "violet" },
  { id: "targetClose", label: "Target date close or missed", hint: "Within 3 days, or already passed", icon: "clock", tone: "blue" },
];

/* ---------- Group tiles (guide 4.10) ---------- */

export interface GroupLook {
  id: CompanyGroup;
  label: string;
  blurb: string;
  icon: "flag" | "bolt" | "done" | "pause";
  noun: [string, string];
}

export const GROUP_LOOKS: GroupLook[] = [
  { id: "active", label: COMPANY_GROUP_LABELS.active, blurb: "Prospects we’re working", icon: "bolt", noun: ["active prospect", "active prospects"] },
  { id: "dealDone", label: COMPANY_GROUP_LABELS.dealDone, blurb: "Our clients and partners", icon: "done", noun: ["client or partner", "clients and partners"] },
  { id: "noOrNotNow", label: COMPANY_GROUP_LABELS.noOrNotNow, blurb: "On hold or rejected", icon: "pause", noun: ["company on hold or rejected", "companies on hold or rejected"] },
  { id: "toApproach", label: COMPANY_GROUP_LABELS.toApproach, blurb: "Not contacted yet", icon: "flag", noun: ["company to approach", "companies to approach"] },
];

export const lookOf = (group: CompanyGroup): GroupLook => GROUP_LOOKS.find((g) => g.id === group)!;

export function countNoun(group: CompanyGroup, n: number, parked = false): string {
  const [one, many] = parked ? ["parked prospect", "parked prospects"] : lookOf(group).noun;
  return `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
}

/* ---------- Empty states (guide 4.15, 6.5) ---------- */

export type CompanyEmpty = "nothingYet" | "groupEmpty" | "nothingMatches";

export function emptyCase(scopedCount: number, totalCount: number): CompanyEmpty {
  if (totalCount === 0) return "nothingYet";
  return scopedCount === 0 ? "groupEmpty" : "nothingMatches";
}

export const GROUP_EMPTY_COPY: Record<CompanyGroup, [string, string]> = {
  toApproach: ["Nothing to approach", "Companies you plan to contact go here, with a planned outreach date, so the backlog of leads is in one place."],
  active: ["No active prospects", "Companies you’re working with go here. Move one in from To approach once you’ve made contact."],
  dealDone: ["No deals done yet", "When a deal is done, the company moves here and its tasks count as client work."],
  noOrNotNow: ["Nobody has said no or not now", "Companies that say no or not now go here with the reason, so the team can learn from it and revisit later."],
};

// Active's two views when one is empty (N20): nothing parked, or everyone is.
export const PARKED_EMPTY_COPY: [string, string] = [
  "Nothing parked",
  "Park an active prospect from its ⋯ menu or its record when it can wait. It leaves Where to act and never shows as gone cold until it comes back.",
];
export function allParkedCopy(parked: number): [string, string] {
  return ["Nothing in play", `${parked === 1 ? "The only active prospect is" : `All ${parked.toLocaleString("en-GB")} active prospects are`} parked.`];
}

// What Search looks at in this group, for the nothing-matches line.
export function searchedWords(group: CompanyGroup): string {
  const base = "the name, contact person, source and products";
  if (group === "toApproach") return `${base}, industry and notes`;
  if (group === "noOrNotNow") return `${base}, and the reason`;
  return base;
}

/* ---------- Cells (guide 4.9) ---------- */

export type CellTone = "plain" | "amber" | "red";

export type Cell =
  | { kind: "empty" }
  | { kind: "choice"; label: string; colour: OptionColour }
  | { kind: "choices"; label: string; items: { label: string; colour: OptionColour }[] } // label: all of them, in words
  // pill: a target date or planned outreach. label says it all ("Sat 17 Oct · Missed by 3 days"); the pill shows date and
  // the word goes under it (N31).
  | { kind: "date"; label: string; tone: CellTone; title: string; pill: boolean; date?: string; word?: string }
  | { kind: "number"; label: string }
  | { kind: "person"; label: string } // a team member: their avatar and name
  | { kind: "stamp"; label: string; title: string }
  | { kind: "text"; label: string };

function fullDate(iso: string): string {
  return shortDate(iso, "0000-01-01"); // always with the year
}

// The last action in words: "Today", "Yesterday", "12 days ago". Amber from 7 days and red from 14 in Active and Deal done,
// but never on a parked company.
function lastActionCell(iso: string, group: CompanyGroup, today: string, calm: boolean): Cell {
  const n = daysBetween(iso, today);
  const label = n === 0 ? "Today" : n === 1 ? "Yesterday" : n < 0 ? shortDate(iso, today) : `${n.toLocaleString("en-GB")} days ago`;
  const warm = !calm && (group === "active" || group === "dealDone");
  const tone: CellTone = warm && n >= GONE_COLD_DAYS ? "red" : warm && n >= 7 ? "amber" : "plain";
  return { kind: "date", label, tone, title: `Last action ${fullDate(iso)}${tone === "red" ? ". Gone cold" : ""}`, pill: false };
}

// A target date or planned outreach by its date, with the tones of a task's deadline and its words only when it's close or
// missed (owner, 2026-11-12, N31): "Thu 19 Nov", "Sat 14 Nov" (amber within 3 days), "Thu 12 Nov · Tomorrow",
// "Sat 17 Oct · Missed by 3 days" (red). A missed planned outreach is amber, "2 days overdue". Another year's date is
// "25 Dec 2027". A parked company's stays plain.
function pillCell(iso: string, outreach: boolean, today: string, calm: boolean): Cell {
  const n = daysBetween(today, iso);
  const date = iso.slice(0, 4) === today.slice(0, 4) ? weekdayDate(iso, today) : shortDate(iso, today);
  let word: string | undefined;
  let tone: CellTone = n <= 3 ? "amber" : "plain";
  if (n < 0) {
    word = outreach ? `${plural(-n, "day")} overdue` : `Missed by ${plural(-n, "day")}`;
    tone = outreach ? "amber" : "red";
  } else if (n === 0) word = "Today";
  else if (n === 1) word = "Tomorrow";
  const title = `${outreach ? "Planned outreach" : "Target date"} ${fullDate(iso)}`;
  return { kind: "date", label: word ? `${date} · ${word}` : date, tone: calm ? "plain" : tone, title, pill: true, date, word };
}

export function optionOf(settings: CompanySettings, key: string, name: string): ChoiceOption | undefined {
  return settings.options[key]?.find((o) => o.name === name);
}

export function cellOf(c: PipelineEntry, field: CompanyField, group: CompanyGroup, settings: CompanySettings, today: string = todayIso()): Cell {
  const v = c[field.key];
  if (v === undefined || v === null || v === "") return { kind: "empty" };
  const text = String(v);
  if (field.key === "addedBy") return text.trim() ? { kind: "person", label: text.trim() } : { kind: "empty" };
  if (field.key === "addedAt") {
    const label = addedOnLabel(v, today);
    return label ? { kind: "stamp", label, title: `${addedOnLabel(v, "")} (Jakarta time)` } : { kind: "empty" };
  }
  switch (field.type) {
    case "choice":
      // A value that isn't one of the options any more still shows, in grey.
      return { kind: "choice", label: text, colour: optionOf(settings, field.key, text)?.colour ?? "slate" };
    case "choices": {
      const items = choicesOf(text).map((name) => ({ label: name, colour: optionOf(settings, field.key, name)?.colour ?? ("slate" as const) }));
      return items.length ? { kind: "choices", label: items.map((i) => i.label).join(", "), items } : { kind: "empty" };
    }
    case "date":
      if (field.key === "date") return lastActionCell(text, group, today, isCompanyParked(c, today));
      if (field.key === "target" || field.key === "reach") return pillCell(text, field.key === "reach", today, isCompanyParked(c, today));
      return { kind: "date", label: fullDate(text), tone: "plain", title: fullDate(text), pill: false };
    case "person":
      return { kind: "person", label: text };
    case "number": {
      const n = parseFloat(text);
      return { kind: "number", label: isNaN(n) ? text : n.toLocaleString("en-GB") };
    }
    default:
      return { kind: "text", label: text };
  }
}

// What a cell says in words, for its label: "Status: To Follow Up".
export function cellWords(cell: Cell): string {
  return cell.kind === "empty" ? "empty" : cell.label;
}

// The line under a company's name: the industry in To approach, the contact person elsewhere.
export function subline(c: PipelineEntry, group: CompanyGroup): string {
  return ((group === "toApproach" ? c.industry : c.pic) ?? "").toString().trim();
}

/* ---------- The grid (guide 4.9, 5.14) ---------- */

const COLUMN_WIDTH: Record<CompanyField["type"], { css: string; min: number }> = {
  choice: { css: "150px", min: 150 },
  choices: { css: "minmax(200px, 1.2fr)", min: 200 }, // its chips wrap
  date: { css: "150px", min: 150 },
  text: { css: "minmax(150px, 1fr)", min: 150 },
  long: { css: "minmax(220px, 1.6fr)", min: 220 },
  number: { css: "120px", min: 120 },
  person: { css: "150px", min: 150 },
  addedBy: { css: "76px", min: 76 },
  addedAt: { css: "132px", min: 132 },
};

function fixedWidth(min: number) {
  return { css: `${min}px`, min };
}

// Company and Qualified stay pinned in To approach. Comes back only appears on parked companies.
export function gridOf(fields: CompanyField[], comesBack = false, leads = false): { columns: string; minWidth: number } {
  const company = leads ? fixedWidth(LEAD_COLUMN_WIDTHS.company) : { css: "minmax(230px, 1.5fr)", min: 230 };
  const widths = [
    ...(leads ? [fixedWidth(LEAD_COLUMN_WIDTHS.qualified)] : []),
    ...fields.map((f) => {
      const width = leads && LEAD_COLUMN_WIDTHS[f.key];
      return width ? fixedWidth(width) : COLUMN_WIDTH[f.type];
    }),
    ...(comesBack ? [COLUMN_WIDTH.date] : []),
  ];
  return {
    columns: [company.css, ...widths.map((w) => w.css), "40px"].join(" "),
    minWidth: company.min + widths.reduce((n, w) => n + w.min, 0) + 40 + 14 * (widths.length + 1) + 28,
  };
}
