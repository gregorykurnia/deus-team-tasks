# Tasks: filter by Responsible

Prepared 2026-12-01 for `autorun all`. The previous plan (Prospects from chat) is
[archived](implementation/prospects-plan-2026-11-26.md); its owner step O2 (try it in a Claude chat) is still open there.

## Outcome

The owner asked (2026-12-01): "in tasks we can't filter by Responsible, which would be very helpful". With this plan,
the Tasks page (all tasks and each task group) gets a **Responsible** filter beside Type. You pick one person, or "No
one yet", and the list and the results line show only their tasks. It works in Open, Parked and Done, and it's part of
the address, so a link or a reload keeps it.

## Smallest design

- One more filter button, built like the Companies **PIC** filter (`features/companies/CompanyFilters.tsx`): icon
  `people`, label "Responsible", and a menu with "Anyone or no one", each person (avatar, name, count) and "No one
  yet". When it's on, the button shows the name and a × that clears it (guide 4.3).
- The filter keeps a task when the person is **any** of its Responsible names. Names are matched with `nameKey`
  (`lib/taskEdit.ts`), so case and extra spaces don't matter.
- The menu lists the people who are Responsible on a task in the current view (kind or group, Open, Parked or Done),
  most tasks first, then by name. Each count is how many tasks in that view list them, before the other filters.
- Address: `?resp=<name>`, or `?resp=-` for no one, added to `VIEW_PARAMS`. "Clear filters" and the results line
  include it (`filtersOn`, `clearedFilters` in `lib/taskView.ts`).
- Nothing is saved and nothing in Firestore changes: this only filters tasks the page already has.

## Settled defaults

- One person at a time. Picking several people is a follow-up for the owner.
- Informed people don't count. Only Responsible.
- A person whose name is on no task in the current view isn't listed. If the address names one, the filter still
  applies and shows "Nothing matches these filters".
- A subtask is filtered like any other row, as the Type filter already does. No new rule for parents.
- Responsible is already a list of names (`responsible: string[]` in `lib/types.ts`), so nothing is split. Two spellings
  of one name ("Maya Chen", "maya chen") are one entry, shown in the spelling most tasks use. "No one yet" shows its
  count too.
- Switching Open, Parked and Done keeps the filter, as it keeps Type (`switchedView`). The button still shows the
  name and × when the person has no task in the new view.
- The list and counts come from the tasks the page already has, so they follow live changes like the rows do.
- The guide's Tasks filter list (6.2) has no Responsible filter. That's a design gap filled from the guide's own PIC
  pattern, never the old app. T1 logs it as an open item and as need N44 for the studio.

## Run rules

- Read only this file, plus guide 4.3 and 6.2 in `redesign/design/design-guide.md`. No brainstorming and no questions.
- One task per session, on `staging`. Commit and push each task with its row ticked in the same commit.
- Tests use the emulators only. Never call production.

## Phase 1: Responsible filter

| ID | Task | Pick | Done |
|---|---|---|---|
| T1 | Responsible filter on Tasks: state, address and matching in `lib/taskView.ts` and `lib/taskQueries.ts`, a person list with counts, the button and menu in `features/tasks/TaskFilters.tsx`, wiring in `TasksScreen.tsx`, unit tests, a test in `tests/smoke/tasks-screen.spec.ts`, the open item and N44. [look] | Sol xHigh | 2026-12-01 · Done |
| R1 | Phase review: the filter in a task group and in Parked and Done, a stale `?resp=` link, Select all with the filter on, other links that carry the view (`VIEW_PARAMS` readers), the phone row; quick fixes, fix rows for the rest. [no look] | Opus 5.5 High | 2026-12-01 · Done |

**T1 is done when:**
- Unit tests show a task with Responsible `["Maya Chen", "William"]` kept for `maya chen` and for `William`, a task
  with no Responsible kept only for "No one yet", and `?resp=` (a name with a space, and `-`) read and written by
  `parseTaskView` and `viewParams`.
- Unit tests on the person list: 3 tasks against 1 lists the 3 first; a tie goes by name; a two-person task counts for
  both; "Maya Chen" and "maya chen" merge into one entry; the counts don't change when Type or Due is on.
- The smoke test seeds its own tasks (one with two people, one with no one, one person on 3 tasks). On all tasks it
  picks a person: the visible rows are exactly that person's tasks, the results line's number equals the menu count,
  the address has `resp=`, a reload keeps it, and both × and "Clear filters" bring all rows back. It repeats the pick
  on one task group page and in Done, and picks "No one yet" once (rows, label, reload).
- With the filter on, Select all chooses only the rows shown (a unit or smoke test).
- A test tagged `@phone` opens the filter on a 390px phone and picks a person.
- Screenshots of the open menu at 1440px and 390px show "Anyone or no one", each person with an avatar and a count,
  and "No one yet", all inside the screen, with a 30+ character name cut off with an ellipsis in the menu and on the
  button. The 390px shot shows the "Responsible **Maya Chen**" button with its × fully visible in the filter row.
- `redesign/ui-implementation-plan.md` §7 and `redesign/handoff/needs.md` have N44 (Responsible filter, built from
  the PIC pattern), and the banned-word scan on `redesign/handoff/` passes.
- The per-change checks in `CLAUDE.md` pass.

## Owner steps after the run

- [x] O1 *owner*: release. Live 2026-12-02 (`02c70c1`); a11y ran on Tasks and Prospects only, the full a11y scan is owed at the next release.

## Model rationale

Picks follow "Claude or Codex: one pick per task" in `~/.claude/playbooks/plans-and-models.md`. T1 is screen work
judged by tests and a look check: Sol xHigh. R1 is Opus 5.5 High, the other family from the row Codex builds. Free
NIM models are not used: the playbook keeps them off DEUS code.
