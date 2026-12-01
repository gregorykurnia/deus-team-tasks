// All tasks and task groups (task 3.3, guide 6.2): the list with its kind switch, filters, sort and details shown, marking done
// from the list, 100 rows at a time, and making, renaming, starring and deleting a task group.
import type { Locator, Page, TestInfo } from "@playwright/test";
import { test, expect } from "./fixtures";
import { company, isoDay, seedCompanies, seedGroups, seedTasks, storedById, stored, task } from "./data";

// Writes are refused until the app has reached the server. The live status sits in the side bar (hidden on phones).
async function waitUntilLive(page: Page) {
  await expect(page.getByText("Live, everyone's up to date").first()).toBeAttached();
}

const rows = (page: Page) => page.getByRole("article");
const toasts = (page: Page) => page.getByRole("status").filter({ has: page.locator("span") });
const filter = (page: Page, name: string | RegExp) => page.getByRole("toolbar", { name: "Filter and sort" }).getByRole("button", { name });
const kinds = (page: Page) => page.getByRole("group", { name: "Kind of work" });
const search = (page: Page) => page.getByRole("searchbox", { name: /^Search/ });

async function seedMixed() {
  await seedCompanies([company(1, { company: "Pelita Foods", status: "To Follow Up" }), company(2, { company: "Halcyon Logistics", status: "Client / Partner Done Deal" })]);
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  await seedTasks([
    task("late", { task: "Chase the invoice", endDate: isoDay(-2), linkedClientId: 1, lastActionDate: isoDay(-20), taskType: "Follow Up" }),
    task("quote", { task: "Send the quote", endDate: isoDay(2), linkedClientId: 2, lastActionDate: isoDay(-1) }),
    task("hire", { task: "Book interviews", endDate: isoDay(10), taskGroup: "Hiring" }),
    task("loose", { task: "Plan the offsite" }),
    task("done1", { task: "Order the chairs", completed: true, completedAt: Date.now() - 86_400_000 }),
  ]);
}

const longResponsible = "Alexandra Gabrielle Montgomery-Winterbottom";
const responsibleMenu = (page: Page) => page.getByRole("menu", { name: "Responsible" });

async function seedResponsible() {
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  await seedTasks([
    task("brief", { task: "Review hiring brief", responsible: ["Maya Chen", "William"], taskGroup: "Hiring", endDate: isoDay(1) }),
    task("calls", { task: "Schedule calls", responsible: ["Maya Chen"], taskGroup: "Hiring", endDate: isoDay(2) }),
    task("notes", { task: "Send meeting notes", responsible: ["maya chen"], endDate: isoDay(3) }),
    task("budget", { task: "Draft the budget", informed: [{ name: "Maya Chen" }], taskGroup: "Hiring", endDate: isoDay(4) }),
    task("checklist", { task: "Update the checklist", responsible: [longResponsible], endDate: isoDay(5) }),
    task("done-maya", { task: "Share the agenda", responsible: ["Maya Chen"], completed: true, completedAt: Date.now() }),
    task("done-william", { task: "Share the slides", responsible: ["William"], completed: true, completedAt: Date.now() }),
  ]);
}

function responsibleChoice(page: Page, name: string, count: number) {
  return responsibleMenu(page).getByRole("menuitemradio", { name: `${name} (${count})`, exact: true });
}

async function expectResponsibleEllipsis(label: Locator) {
  await expect(label).toHaveCSS("text-overflow", "ellipsis");
  expect(await label.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
}

function responsibleLook(page: Page, info: TestInfo, name: string) {
  return page.screenshot({
    path: info.outputPath(`T1-review-${page.viewportSize()!.width}-responsible-${name}.png`),
    animations: "disabled",
    style: "nextjs-portal { display: none; }",
  });
}

async function expectAlignedResponsibleCounts(page: Page) {
  const counts = responsibleMenu(page).getByText(/^\s*\([\d,]+\)\s*$/);
  await expect(counts).toHaveCount(4);
  const edges = await counts.evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().right));
  expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
}

function mayaRow(page: Page, title: string) {
  return rows(page).filter({ has: page.getByRole("link", { name: title, exact: true }) })
    .getByRole("img", { name: "Responsible: Maya Chen", exact: true });
}

