# Prospects: a leads sheet the team types into

Prepared 2026-12-11 for `autorun all`. Details and every settled default are in the brief,
[`implementation/leads-sheet.md`](implementation/leads-sheet.md). The previous plan (Responsible filter) is
[archived](implementation/responsible-filter-plan-2026-12-01.md).

## Outcome

The owner asked (2026-12-11) for a sheet-like place where the signed-in team types in new prospects, with columns that
fill themselves (who added it, as an avatar with their name on hover, and when) and a column that sends a lead on to
the prospect list. With this plan, **To approach** on the Prospects page becomes that sheet: a quick-add row at the top
(Company, Industry, Desired product, Contact person, Contact details, Lead source; Tab between them, Enter saves),
**Added by** and **Added on** columns on every new company, and a **Qualified** tick that moves the lead to Active
with Undo. Every column is filled in on the list itself: Tab saves a cell and opens the next, like a sheet.

## Before the run

- [x] Owner approves this plan (2026-12-11), including the main choice: leads live in **To approach** (one list) rather than a
  new separate tab with its own data. Every other open question has a default in the brief's **Settled defaults**.

## Run rules

- Read only this file, the brief, and the guide sections a row names in `redesign/design/design-guide.md`. No
  brainstorming and no questions.
- One task per session, on `staging`. Commit and push each task with its row ticked in the same commit.
- Tests use the emulators only. Never call production. No production data or settings change in this plan.

## Phase 1: Leads sheet

