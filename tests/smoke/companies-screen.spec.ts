// Companies (task 3.8, guide 6.5, 4.9, 4.10): the four group tiles, where to act on Active, filters, sort, search with
// "found in other groups", the list's empty and loading states, and qualification from To approach.
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { company, isoDay, seedCompanies, settledOnline, stored, storedById } from "./data";
import { seed } from "../support/emulator";
import { addDays, jakartaDateTime, shortDate, weekdayDate } from "../../lib/dates";
import { DEFAULT_COMPANY_SETTINGS } from "../../lib/companySettingsModel";

test.use({ timezoneId: "UTC" });

const tile = (page: Page, name: string) => page.getByRole("group", { name: "Groups of companies" }).getByRole("button", { name: new RegExp(`^${name}\\s*\\d`) }); // the count follows the name: Active isn't Active clients and partners
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Filter, sort and export" });
const filter = (page: Page, name: string | RegExp) => toolbar(page).getByRole("button", { name });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search companies" });
const panel = (page: Page, name: string) => page.getByRole("region", { name });
const rows = (page: Page) => page.getByRole("article");
const row = (page: Page, name: string) => page.getByRole("article", { name });
// The companies listed, in order.
const names = (page: Page) => rows(page).evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
const leadCell = (page: Page, company: string, field: string) => row(page, company).getByRole("button", { name: new RegExp(`^${field}: .*\\. Change$`) });
const leadEditor = (page: Page, field: string) => page.getByRole("dialog", { name: field, exact: true });
const leadText = (page: Page, field: string) => leadEditor(page, field).getByRole("textbox", { name: field, exact: true });
const editToast = (page: Page) => page.locator("[data-toast-stack]");
const clientCreateCommit = /127\.0\.0\.1:8180\/v1\/projects\/deus-client-tracker\/databases\/[^/]+\/documents:commit(?:\?|$)/;

function refuseCompanyCommit(page: Page, message: string) {
  return page.route(clientCreateCommit, (route) => route.fulfill({
    status: 403,
    headers: {
      "Access-Control-Allow-Origin": new URL(page.url()).origin,
      "Access-Control-Allow-Credentials": "true",
    },
    json: { error: { code: 403, status: "PERMISSION_DENIED", message } },
  }));
}

async function seedAll() {
  await seedCompanies([
    company(1, { company: "Pelita Foods", pic: "Rina", status: "To Follow Up", priority: "High", date: isoDay(-20), target: isoDay(-2), product: "Wifi, CCTV" }),
    company(2, { company: "Borneo Retail", pic: "Dewi", status: "Meeting Soon", priority: "Low", date: isoDay(-1), target: isoDay(10), product: "wifi" }),
    company(3, { company: "Citra Mart", status: "Waiting For Our Actions", date: isoDay(-9), product: "POS" }),
    company(4, { company: "Halcyon Logistics", status: "Client / Partner Done Deal", pic: "Ahmad", date: isoDay(-3) }),
    company(5, { company: "Pelita Hotels", _raw: true, industry: "Hospitality", reach: isoDay(5), priority: "Medium" }),
    company(6, { company: "Delta Works", _hold: true, answer: "Not now", reason: "Budget frozen until Q2", product: "CCTV" }),
  ]);
}

test("B1, B2: the four groups are sized, Active opens first, and a tile switches the list", async ({ page }) => {
  await seedAll();
  await page.goto("/companies");
  await expect(page.getByRole("heading", { level: 1, name: "Prospects" })).toBeVisible();
  await expect(page.getByText("6 companies").first()).toBeVisible();
  await expect(tile(page, "To approach")).toContainText("1");
  await expect(tile(page, "Active")).toContainText("3");
  await expect(tile(page, "Active")).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page, "Active").getByText("3 active prospects")).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["Borneo Retail", "Citra Mart", "Pelita Foods"]); // most recent action first

  await tile(page, "Active clients and partners").click();
  await expect(page).toHaveURL("/companies?group=deal-done");
  await expect(panel(page, "Active clients and partners").getByText("1 client or partner", { exact: true })).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["Halcyon Logistics"]);
  await expect(page.getByRole("region", { name: "Where to act" })).toHaveCount(0); // Active only
  await expect(page.getByText("Ahmad")).toBeVisible(); // the contact under the name
});

test("B6, B7: where to act counts out of the active prospects and each card is a filter", async ({ page }) => {
  await seedAll();
  await page.goto("/companies");
  const wta = page.getByRole("region", { name: "Where to act" });
  await expect(wta.getByRole("button", { name: /Gone cold/ })).toContainText("1");
  await expect(wta.getByRole("button", { name: /Gone cold/ })).toContainText("of 3");
  await expect(wta.getByRole("button", { name: /Waiting on our follow-up/ })).toContainText("1");
  await expect(wta.getByRole("button", { name: /High priority/ })).toContainText("1");
  await expect(wta.getByRole("button", { name: /Target date close or missed/ })).toContainText("1");

  await wta.getByRole("button", { name: /Gone cold/ }).click();
  await expect(page).toHaveURL("/companies?act=gone-cold");
  await expect.poll(() => names(page)).toEqual(["Pelita Foods"]);
  await expect(page.getByText(/1 of 3 active prospects match/)).toBeVisible();
  await wta.getByRole("button", { name: /Gone cold/ }).click(); // pressing it again lets go
  await expect(rows(page)).toHaveCount(3);
});

test("B8: Status, Priority and Product narrow the list, show their value, and clear with ×", async ({ page }) => {
  await seedAll();
  await page.goto("/companies");
  await filter(page, "Priority").click();
  await page.getByRole("menuitemradio", { name: "High" }).click();
  await expect(filter(page, /^Priority\s*High/)).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["Pelita Foods"]);
  await expect(page).toHaveURL("/companies?priority=High");
  await filter(page, "Clear the priority filter").click();
  await expect(rows(page)).toHaveCount(3);

  // Product spellings are merged: "Wifi" and "wifi" are one product.
  await filter(page, "Product").click();
  await expect(page.getByRole("menuitemradio", { name: "Wifi (2)" })).toBeVisible();
  await page.getByRole("menuitemradio", { name: "Wifi (2)" }).click();
  await expect.poll(() => names(page)).toEqual(["Borneo Retail", "Pelita Foods"]);

  await filter(page, "Clear the product filter").click();
  await filter(page, "Status").click();
  await page.getByRole("menuitemradio", { name: "Meeting Soon" }).click();
  await expect.poll(() => names(page)).toEqual(["Borneo Retail"]);

  // To approach has Desired product and Priority, and no Status.
  await tile(page, "To approach").click();
  await expect(filter(page, "Priority")).toBeVisible();
  await expect(filter(page, "Status")).toHaveCount(0);
  await expect(filter(page, "Product")).toBeVisible();
});

test("B9: the sort menu and the column heads order the list, empty values last either way round", { tag: "@phone" }, async ({ page, isMobile }) => {
  await seedAll();
  await page.goto("/companies");
  await expect(filter(page, /^Sort\s*Last action, most recent first/)).toBeVisible();
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Target date" }).click();
  await expect(filter(page, /^Sort\s*Target date, earliest first/)).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["Pelita Foods", "Borneo Retail", "Citra Mart"]); // no target date goes last
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Latest first" }).click();
  await expect.poll(() => names(page)).toEqual(["Borneo Retail", "Pelita Foods", "Citra Mart"]);
  await expect(page).toHaveURL("/companies?sort=target&dir=desc");

  if (isMobile) return; // phones have no column heads: the Sort menu is all there is
  await page.getByRole("button", { name: "Company", exact: true }).click(); // a column head
  await expect.poll(() => names(page)).toEqual(["Borneo Retail", "Citra Mart", "Pelita Foods"]);
  await page.getByRole("button", { name: /^Company\s*, sorted ascending/ }).click();
  await expect.poll(() => names(page)).toEqual(["Pelita Foods", "Citra Mart", "Borneo Retail"]);
});

