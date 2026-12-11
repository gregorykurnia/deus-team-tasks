// Companies (task 3.8, guide 6.5, 4.9, 4.10): the four group tiles, where to act on Active, filters, sort, search with
// "found in other groups", the list's empty and loading states, and qualification from To approach.
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { company, isoDay, seedCompanies, settledOnline, stored, storedById } from "./data";
import { seed } from "../support/emulator";
import { addDays, jakartaDateTime, shortDate, weekdayDate } from "../../lib/dates";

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
const CONTACT_DETAILS = "+62 812 5555 1234, maya@juniper.example, linkedin.com/in/maya-at-juniper";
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

  const scrollRight = page.getByRole("button", { name: "Scroll columns right" });
  const scrollLeft = page.getByRole("button", { name: "Scroll columns left" });
  await expect(wrap).toHaveCSS("mask-image", /linear-gradient/);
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
  const commit = /127\.0\.0\.1:8180\/v1\/projects\/[^?]+\/documents:commit(?:\?|$)/;
  await page.route(commit, (route) => route.fulfill({
    status: 403,
    headers: { "Access-Control-Allow-Origin": "*" },
    json: { error: { code: 403, status: "PERMISSION_DENIED", message: "Qualification refused for this test" } },
  }));
  await move.click();
  await expect(page.getByText("The company couldn’t be moved to Active. Try again.")).toBeVisible();
  await expect(move).toBeEnabled();
  await expect.poll(saved).toMatchObject({ _raw: true, status: "", date });
  await page.unroute(commit);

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
const clientCreateCommit = /127\.0\.0\.1:8180\/v1\/projects\/deus-client-tracker\/databases\/[^/]+\/documents:commit(?:\?|$)/;

async function signInForLeads(page: Page, next = LEADS_URL) {
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { configurable: true, get: () => "denied" }));
  await seed("tasks", "people", [{ id: TEST_LEAD_EMAIL, email: TEST_LEAD_EMAIL, name: TEST_LEAD_PERSON, active: true }]);
  await leadSignIn(page).click();
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByRole("textbox", { name: "Work email" }).fill(TEST_LEAD_EMAIL);
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  const code = (await stored("tasks", "_fakeMail")).find((mail) => mail.to === TEST_LEAD_EMAIL)?.code;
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
  await page.route(clientCreateCommit, (route) => route.fulfill({
    status: 403,
    headers: { "Access-Control-Allow-Origin": "*" },
    json: { error: { code: 403, status: "PERMISSION_DENIED", message: "Lead creation refused for this test" } },
  }));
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
