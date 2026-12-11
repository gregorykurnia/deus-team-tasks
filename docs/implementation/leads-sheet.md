# Build brief: a leads sheet the team types into

This brief holds the details for `docs/IMPLEMENTATION_PLAN.md`. Only that plan holds progress ticks. Every default
below is settled for an unattended run, so no task stops to ask.

## What the owner asked, and the smallest design

> "a tab … similar to google sheets format where … my team login and they put like names of prospects … Company Name,
> Industry, Desired Product, Contact PIC, Lead Source … auto columns like whoever when logged in input that, the column
> shows automatically the icon of the abbreviation of that account that when we hover shows the name … automatically the
> date and time that they input that … some kinda column that automatically moves it to prospect list once it's done"
> (2026-12-11)

What already exists: the **Prospects** page (`/companies`, `features/companies/`) has four groups. **To approach** is
the team's list of leads not yet worked: every row is a company in the clients project (`clientsDb`, collection
`pipeline`), every cell edits in place (guide 4.9), and it already has Industry, Products, Contact person (`pic`),
"How we found it" (`sourcing`), PIC (the team member in charge, `teamPic`), Priority, Planned outreach, Type and Notes.
**Active** is the list of prospects being worked. Moving a company between groups already exists (`moveCompany` in
`lib/companyWrites.ts`, with Undo). Sign-in is live (`useSignedIn` gives the signed-in person's name and email).
Stored field settings pick up new built-in fields by themselves (`readCompanySettings` merges `DEFAULT_FIELDS`), so
no production data or settings script is needed.

**Smallest design: the To approach group becomes the leads sheet. No new list, no new collection.** A lead is a
company in To approach; "moves to the prospect list" is a move to Active. Keeping one list means no copying between
two places, no second duplicate check and nothing for chat or exports to learn.
1. **Two automatic columns on every new company** (any group, any way it's added):
   - **Added by** (`addedBy`: the signed-in person's name): a round avatar with their initials (`ui/Avatar`,
     `initials` and `hue` in `lib/people.ts`). Hovering or focusing it shows the full name; screen readers hear
     "Added by Maya Chen".
   - **Added on** (`addedAt`: ms when it was saved): "11 Dec, 14:32" in Asia/Jakarta time, the year added when it isn't
     this year. Hover shows the full date and time. The column sorts.
2. **Columns renamed for leads in To approach only** (labels in `DEFAULT_FIELDS.toApproach`; the data keys stay):
   "Products" shows as **Desired product** and "How we found it" as **Lead source**. Contact person is shown there by
   default. One new built-in text field, **Contact details** (`contact`: phone, email or LinkedIn), shown in To
   approach and carried over (hidden by default) to the other groups.
3. **A quick-add row** at the top of the To approach list, like a sheet's empty row: inputs for Company, Industry,
   Desired product, Contact person, Contact details and Lead source side by side. Tab moves between them, Enter
   saves the row and clears it with the cursor back in Company, ready for the next lead. PIC is set to the person
   adding it (changeable in the cell afterwards).
4. **A "Qualified" column** in To approach, right after Company so it never hides behind a sideways scroll: a tick
   (`ui/DoneCircle`). Ticking it moves the company to Active straight away (status "Meeting Soon", last action today, as the move dialog does), and the toast says "Moved to Active" with
   Undo. That is the "moves it to the prospect list" the owner asked for.

Safeguards beyond that, each with the risk it closes:
- **Adding a lead needs sign-in.** Signed out, the quick-add row (and on phones the "Add lead" button) shows "Sign in
  to add leads" linking to sign-in with `next` back to To approach (the page's group in the address kept). Risk closed: leads with no Added by, which is the point of the column. (Other ways to add
  stamp the name when someone is signed in and leave Added by empty otherwise.)
- **A duplicate note** under the Company input while typing: "Already in Active: PT Nusa Retail" (exact or close
  match in any group, using `matchingCompanies` from `lib/followupPlan.ts`). It warns, it doesn't block. Risk closed:
  several people typing into one list add the same company twice.

**Typing on the main screen, like a sheet.** Every lead column is on the list itself, and nobody opens a company's
panel to fill one in. Today a click on a cell opens its small quick editor beside it (guide 4.9), Enter saves and it
closes, so filling a row means a click per cell. In To approach, two things make it work like a sheet:
- **Tab saves and moves on:** Tab in a cell's quick editor saves it (only if it changed) and opens the next cell's
  editor along the row, in the shown fields' current order (Shift+Tab: the previous one), skipping Qualified, Added by,
  Added on and hidden fields. Tab past the last field or Shift+Tab before the first saves and closes; Esc closes
  without saving, as now; either way focus goes back to the cell. A choice or date editor takes Tab the same way,
  keeping its value. A failed save keeps the editor open with the text and doesn't move on. While editors chain
  along a row, the list doesn't re-sort, so Tab stays on the same company; it re-sorts when that row's editing ends.
  One toast shows at a time, for the latest save.
- **Type to start:** with a text cell focused (Tab from the list), typing a printable character (letter, digit, "+",
  "@") opens its editor holding just that character, replacing the old value as a sheet does. Keys with Ctrl, Cmd or
  Alt, and keys in inputs (quick-add, search), don't. Phones keep the cards as they are: this is for keyboards.

Left out, as follow-ups for the owner to pick: filters by Added by ("my leads"), a leads-per-person count, Lead source
as fixed options instead of free text, "last edited by", a "Not a fit" tick (the row menu's Move already does it),
moving a lead to a separate sidebar tab.

## Settled defaults

- **Who "Added by" is:** the signed-in person's `name` from `useSignedIn`, the same name tasks and PIC use. Stored as
  text; the avatar is drawn from it. Device time is used for `addedAt` (`Date.now()`), because `createCompany` confirms
  a retried create by comparing fields and a server timestamp would break that. A phone clock a few minutes off is
  accepted.
- **Companies added before this** have neither field: the cells show the usual faint "–". No backfill (nobody knows
  who added them).
- **Chat (the Teams DEUS connector)** stamps `addedAt` on companies it adds and leaves `addedBy` empty; the Added by
  cell then shows "–". (Naming the chat user is a follow-up.)
- **Added by and Added on are read only.** Their cells have no quick editor. They are fields of type `"addedBy"` and
  `"addedAt"` in `CompanyField`, so the existing Fields sheet (hide, rename), sort and export handle them; CSV export
  writes the name and "2026-12-11 14:32". The Added by cell is focusable and, on hover or focus, shows a small label
  with the full name (a native `title` doesn't show on focus); its accessible name is "Added by <name>"; on phone cards, where there's no hover, the name is written beside the avatar.
- **Other groups:** Added by, Added on and Contact details exist in Active, Active clients and partners, and No or not
  now too, hidden by default (Fields turns them on). Moving a company between groups keeps all three, as it keeps
  every field. Search and chat's `list_companies` don't read them (a follow-up).
- **Security rules:** the clients project's rules aren't in this repo, but `teamPic`, `gbaTrials` and `parkedAt` were
  added to the same documents with no rules change, so new fields need none.
- **Column order in To approach:** Company (pinned) · Qualified · Added by · Added on · Industry · Desired product ·
  Contact person · Contact details · Lead source · PIC · Priority · Planned outreach · Type · Notes. The live stored
  settings list To approach's fields in the old order (PIC, Planned outreach, Priority, Type, Industry, How we found
  it, Notes), so slotting the new fields in wouldn't give this order. Instead, `readCompanySettings` puts To approach
  into this order once: while the stored settings lack the marker `toApproachLayout: "leads-1"`, it returns To
  approach in this order (own fields after Notes, each field's stored label and shown kept, Contact person and
  Desired product shown, and "How we found it" shown as "Lead source" when its stored label is still exactly that),
  and the next settings save stores the order with the marker. After that, the team's own
  moves in Fields stick. No production script. Qualified isn't a field: the list draws it in To approach only, so Fields
  can't hide or move it. Apart from "Lead source", labels change only in the defaults: a team that renamed a field keeps its name.
- **Widths:** the typing columns come first so they're on screen: at 1440px, Company through Contact person shows
  without scrolling sideways; at 1920px, Company through Lead source. A long value is cut off with an ellipsis and
  shown whole in its editor.
- **Default sort in To approach** is Added on, newest first, when the address names no sort. Companies with no
  `addedAt` come last, newest company id first (ids count up, so that's roughly newest first too).
- **Qualified:** shown only in To approach, right after Company, header "Qualified", each row's tick labelled
  "Move <company> to Active". The move carries over every field. Undo puts it back in To approach with its old fields.
  Offline, the tick is disabled like other edits. It works signed out, like every other edit in the app.
- **Quick-add row:** Company is required; Enter with it empty does nothing and says "Enter a company name". Industry,
  Desired product and Lead source offer the values already in use as you type (the same suggestions their quick
  editors use, or none if that cell has none today); Enter while a suggestion is highlighted picks it and doesn't save.
  While saving, the row is disabled and shows a spinner, so a second Enter adds nothing; on failure the typed values
  stay and the toast offers Try again. Offline, the inputs are disabled and the row says "Offline. Leads can't be
  added." The inputs keep their own order; their labels use the group's current field labels (a team that renamed Lead
  source sees its name). They line up with the columns below only in the default layout.
- **Where a new lead shows:** leads added in this visit stay at the top of the list with the "Just added" tag, under
  any sort, until the page is left or reloaded. This holds with search or a filter on too, so a
  new lead never seems to vanish. On phones (under 700px) the row is replaced by an "Add lead" button that opens the existing New company sheet
  with the same six fields.
- **New company sheet** (all groups) gets the Contact details field and stamps Added by and Added on too.
- **The guide has no quick-add row, Added by or Qualified column.** That's a design gap, filled from the guide's own
  patterns (4.9 cells, avatar as in the PIC column, DoneCircle as on task rows), never the old app. L3 logs it as an
  open item in `redesign/ui-implementation-plan.md` §7 and as need N45 in `redesign/handoff/needs.md`.