test("T1: Responsible filters tasks in All, a group and Done, and survives reload", async ({ page }, info) => {
  test.setTimeout(90_000); // Several cold routes and reloads share this flow.
  await seedResponsible();
  const titles = () => rows(page).getByRole("link", { name: /^(Review hiring brief|Schedule calls|Send meeting notes|Draft the budget|Update the checklist|Share the agenda|Share the slides)$/ });
  const pick = async (name: string, count: number) => {
    await filter(page, /^Responsible/).click();
    await responsibleChoice(page, name, count).click();
  };
  const clear = () => filter(page, "Clear the responsible filter").click();
  const mayaTasks = ["Review hiring brief", "Schedule calls", "Send meeting notes"];
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(5);
  await expect(mayaRow(page, "Send meeting notes")).toBeVisible();
  const select = filter(page, "Select");
  const details = filter(page, "Details shown");
  await expect(select).toBeVisible();
  await expect(details).toBeVisible();
  expect((await select.boundingBox())!.y).toBe((await details.boundingBox())!.y);
  await filter(page, "Responsible").click();
  const choices = responsibleMenu(page).getByRole("menuitemradio");
  const names = ["Anyone or no one", "Maya Chen (3)", `${longResponsible} (1)`, "William (1)", "No one yet (1)"];
  await expect(choices).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(choices.nth(index)).toHaveAccessibleName(name);
  await expectAlignedResponsibleCounts(page);
  await expectResponsibleEllipsis(responsibleMenu(page).getByText(longResponsible, { exact: true }));
  await responsibleLook(page, info, "menu");
  await responsibleChoice(page, "Maya Chen", 3).click();
  await expect(titles()).toHaveText(mayaTasks);
  await expect(page.getByText(/^3 of 5 open tasks/)).toBeVisible();
  await expect(page).toHaveURL(/resp=Maya\+Chen/);
  await page.reload();
  await expect(titles()).toHaveText(mayaTasks);
  await expect(filter(page, /^Responsible\s*Maya Chen$/)).toBeVisible();

  await filter(page, "Select").click();
  const selection = page.getByRole("region", { name: "Selected tasks" });
  await selection.getByRole("button", { name: "Select all 3" }).click();
  await expect(selection).toContainText("All 3 selected");
  await expect(rows(page).getByRole("checkbox", { checked: true })).toHaveCount(3);
  await filter(page, "Selecting").click();
  await clear();
  await expect(rows(page)).toHaveCount(5);
  await expect(page).toHaveURL("/tasks");
  await pick("Maya Chen", 3);
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(rows(page)).toHaveCount(5);
  await expect(page).toHaveURL("/tasks");

  await pick("No one yet", 1);
  await expect(page).toHaveURL(/resp=-$/);
  await page.reload();
  await expect(titles()).toHaveText(["Draft the budget"]);
  await expect(filter(page, /^Responsible\s*No one yet$/)).toBeVisible();

  await page.goto("/tasks/groups/g1");
  await expect(rows(page)).toHaveCount(3);
  await pick("Maya Chen", 2);
  await expect(titles()).toHaveText(mayaTasks.slice(0, 2));
  await expect(page).toHaveURL(/groups\/g1\?resp=Maya\+Chen/);

  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole("group", { name: "Open, parked or done" }).getByRole("button", { name: "Done" }).click();
  await expect(rows(page)).toHaveCount(2);
  await pick("Maya Chen", 1);
  await expect(titles()).toHaveText(["Share the agenda"]);
  await expect(page).toHaveURL(/view=done&resp=Maya\+Chen/);

  await page.goto(`/tasks?${new URLSearchParams({ resp: longResponsible })}`);
  await expect(titles()).toHaveText(["Update the checklist"]);
  await expectResponsibleEllipsis(filter(page, /^Responsible/).getByText(longResponsible, { exact: true }));
  await responsibleLook(page, info, "long-link");
  await page.goto("/tasks?resp=Someone+who+left");
  await expect(page.getByText(/Nothing matches these filters/)).toBeVisible();
  await expect(filter(page, /^Responsible\s*Someone who left$/)).toBeVisible();
  await responsibleLook(page, info, "no-match");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(rows(page)).toHaveCount(5);
});