| ID | Task | Pick | Done |
|---|---|---|---|
| L1 | Data only, nothing on screen changes: `addedBy`/`addedAt` stamped on every new company (app `addCompany`, chat's create in `lib/companyChatServer.ts`: `addedAt` only); the `contact` key; the cell values, sort and CSV export of the two in `lib/companyView.ts` and `lib/exportCsv.ts`; a `qualifyCompany` write (To approach → Active, with Undo) in `lib/companyWrites.ts`. Unit and data tests. [no look] | Sol Max | 2026-12-11 · Done |
| L2 | To approach list: field types, defaults, labels, the one-time leads order (`toApproachLayout`) and widths in `lib/companySettingsModel.ts` and the list's CSS; the Added by avatar cell (focusable, native tooltip, name beside it on phone cards), the Added on cell, the Qualified tick column right after Company with its toast and Undo, newest-first default sort; tests in `tests/smoke/companies-screen.spec.ts`. Guide 4.9 and 6.5. [look] | Sol xHigh | 2026-12-11 · Done |
| L3 | Quick-add row (sign-in gate, Tab and Enter, suggestions, duplicate note, saving and failure states), the phone "Add lead" button and the New company sheet's Contact details field; smoke tests including one tagged `@phone`; the open item and N45. Guide 4.9, 4.11, 5.11. [look] | Sol xHigh | 2026-12-11 · Done |
| L4 | Sheet-style typing in To approach: Tab and Shift+Tab save and move between cells' quick editors along a row, and typing a letter on a focused text cell opens its editor with that letter (`features/companies/CellEditor.tsx`, `CompanyList.tsx`, `CompaniesScreen.tsx`); unit and smoke tests. Guide 4.9. [look] | Sol xHigh | 2026-12-11 · Done |
| R1 | Phase review: the cases under "R1 is done when". Quick fixes, fix rows for the rest. [look] | Opus 5.5 High | 2026-12-11 · Done |
| 1.F1 | Phone To approach cards cut short detail values: at 390px the filled card shows "Desired product Warehouse analyt…" because the label leaves the value about 120px. Let a lead card's detail values use the card's width and wrap (Contact details to two lines at most, with its ellipsis after that) while each detail keeps its 32px tap target (guide 5.13); other groups' cards unchanged. Done when a `@phone` test in `tests/smoke/companies-screen.spec.ts` on the seeded leads finds no cut value on the filled card except the long Contact details, the 390px shot shows it, and the phase spec passes. [look] | Sol xHigh | 2026-12-11 · Done |

**L1 is done when:**
- A data test adds a company with a signed-in name and finds `addedBy` = that name and `addedAt` within a second of now;
  one added signed out has `addedAt` and no `addedBy`; a retried create (the existing lost-reply case) still confirms.
- A data test of chat's create finds `addedAt` set and no `addedBy`.
- Unit tests: the Added on value reads "11 Dec, 14:32" for that Asia/Jakarta time (also when the device time zone is
  UTC) and "11 Dec 2025, 14:32" for another year; a missing value is empty; sort puts newest first, then the
  unstamped ones by company id, highest first; CSV export writes the name and "2026-12-11 14:32".
- A data test qualifies a To approach company: it is Active with status "Meeting Soon", last action today and every
  other field kept (`addedBy`, `addedAt` and `contact` included); Undo puts it back in To approach with its old fields.
  The same three fields survive `moveCompany` to No or not now and its Undo.
- The per-change checks in `CLAUDE.md` pass, `npm run test:data` included.

**L2 is done when:**
- Unit tests: `readCompanySettings` on empty data lists To approach in the brief's order with labels "Desired product"
  and "Lead source"; the other groups get Added by, Added on and Contact details hidden.
- Unit tests on the one-time order, with the live stored shape (every field stored with its label: PIC, Planned
  outreach, Priority, Type, Industry hidden, How we found it, Notes, one own field). Without the marker it reads in the
  brief's order, Industry still hidden, "How we found it" shown as "Lead source", the own field after Notes; the same
  list with "How we found it" renamed "Origin" keeps "Origin". A data test: a settings save (a Fields move) stores the
  marker and that move, and reading again keeps it.
- The smoke test seeds four To approach companies, dated from the test's own Jakarta "today" (not a fixed year): two
  stamped this year by different people (one a one-word name, one a 30+ character name), one stamped last year, one
  unstamped; one row has every cell filled, with a 60+ character Contact details. The rows show newest first, last
  year's before the unstamped one; each Added by shows the right initials and the accessible name "Added by <name>";
  hovering it and focusing it with Tab both show a small label with the full name; hovering Added on shows the full date
  and time; the unstamped row shows "–" in both. The browser runs with time zone UTC, and the times still show Jakarta
  time.
- Sorting by Added on both ways keeps the unstamped rows last; with the address naming another sort, that sort wins.
- Ticking Qualified (by click, and by Space with it focused; its name is "Move <company> to Active") removes the row
  from To approach, the toast says "Moved to Active" with Undo, and the company is in Active with status Meeting Soon
  and last action today. Undo brings it back to To approach with no status and its old last action. Offline, the tick
  is disabled. The other three groups have no Qualified column.
- Screenshots at 1920px, 1440px, 1024px and 390px of To approach with the seeded rows: the Qualified ticks right after
  the pinned Company column; Added by as round initials in the person's colour; Added on on one line (last year's with
  its year); at 1920px Company through Lead source, at 1440px Company through Contact person, at 1024px Company through
  Industry fully on screen without scrolling sideways; the long Contact details and the 30+ character company name cut
  off with an ellipsis; the name label shown on a focused avatar at 1440px; at 390px each card shows the tick, the
  avatar with the name beside it and Added on, with the long company name wrapping, nothing cut off or overlapping.
- The per-change checks in `CLAUDE.md` pass.

**L3 is done when:**
- Signed in, the smoke test types a company, tabs through the five other inputs, presses Enter: the row appears at the
  top with "Just added", Added by is the test person, PIC is the test person, the inputs are empty and the cursor is in
  Company. Enter with Company empty shows "Enter a company name" and adds nothing.
- Enter while an Industry suggestion is highlighted fills it and adds nothing; pressing Enter twice fast on a full row
  adds exactly one company.
- With the list sorted by name and a search that doesn't match, a lead added from the row still shows at the top.
- Typing a name that exists in Active shows "Already in Active: <name>" under the input; adding it anyway gives two
  companies with different ids, the Active one unchanged.