test("B8: search covers the group, highlights what matched, and says where else it found something", async ({ page }) => {
  await seedAll();
  await page.goto("/companies");
  await expect(rows(page)).toHaveCount(3); // typing before the page is ready would be lost
  await search(page).fill("pelita");
  await expect.poll(() => names(page)).toEqual(["Pelita Foods"]);
  await expect(page.locator("mark")).toHaveText("Pelita");
  await expect(page).toHaveURL("/companies?q=pelita");

  await tile(page, "Active clients and partners").click(); // the search carries over
  await expect(page.getByRole("heading", { name: "No clients and partners match" })).toBeVisible();
  await expect(page.getByText("Nothing in Active clients and partners matches “pelita”.")).toBeVisible();
  const elsewhere = page.getByText("Found in other groups:").locator("..");
  await expect(elsewhere.getByRole("button", { name: /^1\s*To approach/ })).toBeVisible();
  await expect(elsewhere.getByRole("button", { name: /^1\s*Active/ })).toBeVisible();
  await elsewhere.getByRole("button", { name: /To approach/ }).click();
  await expect.poll(() => names(page)).toEqual(["Pelita Hotels"]);
  await expect(search(page)).toHaveValue("pelita");

  await search(page).fill("Budget frozen"); // the reason is searched in No or not now only
  await expect(page.getByRole("heading", { name: "No companies to approach match" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect.poll(() => names(page)).toEqual(["Pelita Hotels"]);
});

test("B3: the cells say what they are: a chip, a date in words, a target by its date and in red once missed", async ({ page }) => {
  await seedAll();
  await page.goto("/companies");
  const pelita = row(page, "Pelita Foods");
  await expect(pelita.getByText("To Follow Up")).toBeVisible();
  await expect(pelita.getByText("20 days ago")).toBeVisible();
  await expect(pelita.getByText("Missed by 2 days")).toBeVisible();
  // A target date shows its date, with words only when it's close or missed (N31).
  const date = (iso: string) => (iso.slice(0, 4) === isoDay(0).slice(0, 4) ? weekdayDate(iso) : shortDate(iso));
  await expect(pelita.getByRole("button", { name: `Target date: ${date(isoDay(-2))} · Missed by 2 days. Change` })).toBeVisible();
  const borneo = row(page, "Borneo Retail");
  await expect(borneo.getByRole("button", { name: `Target date: ${date(isoDay(10))}. Change` })).toBeVisible();
  await expect(borneo).not.toContainText("In 10 days");
  await expect(pelita.getByRole("button", { name: "Status: To Follow Up. Change" })).toBeVisible(); // each value names its field
  await expect(row(page, "Citra Mart").getByRole("button", { name: "Priority: empty. Change", includeHidden: true })).toBeAttached(); // an empty value is a dash
});

test("B2: a group with nobody in it, and no companies at all, say so", async ({ page }) => {
  await seedCompanies([company(1, { company: "Pelita Foods" })]);
  await page.goto("/companies?group=deal-done");
  await expect(page.getByRole("heading", { name: "No deals done yet" })).toBeVisible();
  await expect(tile(page, "Active clients and partners")).toContainText("0");
});

test("B1: with no companies, Companies says nothing is recorded yet", async ({ page }) => {
  await page.goto("/companies");
  await expect(page.getByRole("heading", { name: "No companies yet" })).toBeVisible();
  await expect(page.getByText("Only the name is needed.")).toBeVisible();
});

test("5.7: the list shows 100 rows, then 'Show 100 more'", async ({ page }) => {
  await seedCompanies(Array.from({ length: 130 }, (_, i) => company(i + 1, { company: `Firm ${String(i + 1).padStart(3, "0")}`, date: isoDay(-(i % 5)) })));
  await page.goto("/companies?sort=company");
  await expect(rows(page)).toHaveCount(100);
  await expect(page.getByText("Showing 100 of 130")).toBeVisible();
  await page.getByRole("button", { name: "Show 30 more" }).click();
  await expect(rows(page)).toHaveCount(130);
  await expect(page.getByText(/^Showing/)).toHaveCount(0);
});

test("5.13: on a phone the tiles go two by two and each company is a card with labelled details", async ({ page, isMobile }) => {
  test.skip(isMobile, "Sets its own phone width; the desktop project runs it.");
  await seedAll();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/companies");
  const card = row(page, "Pelita Foods");
  await expect(card.getByText("Last action", { exact: true })).toBeVisible(); // the label shows
  // Measured once the page has settled: the tiles can still move a pixel or two while it loads.
  const top = async (name: string) => (await tile(page, name).boundingBox())!.y;
  await expect.poll(async () => (await top("Active")) === (await top("Active clients and partners"))).toBe(true); // two across
  expect(await top("To approach")).toBeGreaterThan(await top("Active"));
  await expect(search(page)).toBeVisible(); // under the title
  await expect(card.getByText("Missed by 2 days")).toBeVisible();
  const box = await card.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
});

const LEADS_URL = "/companies?group=to-approach";
const LONG_COMPANY = "Nusantara Integrated Retail and Logistics Holdings";
const LONG_NAME = "Alexandra Natasha Prameswari Tan";
const CONTACT_DETAILS = "+62 812 5555 1234, maya@juniper.example, linkedin.com/in/maya-at-juniper. Available weekdays from 09:00 to 17:00 Jakarta time.";
const leadNames = [LONG_COMPANY, "Borneo Retail", "Citra Mart", "Legacy Holdings"];

async function seedLeads(page: Page, freeze = true) {
  const today = jakartaDateTime(Date.now())!.date;
  const stamp = Date.parse(`${today}T07:32:00Z`);
  const thisYear = Number(today.slice(0, 4));
  const oldStamp = Date.parse(`${thisYear - 1}${today.slice(4)}T07:32:00Z`);
  const date = addDays(today, -13);
  if (freeze) await page.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
  await seedCompanies([
    company(4, { company: LONG_COMPANY, _raw: true, status: "", date, addedBy: LONG_NAME, addedAt: stamp, industry: "Retail logistics", product: "Warehouse analytics", pic: "Rina Putri", contact: CONTACT_DETAILS, sourcing: "Partner referral", teamPic: "Maya Chen", priority: "High", type: "Client", reach: addDays(today, 7), notes: "Call next week" }),
    company(3, { company: "Borneo Retail", _raw: true, status: "", date, addedBy: "Dewi", addedAt: stamp - 5 * 3_600_000 }),
    company(2, { company: "Citra Mart", _raw: true, status: "", addedBy: "Maya Chen", addedAt: oldStamp }),
    company(1, { company: "Legacy Holdings", _raw: true, status: "" }),
  ]);
  await page.goto(LEADS_URL);
  return { today, date, stamp, oldStamp };
}

const leadShot = (page: Page, name: string) => page.screenshot({
  path: `test-results/L2/${name}.png`,
  animations: "disabled",
});
const tick = (page: Page, company: string) => row(page, company).getByRole("button", { name: `Move ${company} to Active` });

test("L2: the other company groups keep tile counts aligned at every width", { tag: "@phone" }, async ({ page, isMobile }) => {
  await seedAll();
  await page.goto("/companies");
  const groups = [["Active", "active"], ["Active clients and partners", "clients-and-partners"], ["No or not now", "no-or-not-now"]] as const;
  const counts = page.getByRole("group", { name: "Groups of companies" }).locator("button b");
  for (const [name, file] of groups) {
    await tile(page, name).click();
    await expect(panel(page, name).getByRole("article").first()).toBeVisible();
    for (const width of isMobile ? [390] : [1920, 1440, 1024, 800]) {
      await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
      const y = await counts.evaluateAll((nodes) => nodes.map((count) => count.getBoundingClientRect().top));
      expect(y[0]).toBeCloseTo(y[1], 0);
      expect(y[2]).toBeCloseTo(y[3], 0);
      if (!isMobile) expect(y[0]).toBeCloseTo(y[2], 0);
      await page.mouse.move(1, 1);
      await leadShot(page, `shared-${file}-${width}`);
    }
  }
});

test("L2: the linked leads list sorts by Jakarta Added on and keeps the first columns in view", async ({ page }) => {
  const { today, oldStamp } = await seedLeads(page);
  await expect.poll(() => names(page)).toEqual(leadNames);
  const first = row(page, LONG_COMPANY);
  const avatar = first.getByRole("img", { name: `Added by ${LONG_NAME}` });
  await expect(avatar).toContainText("AT");
  await expect(row(page, "Borneo Retail").getByRole("img", { name: "Added by Dewi" })).toContainText("DE");
  await expect(row(page, "Citra Mart").getByRole("img", { name: "Added by Maya Chen" })).toContainText("MC");
  const currentDay = shortDate(today, today);
  const oldLabel = shortDate(jakartaDateTime(oldStamp)!.date, today);
  await expect(first.getByText(`${currentDay}, 14:32`, { exact: true })).toBeVisible();
  await expect(row(page, "Borneo Retail").getByText(`${currentDay}, 09:32`, { exact: true })).toBeVisible();
  await expect(row(page, "Citra Mart").getByText(`${oldLabel}, 14:32`, { exact: true })).toBeVisible();
  await expect(row(page, "Legacy Holdings").locator("[data-readonly]")).toHaveText(["Added by–", "Added on–"]);
  await expect(first.getByRole("button", { name: /Added (by|on).*Change/ })).toHaveCount(0);
  await avatar.hover();
  await expect(avatar).toHaveAttribute("title", LONG_NAME);
  const date = first.getByText(`${currentDay}, 14:32`, { exact: true });
  await date.hover();
  await expect(date).toHaveAttribute("title", `${shortDate(today, "")}, 14:32 (Jakarta time)`);
  await page.mouse.move(1, 1);
  await leadShot(page, "overview-1440");

  const companyHead = page.getByRole("button", { name: "Company", exact: true });
  const wrap = companyHead.locator("../../../..");
  for (const [width, through] of [[1920, "Lead source"], [1440, "Contact person"], [1024, "Industry"]] as const) {
    await page.setViewportSize({ width, height: 900 });
    const head = page.getByRole("button", { name: through, exact: true });
    const edge = (await wrap.boundingBox())!;
    const col = (await head.boundingBox())!;
    expect(col.x + col.width).toBeLessThanOrEqual(edge.x + edge.width);
    const addedByHead = page.getByRole("button", { name: "Added by", exact: true });
    expect(await addedByHead.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const intro = await companyHead.boundingBox();
    const qualified = await page.getByText("Qualified", { exact: true }).first().boundingBox();
    expect(qualified!.x).toBeGreaterThanOrEqual(intro!.x + intro!.width);
    if (width === 1440) {
      await tick(page, LONG_COMPANY).focus();
      await page.keyboard.press("Tab");
      await expect(avatar).toBeFocused();
      const popup = avatar.getByText(LONG_NAME);
      await expect(popup).toBeVisible();
      const avatarBox = (await avatar.boundingBox())!;
      expect((await popup.boundingBox())!.y).toBeGreaterThan(avatarBox.y + avatarBox.height);
    } else {
      await page.mouse.move(1, 1);
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    }
    await leadShot(page, `leads-${width}`);
  }
  const clipped = (el: Element) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis";
  expect(await first.getByRole("link", { name: LONG_COMPANY }).evaluate(clipped)).toBe(true);
  expect(await first.getByText(CONTACT_DETAILS, { exact: true }).evaluate(clipped)).toBe(true);
  await expect(leadCell(page, LONG_COMPANY, "Contact details").getByText("Edit", { exact: true })).toBeHidden();

  const scrollRight = page.getByRole("button", { name: "Scroll columns right" });
  const scrollLeft = page.getByRole("button", { name: "Scroll columns left" });
  await expect(wrap).toHaveCSS("mask-image", "none");
  const company = first.getByRole("link", { name: LONG_COMPANY }).locator("../../..");
  const nameBeforeScroll = (await company.boundingBox())!;
  const tickBeforeScroll = (await tick(page, LONG_COMPANY).boundingBox())!;
  await expect(scrollLeft).toBeDisabled();
  await scrollRight.click();
  await expect(scrollLeft).toBeEnabled();
  await expect.poll(() => wrap.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

  // At the last column, both pinned cells keep their original positions.
  await wrap.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(scrollRight).toBeDisabled();
  await expect(wrap).toHaveCSS("mask-image", "none");
  const edge = (await wrap.boundingBox())!;
  const pinnedName = (await company.boundingBox())!;
  const pinnedTick = (await tick(page, LONG_COMPANY).boundingBox())!;
  expect(pinnedName.x).toBeCloseTo(nameBeforeScroll.x, 0);
  expect(pinnedTick.x).toBeCloseTo(tickBeforeScroll.x, 0);
  expect(pinnedTick.x).toBeGreaterThanOrEqual(pinnedName.x + pinnedName.width);
  const menu = (await row(page, "Legacy Holdings").getByRole("button", { name: "More for Legacy Holdings" }).boundingBox())!;
  expect(pinnedTick.x + pinnedTick.width).toBeLessThan(menu.x);
  expect(menu.x + menu.width).toBeLessThanOrEqual(edge.x + edge.width);
  await leadShot(page, "leads-scroll-end-1024");

  await scrollLeft.click();
  await expect(scrollRight).toBeEnabled();
  await wrap.evaluate((el) => { el.scrollLeft = 0; });
  await page.getByRole("button", { name: /Added on\s*, sorted descending/ }).click();
  await expect.poll(() => names(page)).toEqual(["Citra Mart", "Borneo Retail", LONG_COMPANY, "Legacy Holdings"]);
  await page.getByRole("button", { name: /Added on\s*, sorted ascending/ }).click();
  await expect.poll(() => names(page)).toEqual(leadNames);
  await page.goto(`${LEADS_URL}&sort=company&dir=asc`);
  await expect.poll(() => names(page)).toEqual(["Borneo Retail", "Citra Mart", "Legacy Holdings", LONG_COMPANY]);
});

test("L2: phone lead cards show complete names, a qualification tick and the last lead above navigation", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "Uses the phone project");
  const { today } = await seedLeads(page);
  const first = row(page, LONG_COMPANY);
  const last = row(page, "Legacy Holdings");
  await expect.poll(() => names(page)).toEqual(leadNames);
  await expect(first.getByRole("img", { name: `Added by ${LONG_NAME}` }).getByText(LONG_NAME)).toBeVisible();
  await expect(first.getByText(`${shortDate(today, today)}, 14:32`)).toBeVisible();
  await expect(tick(page, LONG_COMPANY)).toBeInViewport();
  await expect(first.getByText("Planned outreach", { exact: true })).toBeVisible();
  await expect(first.getByText("Type", { exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Scroll company columns" })).toBeHidden();
  const bounds = (await first.boundingBox())!;
  const title = first.getByRole("link", { name: LONG_COMPANY });
  expect((await title.boundingBox())!.height).toBeGreaterThan(24);
  expect(await title.evaluate((el) => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
  expect((await tick(page, LONG_COMPANY).boundingBox())!.x).toBeGreaterThan(bounds.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await leadShot(page, "leads-390");

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(tick(page, "Legacy Holdings")).toBeInViewport();
  await expect(last.locator("[data-readonly]")).toHaveText(["Added by–", "Added on–"]);
  const nav = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;
  const lastBounds = (await last.boundingBox())!;
  expect(lastBounds.y + lastBounds.height).toBeLessThanOrEqual(nav.y);
  await leadShot(page, "leads-scroll-end-390");

  await filter(page, "Fields").click();
  const fields = page.getByRole("dialog", { name: "Fields" });
  await expect(fields).toBeVisible();
  const group = (await fields.getByRole("button", { name: "To approach", exact: true }).boundingBox())!;
  expect(group.x + group.width).toBeLessThanOrEqual(390);
  await leadShot(page, "fields-390");
});

test("a phone lead card's More button opens its menu, not the record under the name", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "Uses the phone project");
  await seedLeads(page);
  const more = row(page, LONG_COMPANY).getByRole("button", { name: `More for ${LONG_COMPANY}` });
  await expect(more).toBeVisible();
  await more.click({ timeout: 5_000 }); // the name covered it on lead cards
  await expect(page.getByRole("menu")).toBeVisible();
});

test("1.F1: phone lead values wrap, with only Contact details clamped", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "Uses the phone project");
  await seedLeads(page);
  const first = row(page, LONG_COMPANY);
  const contact = first.getByText(CONTACT_DETAILS, { exact: true });
  const editContact = leadCell(page, LONG_COMPANY, "Contact details").getByText("Edit", { exact: true });
  const details = first.locator("[data-lead-column]:visible");
  await expect(leadCell(page, LONG_COMPANY, "Desired product")).toContainText("Warehouse analytics");
  await expect(contact).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await first.evaluate((card) => card.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `test-results/1.F1/lead-card-${width}.png`, animations: "disabled" });
    const layout = await details.evaluateAll((cells) => cells.map((cell) => {
      const value = cell.lastElementChild!;
      const clipped = [value, ...value.querySelectorAll("*")].some((part) =>
        part.scrollWidth > part.clientWidth || part.scrollHeight > part.clientHeight);
      const { height } = cell.getBoundingClientRect();
      const { top, bottom } = getComputedStyle(cell, "::after");
      return { label: cell.firstElementChild!.textContent!.trim(), clipped, height, top, bottom };
    }));
    expect(layout.filter(({ clipped }) => clipped).map(({ label }) => label)).toEqual(["Contact details"]);
    expect(layout.filter(({ height, top, bottom }) => height < 32 || top !== "-4px" || bottom !== "-4px")).toEqual([]);
    await expect(contact).toHaveCSS("-webkit-line-clamp", "2");
    expect(await contact.evaluate((value) =>
      value.clientHeight / parseFloat(getComputedStyle(value).lineHeight))).toBeCloseTo(2, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const name of leadNames) {
      const addedBy = row(page, name).locator("[data-readonly]").first();
      const [label, value] = await addedBy.evaluate((cell) => [...cell.children].map((part) => part.getBoundingClientRect().toJSON()));
      expect((await tick(page, name).boundingBox())!.x).toBeCloseTo(label.x, 0);
      expect(value.x).toBeGreaterThanOrEqual(label.right);
      expect(value.y + value.height / 2).toBeCloseTo(label.y + label.height / 2, 0);
    }
    await expect(editContact).toBeVisible();
  }

  await expect(row(page, "Legacy Holdings").locator("button[data-sheet-field]:visible")).toHaveCount(0);
  await editContact.tap();
  await expect(leadText(page, "Contact details")).toHaveValue(CONTACT_DETAILS);
});

test("L2: a Fields move keeps its place on the linked list after reload", async ({ page }) => {
  await seedLeads(page);
  await filter(page, "Fields").click();
  const fields = page.getByRole("dialog", { name: "Fields" });
  await fields.getByRole("button", { name: "Move Added on up" }).click();
  const stored = () => storedById("tasks", "settings", "companies");
  await expect.poll(stored).toMatchObject({ toApproachLayout: "leads-1" });
  await leadShot(page, "fields-1440");
  await page.goto(LEADS_URL);
  await expect.poll(() => names(page)).toEqual(leadNames);
  const on = (await page.getByRole("button", { name: /Added on\s*, sorted descending/ }).boundingBox())!;
  const by = (await page.getByRole("button", { name: "Added by", exact: true }).boundingBox())!;
  expect(on.x).toBeLessThan(by.x);
  const link = page.locator("a[data-row-link]").filter({ hasText: LONG_COMPANY });
  const titlePosition = () => link.evaluate((el) => ({ x: el.getBoundingClientRect().left, scroll: el.scrollLeft + el.parentElement!.scrollLeft }));
  const before = await titlePosition();
  await link.click();
  const record = page.getByRole("dialog", { name: LONG_COMPANY });
  await expect(record.getByText(LONG_NAME, { exact: true })).toBeVisible();
  await expect(record.getByRole("button", { name: /Added (by|on).*Change/ })).toHaveCount(0);
  await record.getByText(LONG_NAME, { exact: true }).scrollIntoViewIfNeeded();
  expect(await titlePosition()).toEqual(before);
  await leadShot(page, "record-1440");
});

test("L2: click and Space qualify a lead, Undo restores its fields, and offline disables the tick", async ({ page, context }) => {
  const { today, date, stamp } = await seedLeads(page);
  const move = tick(page, LONG_COMPANY);
  const saved = () => storedById("clients", "pipeline", 4);
  await expect(move).toBeEnabled();

  // A rejected transaction leaves the lead in place and can be retried with the same tick.
  await refuseCompanyCommit(page, "Qualification refused for this test");
  await move.click();
  await expect(page.getByText("The company couldn’t be moved to Active. Try again.")).toBeVisible();
  await expect(move).toBeEnabled();
  await expect.poll(saved).toMatchObject({ _raw: true, status: "", date });
  await page.unroute(clientCreateCommit);

  await seedCompanies([
    company(5, { company: "Existing client", status: "Client / Partner Done Deal" }),
    company(6, { company: "On hold", _hold: true, answer: "Not now" }),
  ]);
  await move.click();
  await expect(row(page, LONG_COMPANY)).toHaveCount(0);
  await expect(page.getByText("Moved to Active", { exact: true })).toBeVisible();
  await expect(page.getByText("The company couldn’t be moved to Active. Try again.")).toHaveCount(0);
  await page.mouse.move(1, 1);
  await leadShot(page, "qualified-1440");
  await tile(page, "Active").click();
  const active = row(page, LONG_COMPANY);
  await expect(active.getByRole("button", { name: "Status: Meeting Soon. Change" })).toBeVisible();
  await expect(active.getByRole("button", { name: "Last action: Today. Change" })).toBeVisible();
  await expect(page.getByText("Qualified", { exact: true })).toHaveCount(0);
  await expect.poll(saved).toMatchObject({ _raw: false, status: "Meeting Soon", date: today, addedBy: LONG_NAME, addedAt: stamp, contact: CONTACT_DETAILS });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await tile(page, "To approach").click();
  await expect(move).toBeEnabled();
  await expect.poll(saved).toMatchObject({ _raw: true, status: "", date });

  await move.focus();
  await page.keyboard.press("Space");
  await expect(row(page, LONG_COMPANY)).toHaveCount(0);
  await expect(page.getByText("Moved to Active", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(move).toBeEnabled();

  await context.setOffline(true);
  await expect(move).toBeDisabled();
  await leadShot(page, "offline-1440");
  await context.setOffline(false);
  await settledOnline(page);
  await expect(move).toBeEnabled();
  for (const [group, company] of [["Active clients and partners", "Existing client"], ["No or not now", "On hold"]]) {
    await tile(page, group).click();
    await expect(row(page, company)).toBeVisible();
    await expect(page.getByText("Qualified", { exact: true })).toHaveCount(0);
  }
});

const TEST_LEAD_PERSON = "Maya Chen";
const TEST_LEAD_EMAIL = "maya.leads@deushcs.com";
const leadForm = (page: Page) => page.getByRole("form", { name: "Quick add lead" });
const leadSignIn = (page: Page) => page.getByRole("link", { name: "Sign in to add leads", exact: true });
const leadCompany = (page: Page) => leadForm(page).getByRole("textbox", { name: "Company", exact: true });
const addedLeads = async () => (await stored("clients", "pipeline")).filter((item) => item.addedBy === TEST_LEAD_PERSON && item.teamPic === TEST_LEAD_PERSON);

async function signInForLeads(page: Page, next = LEADS_URL, email = TEST_LEAD_EMAIL, person = TEST_LEAD_PERSON) {
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { configurable: true, get: () => "denied" }));
  await seed("tasks", "people", [{ id: email, email, name: person, active: true }]);
  await leadSignIn(page).click();
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByRole("textbox", { name: "Work email" }).fill(email);
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  const code = (await stored("tasks", "_fakeMail")).find((mail) => mail.to === email)?.code;
  expect(code).toMatch(/^\d{6}$/);
  for (const [index, digit] of [...String(code)].entries()) {
    await page.getByRole("textbox", { name: `Digit ${index + 1}`, exact: true }).pressSequentially(digit);
  }
  await expect(page).toHaveURL(next);
  await settledOnline(page);
  await expect(page.getByText(`Signed in as ${TEST_LEAD_PERSON}`, { exact: true })).toHaveCount(0);
}

const quickLeadShot = (page: Page, name: string, style = "") => page.screenshot({
  path: `test-results/L3/${name}.png`,
  animations: "disabled",
  caret: "initial", // Keep screenshots from adding inline styles while a linked page hydrates.
  style: `nextjs-portal { display: none !important; } ${style}`,
});

async function checkLeadLayout(page: Page) {
  const result = await leadForm(page).evaluate((form) => {
    const width = document.documentElement.clientWidth;
    const fields = [...form.querySelectorAll("label")].map((label) => {
      const text = document.createRange();
      text.selectNodeContents(label);
      const words = text.getBoundingClientRect();
      const input = label.control!.getBoundingClientRect();
      return words.left >= input.left - 1 && words.right <= input.right + 1 && words.bottom <= input.top
        && input.left >= 0 && input.right <= width && input.height >= 40;
    });
    return { visible: fields.filter(Boolean).length, width, pageWidth: document.documentElement.scrollWidth };
  });
  expect(result).toEqual({ visible: 6, width: result.width, pageWidth: result.width });
  const companyColumn = page.getByRole("button", { name: /^Company(?:\s*, sorted .*)?$/ });
  await expect(companyColumn).toBeVisible();
  expect((await leadForm(page).boundingBox())!.y + (await leadForm(page).boundingBox())!.height).toBeLessThan((await companyColumn.boundingBox())!.y);
}

test("L3: quick add returns from sign-in, tabs through suggestions and saves once above the current sort and search", async ({ page }) => {
  test.setTimeout(120_000);
  await seedLeads(page, false);
  await seedCompanies([company(5, { company: "Pelita Foods", product: "POS", industry: "Food service", sourcing: "Direct enquiry" })]);
  await expect(leadSignIn(page)).toBeVisible();
  await expect(leadForm(page)).toHaveCount(0);
  await quickLeadShot(page, "signed-out-1440");

  await signInForLeads(page);
  await expect(leadCompany(page)).toBeEnabled();
  for (const width of [1440, 1024, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await checkLeadLayout(page);
    if (width === 1440) await quickLeadShot(page, "quick-add-ready-1440");
  }
  const form = leadForm(page);
  const name = leadCompany(page);
  await name.fill("   ");
  await name.press("Enter");
  await expect(form.getByRole("alert")).toHaveText("Enter a company name");
  await expect(name).toBeFocused();
  expect(await addedLeads()).toHaveLength(0);
  await quickLeadShot(page, "required-name-800");

  await page.setViewportSize({ width: 1024, height: 900 });
  await name.fill("Pelita Foods");
  await expect(form.getByText("Already in Active: Pelita Foods")).toBeVisible();
  await quickLeadShot(page, "duplicate-note-1024");
  await name.fill("pt Pelita-Foods tbk");
  await expect(form.getByText("Already in Active: Pelita Foods")).toBeVisible();

  await name.press("Tab");
  const industry = form.getByRole("combobox", { name: "Industry" });
  await expect(industry).toBeFocused();
  await industry.pressSequentially("ret");
  await industry.press("ArrowDown");
  const option = form.getByRole("option", { name: "Retail logistics" });
  await expect(option).toHaveAttribute("aria-selected", "true");
  const warning = (await form.getByText("Already in Active: Pelita Foods").boundingBox())!;
  expect(warning.x + warning.width).toBeLessThan((await option.boundingBox())!.x);
  expect(await option.locator("span").evaluate((text) => {
    const range = document.createRange();
    range.selectNodeContents(text);
    return range.getClientRects().length;
  })).toBe(1);
  await quickLeadShot(page, "suggestions-wide-1024");
  await industry.press("Enter");
  await expect(industry).toHaveValue("Retail logistics");
  expect(await addedLeads()).toHaveLength(0);

  await industry.press("Tab");
  const product = form.getByRole("combobox", { name: "Desired product" });
  await expect(product).toBeFocused();
  await product.fill("POS, ware");
  await product.press("ArrowDown");
  await product.press("Enter");
  await expect(product).toHaveValue("POS, Warehouse analytics");
  await product.press("Tab");

  const contact = form.getByRole("textbox", { name: "Contact person" });
  await expect(contact).toBeFocused();
  await contact.fill("  Ren Tan  ");
  await contact.press("Tab");
  const details = form.getByRole("textbox", { name: "Contact details" });
  await expect(details).toBeFocused();
  await details.fill(CONTACT_DETAILS);
  await details.press("Tab");
  const source = form.getByRole("combobox", { name: "Lead source" });
  await expect(source).toBeFocused();
  await source.fill("part");
  await source.press("ArrowDown");
  await source.press("Enter");
  await expect(source).toHaveValue("Partner referral");

  await page.getByRole("button", { name: /^Company(?:\s*, sorted .*)?$/ }).click();
  await expect(page).toHaveURL(/sort=company/);
  await search(page).fill("not a matching name");
  await expect(page).toHaveURL(/q=not\+a\+matching\+name/);
  await expect(rows(page)).toHaveCount(0);
  await search(page).fill("");
  await expect(rows(page)).toHaveCount(4);

  await page.setViewportSize({ width: 800, height: 900 });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(clientCreateCommit, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await source.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    const adding = form.getByRole("button", { name: "Adding…" });
    await expect(adding).toBeVisible();
    await expect(adding).toHaveCSS("opacity", "1");
    await expect(name).toBeDisabled();
    expect(await addedLeads()).toHaveLength(0);
    await checkLeadLayout(page);
    await quickLeadShot(page, "saving-readable-800");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => {
      const last = (await rows(page).last().boundingBox())!;
      const nav = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;
      return nav.y - (last.y + last.height);
    }).toBeGreaterThanOrEqual(0);
    await quickLeadShot(page, "list-scroll-end-800");
  } finally {
    release();
  }
  await expect(row(page, "pt Pelita-Foods tbk").getByText("Just added")).toBeVisible();
  await expect(name).toBeFocused();
  await expect.poll(() => names(page)).toEqual(["pt Pelita-Foods tbk", ...leadNames.toSorted((a, b) => a.localeCompare(b))]);
  for (const control of await form.locator("input").all()) await expect(control).toBeEmpty();
  const saved = await addedLeads();
  expect(saved).toEqual([expect.objectContaining({
    id: expect.any(String), company: "pt Pelita-Foods tbk", _raw: true, addedAt: expect.any(Number),
    industry: "Retail logistics", product: "POS, Warehouse analytics", pic: "Ren Tan", contact: CONTACT_DETAILS, sourcing: "Partner referral",
  })]);
  expect(saved[0].id).not.toBe("5");
  expect(await storedById("clients", "pipeline", 5)).toEqual({ ...company(5, { company: "Pelita Foods", product: "POS", industry: "Food service", sourcing: "Direct enquiry" }), id: "5" });

  await search(page).fill("not a matching name");
  await expect(page).toHaveURL(/q=not\+a\+matching\+name/);
  const results = panel(page, "To approach").getByRole("status").filter({ hasText: "companies to approach match" });
  await expect(results).toContainText("0 of 5 companies to approach match");
  await expect(results).toContainText("Also showing 1 lead just added outside your search.");
  await expect.poll(() => names(page)).toEqual(["pt Pelita-Foods tbk"]);
  await expect(row(page, "pt Pelita-Foods tbk").getByText("Retail logistics", { exact: true })).toHaveCount(1);
  await name.focus();
  await quickLeadShot(page, "just-added-one-800");
  await name.fill("Zinnia Power");
  await name.press("Enter");
  await expect.poll(() => names(page)).toEqual(["Zinnia Power", "pt Pelita-Foods tbk"]);
  await expect(results).toContainText("0 of 6 companies to approach match");
  await expect(results).toContainText("Also showing 2 leads just added outside your search.");
  await expect(search(page)).toHaveValue("not a matching name");
  await expect(row(page, "Zinnia Power").getByRole("img", { name: `Added by ${TEST_LEAD_PERSON}` })).toBeVisible();
  await expect.poll(addedLeads).toHaveLength(2);
  await expect(page.getByRole("status").filter({ hasText: "Zinnia Power added to To approach" })).toHaveCount(1);
  const tags = page.getByText("Just added", { exact: true });
  await expect(tags).toHaveCount(2);
  for (const tag of await tags.all()) {
    const bounds = await tag.evaluate((el) => {
      const tag = el.getBoundingClientRect();
      const name = el.closest("article")!.querySelector("[data-row-link]")!.getBoundingClientRect();
      return { indent: tag.left - name.left, fits: tag.right <= name.right };
    });
    expect(bounds.indent).toBeCloseTo(0, 0);
    expect(bounds.fits).toBe(true);
  }
  const lastAdded = (await rows(page).last().boundingBox())!;
  const navigation = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;
  expect(lastAdded.y + lastAdded.height).toBeLessThanOrEqual(navigation.y);
  await quickLeadShot(page, "just-added-tags-800");

  await search(page).fill("pelita");
  await expect(results).toContainText("1 of 6 companies to approach match");
  await expect(results).toContainText("Also showing 1 lead just added outside your search.");
  await expect.poll(() => names(page)).toEqual(["Zinnia Power", "pt Pelita-Foods tbk"]);
  await results.getByRole("button", { name: "Clear search" }).click();
  await expect(search(page)).toBeEmpty();
  await expect(rows(page)).toHaveCount(6);
  await expect(page.getByText(/Also showing/)).toHaveCount(0);
  await search(page).fill("not a matching name");
  await expect(page).toHaveURL(/q=not\+a\+matching\+name/);
  await page.reload();
  await expect(panel(page, "To approach").getByText("No companies to approach match")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  let finish!: () => void;
  const lateReply = new Promise<void>((resolve) => { finish = resolve; });
  await page.route(clientCreateCommit, async (route) => {
    await lateReply;
    await route.continue();
  });
  try {
    await name.fill("After leaving To approach");
    await name.press("Enter");
    await expect(form.getByRole("button", { name: "Adding…" })).toBeVisible();
    await tile(page, "Active").click();
    await expect(form).toHaveCount(0);
  } finally {
    finish();
  }
  await expect.poll(addedLeads).toHaveLength(3);
  await expect(page.getByText("After leaving To approach added to To approach")).toHaveCount(0);
  await tile(page, "To approach").click();
  await search(page).clear();
  await expect(row(page, "After leaving To approach")).toBeVisible();
  await expect(row(page, "After leaving To approach").getByText("Just added")).toHaveCount(0);
});

test("L3: a refused write retains the draft for Retry and offline disables it", async ({ page, context }) => {
  await seedLeads(page, false);
  await expect(leadSignIn(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
  await quickLeadShot(page, "before-1440", '[aria-label="To approach"] > div:has(> a[href^="/sign-in"]) { display: none; }');
  await quickLeadShot(page, "after-1440");
  await signInForLeads(page);
  const name = leadCompany(page);
  const contact = leadForm(page).getByRole("textbox", { name: "Contact details" });
  await context.setOffline(true);
  await expect(leadForm(page).getByText("Offline. Leads can't be added.")).toBeVisible();
  for (const control of await leadForm(page).locator("input").all()) await expect(control).toBeDisabled();
  await quickLeadShot(page, "offline-final-1440");
  await context.setOffline(false);
  await expect(name).toBeEnabled();

  const longName = "PT " + "Rimba".repeat(40);
  await name.fill(longName);
  await contact.fill(CONTACT_DETAILS);
  await refuseCompanyCommit(page, "Lead creation refused for this test");
  await contact.press("Enter");
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible();
  await expect(name).toHaveValue(longName);
  await expect(contact).toHaveValue(CONTACT_DETAILS);
  expect(await addedLeads()).toHaveLength(0);
  await quickLeadShot(page, "failure-final-1440");

  await page.unroute(clientCreateCommit);
  await retry.click();
  await expect(row(page, longName).getByText("Just added")).toBeVisible();
  await expect(name).toBeFocused();
  await expect(retry).toHaveCount(0);
  await expect.poll(addedLeads).toEqual([expect.objectContaining({ company: longName, contact: CONTACT_DETAILS })]);
});

function sheetField(sheet: Locator, label: string) {
  return sheet.getByRole("textbox", { name: new RegExp(`^${label}(?:\\s|$)`) });
}

test("L3: the desktop New company sheet saves contact details and the company record reads them after reload", async ({ page }) => {
  await seedLeads(page, false);
  await signInForLeads(page);
  await page.goto("/companies?newCompany=1");
  const sheet = page.getByRole("dialog", { name: "New company" });
  await settledOnline(page);
  await sheetField(sheet, "Company name").fill("Green River");
  await sheetField(sheet, "Contact details").fill(CONTACT_DETAILS);
  await quickLeadShot(page, "company-sheet-settled-1440");
  const last = sheet.getByText(/Everything except the name is optional/);
  const add = sheet.getByRole("button", { name: "Add company", exact: true });
  await last.scrollIntoViewIfNeeded();
  const lastBox = (await last.boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThan((await add.boundingBox())!.y);
  await quickLeadShot(page, "company-sheet-scroll-end-1440");
  await add.click();
  const companyRecord = row(page, "Green River").getByRole("link", { name: "Green River" });
  await companyRecord.click();
  await expect(page).toHaveURL(/[?&]company=\d+/);
  await page.reload();
  const record = page.getByRole("dialog", { name: "Green River" });
  await expect(record.getByRole("button", { name: `Contact details: ${CONTACT_DETAILS}. Change` })).toBeAttached();
  await expect.poll(async () => (await stored("clients", "pipeline")).find((item) => item.company === "Green River"))
    .toMatchObject({ company: "Green River", contact: CONTACT_DETAILS, addedBy: TEST_LEAD_PERSON, addedAt: expect.any(Number) });
});

test("L3: phone Add lead requires sign-in and its New company sheet saves the six lead fields", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "Uses the 390px phone project.");
  test.setTimeout(120_000);
  const viewport = page.viewportSize()!;
  await seedLeads(page, false);
  await page.goto(`${LEADS_URL}&newCompany=lead`);
  await expect(leadSignIn(page)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "New company" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add lead", exact: true })).toHaveCount(0);
  await quickLeadShot(page, "phone-signed-out-390");
  await expect(rows(page)).toHaveCount(4);
  await quickLeadShot(page, "phone-signed-out-ready-390");
  await signInForLeads(page);

  const add = page.getByRole("button", { name: "Add lead", exact: true });
  await expect(add).toBeEnabled();
  await expect(leadForm(page)).toBeHidden();
  const nav = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;
  const addBox = (await add.boundingBox())!;
  const first = (await rows(page).first().boundingBox())!;
  expect(addBox.y + addBox.height).toBeLessThan(first.y);
  expect(first.y).toBeLessThan(nav.y);
  await quickLeadShot(page, "add-lead-settled-390");
  await search(page).fill("not a matching name");
  await expect(page.getByRole("heading", { name: "No companies to approach match" })).toBeVisible();
  await add.click();
  const sheet = page.getByRole("dialog", { name: "New company" });
  await expect(sheet).toBeVisible();
  await page.reload();
  const labels = ["Company name", "Industry", "Desired product", "Contact person", "Contact details", "Lead source"];
  const phoneContact = "+62 812 5555 1234";
  const answers = ["Laut Systems", "Logistics", "WiFi", "Fara", phoneContact, "Workshop"];
  await expect(sheet.getByRole("textbox")).toHaveCount(6);
  for (const [i, label] of labels.entries()) await sheetField(sheet, label).fill(answers[i]);
  await quickLeadShot(page, "lead-sheet-fit-390");

  await page.setViewportSize({ width: viewport.width, height: 590 });
  const last = sheetField(sheet, "Lead source");
  await last.scrollIntoViewIfNeeded();
  const footer = (await sheet.getByRole("button", { name: "Add lead", exact: true }).boundingBox())!;
  const heading = (await sheet.getByRole("heading", { name: "New company" }).boundingBox())!;
  const content = (await last.boundingBox())!;
  expect(heading.y + heading.height).toBeLessThan(content.y);
  expect(content.y + content.height).toBeLessThan(footer.y);
  expect(footer.y + footer.height).toBeLessThanOrEqual(590);
  await quickLeadShot(page, "lead-sheet-fit-scroll-end-390");
  await page.setViewportSize(viewport);

  await sheet.getByRole("button", { name: "Add lead", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(row(page, "Laut Systems").getByText("Just added")).toBeInViewport();
  await expect(page.getByText("Also showing 1 lead just added outside your search.")).toBeVisible();
  await expect(row(page, "Laut Systems").getByText("Logistics", { exact: true })).toHaveCount(1);
  await quickLeadShot(page, "phone-just-added-390");
  await expect(row(page, "Laut Systems").getByRole("img", { name: `Added by ${TEST_LEAD_PERSON}` })).toBeVisible();
  await expect.poll(addedLeads).toEqual([expect.objectContaining({
    company: "Laut Systems", _raw: true, industry: "Logistics", product: "WiFi", pic: "Fara", contact: phoneContact, sourcing: "Workshop",
  })]);
});

test("L4: Tab saves a lead across the row, keeps its position until close, and offers Undo for the latest save", async ({ page }) => {
  await seedLeads(page);
  await seedCompanies([company(3, { company: "Borneo Retail", _raw: true, status: "", industry: "Wholesale" })]);
  await page.goto(`${LEADS_URL}&sort=industry&dir=asc`);
  const industry = leadCell(page, LONG_COMPANY, "Industry");
  const saved = () => storedById("clients", "pipeline", 4);
  await expect(industry).toBeVisible();
  const before = await names(page);
  expect(before.indexOf(LONG_COMPANY)).toBeLessThan(before.indexOf("Borneo Retail"));
  await industry.click();
  await expect(leadText(page, "Industry")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(industry).toBeFocused();
  await expect(editToast(page)).toBeEmpty();

  await industry.click();
  await leadText(page, "Industry").fill("Zoology");
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Desired product")).toBeFocused();
  await expect.poll(() => names(page)).toEqual(before);
  expect((await saved())?.industry).toBe("Zoology");
  await expect(editToast(page)).toHaveText("Industry updatedUndo");

  const long = "Metered inventory and shipment reporting ".repeat(12).trim();
  await leadText(page, "Desired product").fill(long);
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Contact person")).toBeFocused();
  await expect(editToast(page)).toHaveText("Desired product updatedUndo");
  await leadText(page, "Contact person").fill("   ");
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Contact details")).toBeFocused();
  await expect(editToast(page)).toHaveText("Contact person clearedUndo");
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Lead source")).toBeFocused();
  await expect(editToast(page)).toHaveText("Contact person clearedUndo");
  expect(await saved()).toMatchObject({ industry: "Zoology", product: long, contact: CONTACT_DETAILS });
  expect((await saved())?.pic).toBeUndefined();

  await leadText(page, "Lead source").fill("Discard this draft");
  await page.keyboard.press("Escape");
  await expect(leadCell(page, LONG_COMPANY, "Lead source")).toBeFocused();
  await expect.poll(async () => {
    const order = await names(page);
    return order.indexOf(LONG_COMPANY) > order.indexOf("Borneo Retail");
  }).toBe(true);
  expect((await saved())?.sourcing).toBe("Partner referral");
  await editToast(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(saved).toMatchObject({ pic: "Rina Putri", industry: "Zoology", product: long });
  await page.reload();
  await expect(leadCell(page, LONG_COMPANY, "Desired product")).toHaveAccessibleName(`Desired product: ${long}. Change`);
});

test("L4: movement follows Fields through choices and dates and saves at both row ends", async ({ page }) => {
  const defaults = DEFAULT_COMPANY_SETTINGS.fields.toApproach;
  const type = defaults.find((field) => field.key === "type")!;
  await seed("tasks", "settings", [{ id: "companies", toApproachLayout: "leads-1", fields: {
    toApproach: defaults.filter((field) => field.key !== "type").flatMap((field) => field.key === "priority" ? [field, type] : [field]),
  } }]);
  await seedLeads(page);
  const saved = () => storedById("clients", "pipeline", 4);
  const priority = leadCell(page, LONG_COMPANY, "Priority");
  const notes = leadCell(page, LONG_COMPANY, "Notes");
  await priority.click();
  await expect(page.getByRole("menuitemradio", { name: "High" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("menu", { name: "Type" })).toBeVisible();
  await page.keyboard.press("Escape");
  await filter(page, "Fields").click();
  const fields = page.getByRole("dialog", { name: "Fields" });
  const showType = fields.getByRole("button", { name: "Show Type in the To approach list" });
  await showType.click();
  await expect(showType).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(leadCell(page, LONG_COMPANY, "Type")).toHaveCount(0);

  await priority.click();
  await page.keyboard.press("Tab");
  const date = leadEditor(page, "Planned outreach").getByLabel("Planned outreach");
  await expect(date).toBeFocused();
  await expect(editToast(page).getByText("Priority updated")).toHaveCount(0);
  await date.fill("2027-04-12");
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Notes")).toBeFocused();
  await leadText(page, "Notes").fill("Last cell saved with Tab");
  await page.keyboard.press("Tab");
  await expect(notes).toBeFocused();
  await expect.poll(saved).toMatchObject({ priority: "High", type: "Client", reach: "2027-04-12", notes: "Last cell saved with Tab" });

  await leadCell(page, LONG_COMPANY, "Desired product").click();
  await page.keyboard.press("Shift+Tab");
  await expect(leadText(page, "Industry")).toBeFocused();
  await leadText(page, "Industry").fill("Airport logistics");
  await page.keyboard.press("Shift+Tab");
  await expect(leadCell(page, LONG_COMPANY, "Industry")).toBeFocused();
  await expect.poll(saved).toMatchObject({ industry: "Airport logistics" });
});

test("L4: focused lead text cells take the typed character and other keyboard targets keep their own behavior", async ({ page }) => {
  test.setTimeout(90_000);
  await seedLeads(page, false);
  await seedCompanies([company(40, { company: "Active example", product: "POS", industry: "Food service" })]);
  await signInForLeads(page);
  const industry = leadCell(page, LONG_COMPANY, "Industry");
  // Start at the last focusable metadata cell and reach Industry by keyboard.
  await row(page, LONG_COMPANY).getByRole("img", { name: `Added by ${LONG_NAME}` }).focus();
  await page.keyboard.press("Tab");
  await expect(industry).toBeFocused();
  for (const shortcut of ["Control+c", "Meta+k", "Alt+p"]) {
    await page.keyboard.press(shortcut);
    await expect(leadEditor(page, "Industry")).toHaveCount(0);
  }
  for (const character of ["P", "+"]) {
    await industry.focus();
    await page.keyboard.type(character);
    await expect(leadText(page, "Industry")).toBeFocused();
    await expect(leadText(page, "Industry")).toHaveValue(character);
    await page.keyboard.type("art");
    await expect(leadText(page, "Industry")).toHaveValue(`${character}art`);
    await page.keyboard.press("Escape");
    await expect(industry).toBeFocused();
  }
  await expect(industry).toHaveAccessibleName("Industry: Retail logistics. Change");
  await leadCompany(page).pressSequentially("P+");
  await expect(leadCompany(page)).toHaveValue("P+");
  await expect(leadEditor(page, "Industry")).toHaveCount(0);
  await search(page).pressSequentially("Nusantara");
  await expect(search(page)).toHaveValue("Nusantara");
  await expect(leadEditor(page, "Industry")).toHaveCount(0);
  await search(page).fill("");
  await tick(page, "Borneo Retail").focus();
  await page.keyboard.press("Space");
  await expect(editToast(page).getByText("Moved to Active")).toBeVisible();
  await expect(leadEditor(page, "Industry")).toHaveCount(0);

  await tile(page, "Active").click();
  const product = leadCell(page, "Active example", "Products");
  await product.focus();
  await page.keyboard.type("P");
  await expect(leadEditor(page, "Products")).toHaveCount(0);
  await product.click();
  await leadText(page, "Products").fill("Unsaved Active value");
  await page.keyboard.press("Tab");
  await expect(leadEditor(page, "Products").getByRole("button", { name: "Clear" })).toBeFocused();
  expect((await storedById("clients", "pipeline", 40))?.product).toBe("POS");
});

test("L4: an offline Tab keeps the draft and retries on the same cell", async ({ page, context }) => {
  await seedLeads(page);
  await settledOnline(page);
  await leadCell(page, LONG_COMPANY, "Industry").click();
  const draft = leadText(page, "Industry");
  await draft.fill("Offline draft");
  await context.setOffline(true);
  await page.keyboard.press("Tab");
  await expect(editToast(page)).toHaveText("No connection. The change wasn't saved.");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Offline draft");
  await expect(leadEditor(page, "Desired product")).toHaveCount(0);
  expect((await storedById("clients", "pipeline", 4))?.industry).toBe("Retail logistics");
  await context.setOffline(false);
  await settledOnline(page);
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Desired product")).toBeFocused();
  await expect(editToast(page)).toHaveText("Industry updatedUndo");
  expect((await storedById("clients", "pipeline", 4))?.industry).toBe("Offline draft");
});

test("L4: repeated Tab and reopening a saving cell cannot send another write or steal focus", async ({ page }) => {
  await seedLeads(page);
  await settledOnline(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let writes = 0;
  await page.route(/127\.0\.0\.1:8180\/.*\/Write\/channel/, async (route) => {
    if (route.request().postData()?.includes("SlowIndustry")) {
      writes += 1;
      await gate;
    }
    await route.continue();
  });
  const industry = leadCell(page, LONG_COMPANY, "Industry");
  try {
    await industry.click();
    await leadText(page, "Industry").fill("SlowIndustry");
    await page.keyboard.press("Tab");
    await expect.poll(() => writes).toBe(1);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(leadText(page, "Industry")).toHaveAttribute("readonly", "");
    await expect(editToast(page)).toBeEmpty();
    await page.keyboard.press("Escape");
    await industry.click();
    await leadText(page, "Industry").fill("NewerIndustry");
    await page.keyboard.press("Tab");
    await expect(leadText(page, "Industry")).toHaveValue("NewerIndustry");
    await expect(leadEditor(page, "Desired product")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(editToast(page)).toHaveText("Industry updatedUndo");
  await expect(leadText(page, "Industry")).toBeFocused();
  expect(writes).toBe(1);
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Desired product")).toBeFocused();
  expect((await storedById("clients", "pipeline", 4))?.industry).toBe("NewerIndustry");
});

const sheetShot = (page: Page, name: string) => page.screenshot({
  path: `test-results/L4/${name}.png`,
  animations: "disabled",
  style: "nextjs-portal { display: none !important; }",
});

async function checkSheetEditor(page: Page, editor: Locator, anchor: Locator, company: string, table: boolean) {
  await expect(editor).toBeInViewport({ ratio: 1 });
  await expect(anchor).toBeInViewport({ ratio: 1 });
  await expect(anchor).toHaveAttribute("aria-expanded", "true");
  if (table) {
    const pin = (await tick(page, company).locator("..").boundingBox())!;
    expect((await anchor.boundingBox())!.x).toBeGreaterThanOrEqual(pin.x + pin.width);
    await expect(anchor).toHaveCSS("opacity", "1");
  }
  await expect.poll(async () => {
    const pop = (await editor.boundingBox())!;
    const cell = (await anchor.boundingBox())!;
    const stack = (await editToast(page).boundingBox())!;
    const separated = (a: typeof pop, b: typeof pop) => a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1 ||
      a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1;
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const bar = page.viewportSize()!.width <= 900 ? await nav.boundingBox() : null;
    const boundary = (await (table ? panel(page, "To approach") : row(page, company)).boundingBox())!;
    const headings = table ? await page.locator("[data-lead-table-head]").boundingBox() : null;
    return separated(pop, cell) && (!stack.height || (separated(pop, stack) && separated(cell, stack))) && (!bar || separated(pop, bar)) &&
      pop.x >= boundary.x && pop.x + pop.width <= boundary.x + boundary.width && (!headings || pop.y >= headings.y + headings.height);
  }).toBe(true);
}

async function checkLeadScrollEdges(page: Page) {
  await expect.poll(() => page.locator("[data-lead-table-head]").evaluate((header) => {
    const port = header.closest("[data-lead-columns]")!.getBoundingClientRect();
    const pin = [...header.children].find((child) => child.textContent === "Qualified")!.getBoundingClientRect();
    return [...header.querySelectorAll("[data-lead-column]")].every((field) => {
      const box = field.getBoundingClientRect();
      const whollyVisible = box.left >= pin.right - 1 && box.right <= port.right + 1;
      return getComputedStyle(field).opacity === (whollyVisible ? "1" : "0");
    });
  })).toBe(true);
}

async function checkLastCardAboveBars(page: Page) {
  const last = rows(page).last();
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => {
    const card = (await last.boundingBox())!;
    const toast = (await editToast(page).boundingBox())!;
    const nav = (await navigation.boundingBox())!;
    return Math.min(toast.y, nav.y) - card.y - card.height;
  }).toBeGreaterThanOrEqual(0);
}

test("L4 look: Tab reveals the right-hand editor and Shift+Tab brings back the first cell beside the pinned columns", async ({ page }) => {
  await seedLeads(page);
  await expect(leadCell(page, LONG_COMPANY, "Industry")).toBeVisible();
  for (const width of [1920, 1440, 1024, 800]) {
    await page.setViewportSize({ width, height: 900 });
    const company = LONG_COMPANY;
    if (width === 1440) {
      await leadCell(page, company, "Notes").focus();
      await leadCell(page, company, "Notes").click();
      await expect(leadText(page, "Notes")).toBeFocused();
      await checkSheetEditor(page, leadEditor(page, "Notes"), leadCell(page, company, "Notes"), company, true);
      await sheetShot(page, "pointer-baseline-1440");
      await page.keyboard.press("Escape");
    }
    await leadCell(page, company, "Planned outreach").focus();
    await leadCell(page, company, "Planned outreach").click();
    await leadEditor(page, "Planned outreach").getByLabel("Planned outreach").fill(`2027-06-${String(Math.floor(width / 80)).padStart(2, "0")}`);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("menu", { name: "Type" })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(leadText(page, "Notes")).toBeFocused();
    await expect(editToast(page)).toHaveText("Planned outreach updatedUndo");
    if (width === 800) await checkLastCardAboveBars(page);
    await checkSheetEditor(page, leadEditor(page, "Notes"), leadCell(page, company, "Notes"), company, true);
    await checkLeadScrollEdges(page);
    await page.mouse.move(0, 0);
    await sheetShot(page, `tab-right-${width}`);
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("menu", { name: "Type" })).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(leadEditor(page, "Planned outreach")).toBeVisible();
    for (const label of ["Priority", "PIC", "Lead source", "Contact details", "Contact person", "Desired product", "Industry"]) {
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByRole(label === "Priority" || label === "PIC" ? "menu" : "dialog", { name: label, exact: true })).toBeVisible();
    }
    if (width === 800) await checkLastCardAboveBars(page);
    await checkSheetEditor(page, leadEditor(page, "Industry"), leadCell(page, company, "Industry"), company, true);
    await checkLeadScrollEdges(page);
    await sheetShot(page, `shift-first-${width}`);
    await page.keyboard.press("Escape");
  }
});

test("L4 look: phone editors stay above navigation on the first and last lead", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "Uses the phone project");
  await seedLeads(page);
  const last = "Borneo Retail";
  await seedCompanies(Array.from({ length: 13 }, (_, i) => company(50 + i, {
    company: `Sheet lead ${String(i + 1).padStart(2, "0")}`, _raw: true, status: "", industry: "Telecommunications", product: "Office network",
  })));
  await seedCompanies([company(3, { company: last, _raw: true, status: "", industry: "Food service", product: "Point of sale" })]);
  await page.goto(`${LEADS_URL}&sort=company&dir=desc`);
  const first = "Sheet lead 13";
  await leadCell(page, first, "Industry").tap();
  await leadText(page, "Industry").fill("Telecom infrastructure");
  await page.keyboard.press("Tab");
  await expect(leadText(page, "Desired product")).toBeFocused();
  await expect(leadText(page, "Desired product")).toHaveCSS("word-spacing", /^(?:[1-9]\d*)(?:\.\d+)?px$/);
  await expect(editToast(page)).toHaveCSS("word-spacing", /^(?:[1-9]\d*)(?:\.\d+)?px$/);
  await expect(leadCell(page, first, "Industry")).toHaveAttribute("aria-expanded", "false");
  await checkSheetEditor(page, leadEditor(page, "Desired product"), leadCell(page, first, "Desired product"), first, false);
  await sheetShot(page, "phone-first-390");
  await page.keyboard.press("Escape");
  await expect(leadEditor(page, "Desired product")).toHaveCount(0);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const anchor = leadCell(page, last, "Desired product");
  await anchor.tap();
  await expect(leadText(page, "Desired product")).toBeFocused();
  await expect(editToast(page)).toHaveText("Industry updatedUndo");
  await checkSheetEditor(page, leadEditor(page, "Desired product"), anchor, last, false);
  await checkLastCardAboveBars(page);
  await checkSheetEditor(page, leadEditor(page, "Desired product"), anchor, last, false);
  await sheetShot(page, "phone-last-390");
});

test("L4 look: shared quick editors still fit in the other company groups", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.setTimeout(120_000); // twelve editor screenshots on desktop
  await seedAll();
  const scenes = [
    { group: "active", company: "Borneo Retail", field: "Status", role: "menu", shot: "shared-active-status" },
    { group: "deal-done", company: "Halcyon Logistics", field: "Last action", role: "dialog", shot: "shared-clients-date" },
    { group: "no-or-not-now", company: "Delta Works", field: "Reason", role: "dialog", shot: "shared-on-hold-reason" },
  ] as const;
  for (const width of isMobile ? [390] : [1920, 1440, 1024, 800]) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    for (const { group, company, field, role, shot } of scenes) {
      await page.goto(`/companies?group=${group}`);
      const cell = leadCell(page, company, field);
      await cell.click();
      const editor = page.getByRole(role, { name: field, exact: true });
      await expect(editor).toBeInViewport({ ratio: 1 });
      await expect(cell).not.toHaveAttribute("aria-expanded");
      await expect(editor).not.toHaveCSS("word-spacing", /^(?:[1-9]\d*)(?:\.\d+)?px$/);
      await page.mouse.move(0, 0);
      await sheetShot(page, `${shot}-${width}`);
    }
  }
});

// R1: the phase's cases end to end, through the screens the team uses.
test("R1: a lead added from the row, filled in with Tab, qualified, undone and qualified again keeps every field", async ({ page }) => {
  test.setTimeout(120_000);
  await seedLeads(page, false);
  await signInForLeads(page);
  const name = "Kopi Senja Roasters";
  await leadCompany(page).fill(name);
  await leadCompany(page).press("Enter");
  await expect(row(page, name)).toBeVisible();
  await expect(leadCompany(page)).toHaveValue("");
  const saved = async () => (await stored("clients", "pipeline")).find((item) => item.company === name);
  await expect.poll(saved).toMatchObject({ addedBy: TEST_LEAD_PERSON, teamPic: TEST_LEAD_PERSON });
  const { id, addedAt } = (await saved())!;
  expect(typeof addedAt).toBe("number");

  const typed: [string, string, string][] = [
    ["Industry", "industry", "Coffee"],
    ["Desired product", "product", "POS"],
    ["Contact person", "pic", "Sari Wulan"],
    ["Contact details", "contact", "sari@kopisenja.example"],
    ["Lead source", "sourcing", "Trade fair"],
  ];
  await leadCell(page, name, "Industry").click();
  for (const [label, , value] of typed) {
    await expect(leadText(page, label)).toBeFocused();
    await leadText(page, label).fill(value);
    await page.keyboard.press("Tab");
  }
  await expect(page.getByRole("menu", { name: "PIC", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const filled = { id, addedAt, addedBy: TEST_LEAD_PERSON, teamPic: TEST_LEAD_PERSON, ...Object.fromEntries(typed.map(([, key, value]) => [key, value])) };
  await expect.poll(saved).toMatchObject(filled);
  const lead = await saved();

  const move = tick(page, name);
  await move.click();
  await expect(row(page, name)).toHaveCount(0);
  await expect.poll(saved).toMatchObject({ ...filled, _raw: false, status: "Meeting Soon" });
  // The last cell's toast can still be up beside this one: Undo the move, not the edit.
  await editToast(page).locator("> div").filter({ hasText: "Moved to Active" }).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(move).toBeEnabled();
  await expect.poll(saved).toEqual(lead);
  await move.click();
  await expect(row(page, name)).toHaveCount(0);
  await expect.poll(saved).toMatchObject({ ...filled, _raw: false, status: "Meeting Soon" });
  await page.reload();
  await tile(page, "Active").click();
  await expect(row(page, name)).toBeVisible();
  expect(await stored("clients", "pipeline").then((items) => items.filter((item) => item.company === name))).toHaveLength(1);
});

test("R1: two people adding the same lead at once get two companies and both see the duplicate note", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await seedLeads(page, false);
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "UTC" });
  try {
    const second = await other.newPage();
    await second.goto(LEADS_URL);
    await signInForLeads(page);
    await signInForLeads(second, LEADS_URL, "dewi.leads@deushcs.com", "Dewi Lestari");
    const name = "Kopi Senja Roasters";
    for (const p of [page, second]) await leadCompany(p).fill(name);
    await Promise.all([page, second].map((p) => leadCompany(p).press("Enter")));
    await expect.poll(async () => (await stored("clients", "pipeline")).filter((item) => item.company === name).map((item) => item.addedBy).sort())
      .toEqual(["Dewi Lestari", TEST_LEAD_PERSON]);
    const ids = (await stored("clients", "pipeline")).filter((item) => item.company === name).map((item) => item.id);
    expect(new Set(ids).size).toBe(2);
    for (const p of [page, second]) {
      await expect(row(p, name)).toHaveCount(2);
      await leadCompany(p).fill(name);
      await expect(leadForm(p).getByText(`Already in To approach: ${name}`)).toBeVisible();
    }
  } finally {
    await other.close();
  }
});

// R1 look: To approach as the team meets it, longer than the screen, signed out and in, opened from a link.
async function seedLongLeads(page: Page) {
  const seeded = await seedLeads(page, false);
  const people = ["Maya Chen", "Dewi", "Budi Santoso", LONG_NAME];
  await seedCompanies(Array.from({ length: 18 }, (_, i) => company(10 + i, {
    company: `Lead ${String(i + 1).padStart(2, "0")} Nusantara`, _raw: true, status: "",
    addedBy: people[i % people.length], addedAt: seeded.stamp - (i + 1) * 86_400_000,
    industry: i % 3 ? "Retail" : "", sourcing: i % 2 ? "Referral" : "",
  })));
  return seeded;
}

const r1Shot = (page: Page, name: string) => page.screenshot({
  path: `test-results/R1/${name}.png`,
  animations: "disabled",
  caret: "initial",
  style: "nextjs-portal { display: none !important; }",
});

async function lastRowClear(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => {
    const last = (await rows(page).last().boundingBox())!;
    const toast = await editToast(page).boundingBox();
    const nav = await page.getByRole("navigation", { name: "Main navigation" }).boundingBox();
    const viewport = page.viewportSize()!;
    const floors = [viewport.height, ...(toast && toast.height ? [toast.y] : []), ...(nav && nav.y > viewport.height / 2 ? [nav.y] : [])];
    return Math.min(...floors) - last.y - last.height;
  }).toBeGreaterThanOrEqual(0);
}

test("R1 look: To approach at 1440px signed out and in, from a link, scrolled to the end with a toast", async ({ page }) => {
  test.setTimeout(120_000);
  await seedLongLeads(page);
  await expect(leadSignIn(page)).toBeVisible();
  await expect(row(page, "Lead 18 Nusantara")).toBeVisible();
  await page.mouse.move(1, 1);
  // An unticked lead shows an empty ring, not a tick that reads as already qualified (guide 4.6).
  await expect(tick(page, "Borneo Retail").locator("svg")).toHaveCSS("opacity", "0");
  await r1Shot(page, "out-1440");
  await signInForLeads(page);
  await page.goto(`${LEADS_URL}&sort=addedAt&dir=asc`);
  await expect(leadCompany(page)).toBeEnabled();
  await page.goto(LEADS_URL);
  await expect(leadCompany(page)).toBeEnabled();
  await expect(row(page, "Lead 18 Nusantara")).toBeVisible();
  await page.mouse.move(1, 1);
  await r1Shot(page, "in-1440");
  await tick(page, "Lead 03 Nusantara").click();
  await expect(page.getByText("Moved to Active", { exact: true })).toBeVisible();
  await page.getByText("Moved to Active", { exact: true }).hover(); // a held toast stays past its 5 seconds
  await lastRowClear(page);
  await expect(page.getByText("Moved to Active", { exact: true })).toBeVisible();
  await r1Shot(page, "in-end-toast-1440");
});

test("R1 look: To approach at 390px signed out and in, scrolled to the end with a toast", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  test.setTimeout(120_000);
  await seedLongLeads(page);
  await expect(leadSignIn(page)).toBeVisible();
  await expect(row(page, "Lead 18 Nusantara")).toBeVisible();
  await r1Shot(page, "out-390");
  await signInForLeads(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Add lead" })).toBeEnabled();
  await expect(row(page, "Lead 18 Nusantara")).toBeVisible();
  await r1Shot(page, "in-390");
  await tick(page, "Lead 03 Nusantara").click();
  await expect(page.getByText("Moved to Active", { exact: true })).toBeVisible();
  await page.getByText("Moved to Active", { exact: true }).hover(); // a held toast stays past its 5 seconds
  await lastRowClear(page);
  await expect(page.getByText("Moved to Active", { exact: true })).toBeVisible();
  await r1Shot(page, "in-end-toast-390");
});