test("T1: the Responsible menu and clear button fit on a phone", { tag: "@phone" }, async ({ page, isMobile }, info) => {
  test.skip(!isMobile, "The filter row scrolls sideways on phones.");
  await seedResponsible();
  const withinPhone = async (target: Locator) => {
    await expect(target).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  };

  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(5);
  await filter(page, "Responsible").tap();
  await withinPhone(responsibleMenu(page));
  await expectAlignedResponsibleCounts(page);
  await expectResponsibleEllipsis(responsibleMenu(page).getByText(longResponsible, { exact: true }));
  await responsibleLook(page, info, "menu");
  await responsibleChoice(page, "Maya Chen", 3).tap();
  await expect(rows(page)).toHaveCount(3);
  await withinPhone(filter(page, /^Responsible\s*Maya Chen$/));
  await withinPhone(filter(page, "Clear the responsible filter"));
  await responsibleLook(page, info, "maya");

  // R1: a height-only resize (a phone's address bar) leaves the filter row where the user scrolled it.
  const toolbar = page.getByRole("toolbar", { name: "Filter and sort" });
  const scrolledToEnd = await toolbar.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft;
  });
  expect(scrolledToEnd).toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await toolbar.evaluate((el) => el.scrollLeft)).toBe(scrolledToEnd);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.setViewportSize({ width: 320, height: 720 });
  await withinPhone(filter(page, "Clear the responsible filter"));
  await filter(page, /^Responsible\s*Maya Chen$/).tap();
  await withinPhone(responsibleMenu(page));
  await expectAlignedResponsibleCounts(page);
  await responsibleLook(page, info, "menu");
  await responsibleChoice(page, longResponsible, 1).tap();
  await expect(rows(page)).toHaveCount(1);
  await withinPhone(filter(page, "Clear the responsible filter"));
  await expectResponsibleEllipsis(filter(page, /^Responsible/).getByText(longResponsible, { exact: true }));
  await responsibleLook(page, info, "long");
});

test("T1: Responsible spelling stays consistent in a group, Parked and Done", { tag: "@phone" }, async ({ page, isMobile }, info) => {
  test.setTimeout(90_000);
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  const scenes = [
    { name: "group", url: "/tasks/groups/g1", fields: { taskGroup: "Hiring" } },
    { name: "parked", url: "/tasks?view=parked", fields: { parkedAt: Date.now() } },
    { name: "done", url: "/tasks?view=done", fields: { completed: true, completedAt: Date.now() } },
  ];
  await seedTasks(scenes.flatMap(({ name, fields }) => [
    task(`${name}-brief`, { ...fields, task: "Review the brief", endDate: isoDay(1), responsible: ["Maya Chen"] }),
    task(`${name}-notes`, { ...fields, task: "Send the notes", endDate: isoDay(2), responsible: ["maya chen"] }),
  ]));

  for (const { name, url } of scenes) {
    await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.goto(url);
    await expect(rows(page)).toHaveCount(2);
    await expect(mayaRow(page, "Review the brief")).toBeVisible();
    await expect(mayaRow(page, "Send the notes")).toBeVisible();
    await responsibleLook(page, info, name);
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 720 });
      await expect(mayaRow(page, "Send the notes")).toBeVisible();
      await responsibleLook(page, info, name);
    }
  }
});

test("W5, W6: open tasks by deadline with a count per kind, and the kind switch narrows them", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await expect(page.getByText("4 open tasks").first()).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).first()).toContainText("Chase the invoice");
  await expect(rows(page).last()).toContainText("Plan the offsite"); // no deadline goes last
  await expect(kinds(page).getByRole("button", { name: /^All\s*4$/ })).toBeVisible();
  await expect(kinds(page).getByRole("button", { name: /^Clients\s*1$/ })).toBeVisible();
  await kinds(page).getByRole("button", { name: /^Clients/ }).click();
  await expect(page).toHaveURL(/kind=client/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Send the quote");
  await expect(page.getByText("1 open task", { exact: true })).toBeVisible();
});