- Signed out, the row shows "Sign in to add leads" and no inputs, and its link returns to To approach after sign-in.
  Offline, the inputs are disabled with "Offline. Leads can't be added."
- A forced save failure keeps the typed values and the toast offers Try again, which adds it.
- A test tagged `@phone` at 390px: signed in, "Add lead" opens the New company sheet with the six fields and saves a
  lead with Added by and PIC set to the test person; signed out, the button is replaced by the sign-in link.
- Screenshots at 1440px, 1024px and 800px show the quick-add row above the list header with its six inputs and labels
  each fully visible (narrower inputs, never cut-off labels), the duplicate note and the saving state; at 390px the
  "Add lead" button and the open sheet; and the New company sheet at 1440px with Contact details. Nothing is cut off.
- `redesign/ui-implementation-plan.md` §7 and `redesign/handoff/needs.md` have N45 (quick-add row, Added by and Added
  on, Qualified tick: built from guide 4.9 and the PIC and task-row patterns), and the banned-word scan on
  `redesign/handoff/` passes.
- The per-change checks in `CLAUDE.md` pass.

**L4 is done when:**
- The smoke test opens Industry on a To approach row, types, presses Tab: Industry is saved and Desired product's
  editor is open; typing and Tab through to Lead source saves each changed cell; one toast shows at a time, for the
  latest save, with its Undo. Tab through a cell without changing it saves nothing and shows no toast.
- Shift+Tab goes back; Shift+Tab on the row's first field and Tab on its last both save and close, focus back on that
  cell. Esc closes without saving, focus back on the cell.
- Tab order follows the shown fields in their current order: with Type hidden in Fields, Tab from Priority skips it.
  Qualified, Added by and Added on are skipped.
- Tab in a choice editor (Priority) keeps the value and moves on.
- With the list sorted by Industry, saving Industry with Tab opens the next editor on the same company; the list
  re-sorts once that row's editing ends.
- A save that fails on Tab keeps the editor open with the typed text and doesn't move on, as Enter does today.
- Type to start: with a text cell focused, typing "P" or "+" opens its editor holding just that character (it replaces
  the old value, as in a sheet), cursor at the end; Ctrl+C, Cmd+K and Space on a focused tick don't open an editor;
  typing in the quick-add inputs or search doesn't either.
- In Active, Tab in an editor behaves as it does today (the sheet keys are To approach only).
- Screenshots at 1440px and 1024px: the editor opened by Tab on a cell near the right edge, and the one opened by
  Shift+Tab on the first cell beside the pinned Company column, each fully on screen next to its cell, the list
  scrolled so that cell isn't under the pinned column; the toast not covering the open editor.
- The per-change checks in `CLAUDE.md` pass.

**R1 is done when** it has checked, and written a FINDING line for each problem:
- A lead added from the row, filled in with Tab across its cells, qualified, undone and qualified again, on the emulator, keeps its fields throughout.
- Two people adding the same name at the same time get two companies and both see the duplicate note afterwards.
- Old unstamped companies, stored settings with a renamed or hidden field, chat-added companies and CSV export behave
  as the brief says.
- Its own look at To approach at 1440px and 390px (signed in and out) finds nothing the L2 and L3 bullets missed.
- The phase's own specs pass (`npx playwright test tests/smoke/companies-screen.spec.ts` and any spec L1 to L4
  added), and the per-change checks pass.

## Owner steps after the run

- [ ] O1 *owner*: release (a normal release: this adds new saved fields). No production data or settings change.

## Model rationale

Picks follow "Claude or Codex: one pick per task" in `~/.claude/playbooks/plans-and-models.md`. L1 saves data: Sol
Max. L2 and L3 are screen work judged by tests and a look check: Sol xHigh. R1 is Opus 5.5 High, the other family from
the rows Codex builds. Free NIM models are not used: the playbook keeps them off DEUS code.