test("W8: a link from Today lands on the filtered list", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks?due=overdue");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Chase the invoice");
  await expect(filter(page, /^Due\s*Overdue/)).toBeVisible();
  await expect(page.getByText(/of 4 open tasks/)).toBeVisible();
  await filter(page, "Clear the due filter").click();
  await expect(rows(page)).toHaveCount(4);
  await expect(page).toHaveURL("/tasks");
});

test("W9: 'No action for' counts company tasks, and says when none has gone that long", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks?idle=14");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Chase the invoice");
  await filter(page, /^No action for/).click();
  await page.getByRole("menuitemradio", { name: "30 days or more" }).click();
  await expect(page.getByRole("heading", { name: "Nothing has gone 30 days without action" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(rows(page)).toHaveCount(4);
});

test("W6: search and the task type narrow the list, and nothing matching says so", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(4); // typing before the page is ready would be lost
  await search(page).fill("pelita");
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/q=pelita/);
  await expect(page.getByText(/^1 of 4 open tasks/)).toBeVisible();
  await search(page).fill("budget");
  await expect(page.getByRole("heading", { name: "No tasks match" })).toBeVisible();
  await expect(page.getByText("Nothing open matches “budget”.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(search(page)).toHaveValue("");
  await filter(page, /^Type/).click();
  await page.getByRole("menuitemradio", { name: "Follow Up" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(filter(page, /^Type\s*Follow Up/)).toBeVisible();
});

test("D3: sorting from the menu puts empty values last whichever way round", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(4);
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Description" }).click();
  await expect(filter(page, /^Sort\s*Description, A to Z/)).toBeVisible();
  await expect(rows(page).first()).toContainText("Book interviews");
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Z to A" }).click();
  await expect(rows(page).first()).toContainText("Send the quote");
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Deadline" }).click();
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Latest first" }).click();
  await expect(rows(page).first()).toContainText("Book interviews");
  await expect(rows(page).last()).toContainText("Plan the offsite");
});

test("N32: the list always opens by deadline, earliest first: a reload drops a picked sort, and Prospects open the same way", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(4);
  await filter(page, /^Sort/).click();
  await page.getByRole("menuitemradio", { name: "Latest first" }).click();
  await expect(rows(page).first()).toContainText("Book interviews");
  await page.reload();
  await expect(filter(page, /^Sort\s*Deadline, earliest first/)).toBeVisible();
  await expect(rows(page).first()).toContainText("Chase the invoice");
  await expect(rows(page).last()).toContainText("Plan the offsite");
  await expect(page).not.toHaveURL(/sort=|dir=/);
  await page.goto("/tasks?kind=prospect&sort=end&dir=desc");
  await expect(filter(page, /^Sort\s*Deadline, earliest first/)).toBeVisible();
  await expect(page).toHaveURL("/tasks?kind=prospect");
});

test("W15: details shown are chosen from a menu and remembered on this device", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(4);
  await expect(page.locator('[data-col="touch"]')).toHaveCount(0);
  await filter(page, "Details shown").click();
  await page.getByRole("menuitemcheckbox", { name: "Touch point" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Touch point" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-col="touch"]').first()).toBeAttached();
  await page.reload();
  await expect(page.locator('[data-col="touch"]').first()).toBeAttached();
  await filter(page, "Details shown").click();
  await page.getByRole("menuitem", { name: "Reset to the default" }).click();
  await expect(page.locator('[data-col="touch"]')).toHaveCount(0);
});

test("R2.F2: Tasks fits the default columns at 1280 px and scrolls when extra details need room", async ({ page }) => {
  await seedMixed();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/tasks?due=overdue");
  await expect(rows(page)).toHaveCount(1);
  const first = rows(page).first();
  const last = first.locator('[data-col="resp"]');
  const table = page.locator('[class*="listWrap"]');
  await expect(last).toBeVisible();

  const layout = () => table.evaluate((scrollArea) => ({
    viewport: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    tableRight: scrollArea.getBoundingClientRect().right,
    scrollRoom: scrollArea.scrollWidth - scrollArea.clientWidth,
  }));
  const initial = await layout();
  const cell = (await last.boundingBox())!;
  expect(initial.pageWidth).toBe(initial.viewport);
  expect(initial.tableRight).toBeLessThanOrEqual(initial.viewport);
  expect(cell.x + cell.width).toBeLessThanOrEqual(initial.tableRight);
  expect(initial.scrollRoom).toBe(0);
  const lastAction = first.locator('[data-col="last"]');
  const warning = lastAction.getByText("No action for 20 days");
  await expect(warning).toBeVisible();
  expect(await lastAction.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  const badge = first.locator('[data-col="end"] [class*="pillBox"]');
  const badgeRight = await badge.evaluate((node) => node.getBoundingClientRect().right);
  const warningLeft = await warning.evaluate((node) => node.getBoundingClientRect().left);
  expect(warningLeft - badgeRight).toBeGreaterThanOrEqual(4);

  await filter(page, "Details shown").click();
  await page.getByRole("menuitemcheckbox", { name: "Key points" }).click();
  await page.keyboard.press("Escape");
  const key = first.locator('[data-col="key"]');
  await expect(key).toBeAttached();
  const expanded = await layout();
  expect(expanded.pageWidth).toBe(expanded.viewport);
  expect(expanded.scrollRoom).toBeGreaterThan(0);
  await table.evaluate((scrollArea) => { scrollArea.scrollLeft = scrollArea.scrollWidth; });
  await expect(key).toBeInViewport({ ratio: 1 });
  await expect(first.getByRole("link", { name: "Chase the invoice" })).toBeInViewport();
});

test("D2: marking done in the list writes it, the row leaves, and Undo puts it back", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await waitUntilLive(page);
  await page.getByRole("button", { name: "Mark done: Plan the offsite" }).click();
  await expect(toasts(page).getByText("Marked done")).toBeVisible();
  await expect(rows(page).filter({ hasText: "Plan the offsite" })).toHaveCount(0);
  const saved = await storedById("tasks", "tasks", "loose");
  expect(saved).toMatchObject({ completed: true });
  expect(typeof saved?.completedAt).toBe("number");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(rows(page).filter({ hasText: "Plan the offsite" })).toHaveCount(1);
  await expect.poll(async () => (await storedById("tasks", "tasks", "loose"))?.completed).toBe(false);
});

test("4.9 on All tasks: a detail changes from its cell without opening the task, with Undo", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await waitUntilLive(page);
  const row = rows(page).filter({ hasText: "Plan the offsite" });

  await row.getByRole("button", { name: /^Task type: .*\. Change$/ }).click();
  await page.getByRole("menu", { name: "Task type" }).getByRole("menuitemradio", { name: "Finalize Scheduling" }).click();
  await expect(toasts(page).getByText("Task type updated")).toBeVisible();
  await expect.poll(async () => (await storedById("tasks", "tasks", "loose"))?.taskType).toBe("Finalize Scheduling");
  await expect(row.getByRole("button", { name: "Task type: Finalize Scheduling. Change" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Task" })).toHaveCount(0);
  const before = (await storedById("tasks", "tasks", "loose"))?.endDate;

  await row.getByRole("button", { name: /^Deadline: .*\. Change$/ }).click();
  await page.getByRole("dialog", { name: "Deadline" }).getByRole("button", { name: "In a week" }).click();
  await expect(toasts(page).getByText("Deadline updated")).toBeVisible();
  await expect.poll(async () => (await storedById("tasks", "tasks", "loose"))?.endDate).toBe(isoDay(7));
  await toasts(page).getByRole("button", { name: "Undo" }).last().click();
  await expect.poll(async () => (await storedById("tasks", "tasks", "loose"))?.endDate).toBe(before);
});

test("4.9 on a phone: a detail on a task's card changes from a tap, without opening the task", { tag: "@phone" }, async ({ page, isMobile }) => {
  test.skip(!isMobile, "The card is the phone's.");
  await seedMixed();
  await page.goto("/tasks");
  await waitUntilLive(page);
  const card = rows(page).filter({ hasText: "Chase the invoice" });
  await card.getByRole("button", { name: "Task type: Follow Up. Change" }).tap();
  await page.getByRole("menu", { name: "Task type" }).getByRole("menuitemradio", { name: "Our Action" }).tap();
  await expect(toasts(page).getByText("Task type updated")).toBeVisible();
  await expect.poll(async () => (await storedById("tasks", "tasks", "late"))?.taskType).toBe("Our Action");
  await expect(page.getByRole("dialog", { name: "Task" })).toHaveCount(0);
});

test("N26: a column is dragged wider from its head, remembered on this device, and goes back on a double-click or from Details shown", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(4);
  const handle = page.getByRole("separator", { name: "Deadline width" });
  const cellWidth = async () => (await rows(page).first().locator('[data-col="end"]').boundingBox())!.width;
  const before = await cellWidth();

  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(cellWidth).toBeCloseTo(before + 80, 0);
  await expect(handle).toHaveAttribute("aria-valuenow", "198"); // 118px to start with

  await page.reload();
  await expect.poll(cellWidth).toBeCloseTo(before + 80, 0);
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(cellWidth).toBeCloseTo(before + 90, 0);
  await expect(handle).toHaveAttribute("aria-valuenow", "208");

  await handle.dblclick();
  await expect.poll(cellWidth).toBeCloseTo(before, 0);
  await expect(handle).toHaveAttribute("aria-valuenow", "118");

  await page.getByRole("separator", { name: "Description width" }).focus();
  await page.keyboard.press("ArrowLeft");
  await filter(page, "Details shown").click();
  await page.getByRole("menuitem", { name: "Reset column widths" }).click();
  await filter(page, "Details shown").click();
  await expect(page.getByRole("menuitem", { name: "Reset to the default" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Reset column widths" })).toHaveCount(0);
});

test("status: In Progress set in the task, shown on its row and found with the Status filter; Done moves it to Done, with Undo", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks");
  await waitUntilLive(page);
  const status = (name: string) => page.getByRole("dialog", { name: "Task" }).getByRole("group", { name: "Status" }).getByRole("button", { name });

  await page.getByRole("link", { name: "Plan the offsite" }).click();
  await expect(status("To Do")).toHaveAttribute("aria-pressed", "true");
  await status("In Progress").click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toasts(page).getByText("Moved to In Progress")).toBeVisible();
  await expect(rows(page).filter({ hasText: "Plan the offsite" })).toContainText("In Progress");
  expect(typeof (await storedById("tasks", "tasks", "loose"))?.startedAt).toBe("number");

  await filter(page, /^Status/).click();
  await page.getByRole("menuitemradio", { name: "In Progress" }).click();
  await expect(page).toHaveURL(/status=in-progress/);
  await expect(rows(page)).toHaveCount(1);
  await filter(page, /^Status/).click();
  await page.getByRole("menuitemradio", { name: "To Do" }).click();
  await expect(rows(page)).toHaveCount(3);
  await filter(page, "Clear the status filter").click();
  await expect(rows(page)).toHaveCount(4);

  await page.getByRole("link", { name: "Plan the offsite" }).click();
  await status("Done").click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toasts(page).getByText("Moved to Done")).toBeVisible();
  await expect(rows(page).filter({ hasText: "Plan the offsite" })).toHaveCount(0);
  expect(await storedById("tasks", "tasks", "loose")).toMatchObject({ completed: true });
  await toasts(page).getByRole("button", { name: "Undo" }).last().click(); // the In Progress toast may still be showing
  await expect(rows(page).filter({ hasText: "Plan the offsite" })).toContainText("In Progress");
});

test("W10: finished tasks show most recent first, and an undated finish is under 'any time' (N1)", async ({ page }) => {
  await seedTasks([
    task("a", { task: "Finished yesterday", completed: true, completedAt: Date.now() - 86_400_000 }),
    task("b", { task: "Finished last month", completed: true, completedAt: Date.now() - 20 * 86_400_000 }),
    task("c", { task: "Finished long ago, no date", completed: true }),
    task("d", { task: "Still open" }),
  ]);
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(1); // the page is ready once it shows its tasks
  await page.getByRole("group", { name: "Open, parked or done" }).getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/view=done/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Finished yesterday");
  await expect(rows(page)).toContainText("Done yesterday");
  await expect(page.getByText(/1 task finished in the last 7 days/)).toBeVisible();
  await filter(page, /^Finished/).click();
  await page.getByRole("menuitemradio", { name: "In the last 30 days" }).click();
  await expect(rows(page)).toHaveCount(2);
  await filter(page, /^Finished/).click();
  await page.getByRole("menuitemradio", { name: "Any time" }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Finished yesterday");
  await expect(rows(page).last()).toContainText("Finished long ago, no date");
});

test("W10: marking a finished task not done moves it back to the open tasks", async ({ page }) => {
  await seedTasks([task("a", { task: "Order the chairs", completed: true, completedAt: Date.now() - 86_400_000 })]);
  await page.goto("/tasks?view=done");
  await waitUntilLive(page);
  await page.getByRole("button", { name: "Mark not done: Order the chairs" }).click();
  await expect(toasts(page).getByText("Moved back to open tasks")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect(await storedById("tasks", "tasks", "a")).toMatchObject({ completed: false });
});

test("5.7: a long list shows 100 rows, then 100 more", async ({ page }) => {
  await seedTasks(Array.from({ length: 230 }, (_, i) => task(`t${i}`, { task: `Task number ${i}`, endDate: isoDay(i % 50) })));
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(100);
  await expect(page.getByText("Showing 100 of 230")).toBeVisible();
  await page.getByRole("button", { name: "Show 100 more" }).click();
  await expect(rows(page)).toHaveCount(200);
  await page.getByRole("button", { name: "Show 30 more" }).click();
  await expect(rows(page)).toHaveCount(230);
  await expect(page.getByText(/^Showing/)).toHaveCount(0);
});

test("nothing yet: an empty list says how to start, and quick capture adds the first task", async ({ page }) => {
  await page.goto("/tasks");
  await waitUntilLive(page);
  await expect(page.getByRole("heading", { name: "Nothing on the list yet" })).toBeVisible();
  await page.getByRole("textbox", { name: "New task" }).fill("Book the interview room");
  await page.getByRole("textbox", { name: "New task" }).press("Enter");
  await expect(toasts(page).getByText("Task added")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  const all = await stored("tasks", "tasks");
  expect(all[0]).toMatchObject({ task: "Book the interview room" });
});

test("W11: a task group is made from a name, with a star if wanted, and opens on its own page", async ({ page }) => {
  await page.goto("/tasks?newGroup=1");
  await waitUntilLive(page);
  const dialog = page.getByRole("dialog", { name: "New task group" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByRole("button", { name: "Mark as important" }).click();
  await dialog.getByLabel("Name").fill("Office move");
  await dialog.getByLabel("Name").press("Enter");
  await expect(page).toHaveURL(/\/tasks\/groups\//);
  await expect(page.getByRole("heading", { level: 1, name: "Office move" })).toBeVisible();
  await expect(toasts(page).getByText("Group “Office move” created")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nothing in Office move yet" })).toBeVisible();
  const groups = await stored("tasks", "taskGroups");
  expect(groups).toHaveLength(1);
  expect(groups[0]).toMatchObject({ name: "Office move", starred: true });
});

test("5.5: a group needs a name that isn't taken, ignoring case, and nothing is made until it is", async ({ page }) => {
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  await page.goto("/tasks?newGroup=1");
  await waitUntilLive(page);
  const dialog = page.getByRole("dialog", { name: "New task group" });
  await dialog.getByRole("button", { name: "Create group" }).click();
  await expect(dialog.getByText("Give the group a name.")).toBeVisible();
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("  hiring ");
  await dialog.getByRole("button", { name: "Create group" }).click();
  await expect(dialog.getByText("There's already a group called “hiring”. Pick another name.")).toBeVisible();
  await expect(dialog.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("Name").fill("Hiring plans");
  await expect(dialog.getByText(/already a group/)).toHaveCount(0);
  expect(await stored("tasks", "taskGroups")).toHaveLength(1);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/tasks");
});

test("W11: a group's page lists its own tasks, adds new ones to it, and has no kind switch", async ({ page }) => {
  await seedMixed();
  await page.goto("/tasks/groups/g1");
  await waitUntilLive(page);
  await expect(page.getByRole("heading", { level: 1, name: "Hiring" })).toBeVisible();
  await expect(page.getByText("1 open task").first()).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Book interviews");
  await expect(kinds(page)).toHaveCount(0);
  await page.getByRole("textbox", { name: "New task" }).fill("Draft the job post");
  await page.getByRole("textbox", { name: "New task" }).press("Enter");
  await expect(toasts(page).getByText("Task added")).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  const added = (await stored("tasks", "tasks")).find((t) => t.task === "Draft the job post");
  expect(added).toMatchObject({ taskGroup: "Hiring" });
  await expect(search(page)).toHaveAccessibleName("Search this group");
});

test("W11: a group is starred from its header", async ({ page }) => {
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  await page.goto("/tasks/groups/g1");
  await waitUntilLive(page);
  await page.getByRole("button", { name: "Important" }).click();
  await expect(toasts(page).getByText("Marked as important")).toBeVisible();
  expect(await storedById("tasks", "taskGroups", "g1")).toMatchObject({ starred: true });
  await expect(page.getByRole("button", { name: "Important" })).toHaveAttribute("aria-pressed", "true");
});

test("W11: renaming a group renames it on its tasks too", async ({ page }) => {
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  await seedTasks([task("a", { task: "Book interviews", taskGroup: "Hiring" }), task("b", { task: "Plan the offsite" })]);
  await page.goto("/tasks/groups/g1");
  await waitUntilLive(page);
  await page.getByRole("button", { name: "Options for Hiring" }).click();
  await page.getByRole("menuitem", { name: "Rename group" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename task group" });
  await expect(dialog.getByLabel("Name")).toHaveValue("Hiring");
  await dialog.getByLabel("Name").fill("Recruiting");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(toasts(page).getByText("Group renamed")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Recruiting" })).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(await storedById("tasks", "taskGroups", "g1")).toMatchObject({ name: "Recruiting" });
  expect(await storedById("tasks", "tasks", "a")).toMatchObject({ taskGroup: "Recruiting" });
  expect((await storedById("tasks", "tasks", "b"))?.taskGroup).toBeUndefined();
});

test("W11: deleting a group asks first, and its tasks stay, ungrouped", async ({ page }) => {
  await seedGroups([{ id: "g1", name: "Hiring", order: 1 }]);
  await seedTasks([task("a", { task: "Book interviews", taskGroup: "Hiring" }), task("b", { task: "Old interview", taskGroup: "Hiring", completed: true })]);
  await page.goto("/tasks/groups/g1");
  await waitUntilLive(page);
  await page.getByRole("button", { name: "Options for Hiring" }).click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Delete “Hiring”?" });
  await expect(confirm).toContainText("Its 2 tasks stay and become ungrouped. Company tasks keep their companies.");
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(await stored("tasks", "taskGroups")).toHaveLength(1);
  await page.getByRole("button", { name: "Options for Hiring" }).click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete group" }).click();
  await expect(page).toHaveURL(/\/tasks\?kind=internal/);
  await expect(toasts(page).getByText("Group “Hiring” deleted. Its tasks are now ungrouped.")).toBeVisible();
  expect(await stored("tasks", "taskGroups")).toHaveLength(0);
  expect((await storedById("tasks", "tasks", "a"))?.taskGroup).toBeUndefined();
  expect((await storedById("tasks", "tasks", "b"))?.taskGroup).toBeUndefined();
  await expect(rows(page).filter({ hasText: "Book interviews" })).toHaveCount(1);
});

test("a task group that isn't there any more says so, and points to All tasks (N7)", async ({ page }) => {
  await page.goto("/tasks/groups/nope");
  await expect(page.getByRole("heading", { name: "This task group isn't there any more" })).toBeVisible();
  await page.getByRole("link", { name: "All tasks" }).last().click();
  await expect(page).toHaveURL("/tasks");
});

test("A3: going offline shows the banner over the list, which keeps its tasks", async ({ page, context }) => {
  await seedMixed();
  await page.goto("/tasks");
  await expect(rows(page)).toHaveCount(4);
  await waitUntilLive(page);
  await context.setOffline(true);
  await expect(page.getByText("No connection.", { exact: false }).first()).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Mark done: Plan the offsite" }).click();
  await expect(toasts(page).getByText("No connection. The task wasn't marked done.")).toBeVisible();
  await expect(rows(page).filter({ hasText: "Plan the offsite" })).toHaveCount(1);
});
