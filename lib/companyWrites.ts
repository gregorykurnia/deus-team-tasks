// Company writes from the app. Updates merge only the fields that
// change (so a company's own fields are never lost), a field set to undefined
// is cleared, and new ids are never reused.
import { deleteDoc, deleteField, doc, runTransaction, updateDoc, type UpdateData } from "firebase/firestore";
import { commitEach, commitInChunks, PartlyCommitted, type BatchOp } from "./batches";
import { requestAssignNotify } from "./assignNotifyRequests";
import { requestCalendarContextSync } from "./calendarContextRequests";
import { requestCalendarSync, taskCalendarChanged } from "./calendarRequests";
import { assertOnline } from "./connection";
import { expectOwnWrite } from "./liveChanges";
import { db } from "./firebase";
import { clientsDb } from "./firebaseClients";
import { companyGroup, DEAL_DONE_STATUS, groupFlags, type CompanyGroup } from "./companies";
import { companyRef, createCompany, retireCompanyId, type CompanyCreateAttempt } from "./companyCreate";
import { companyPatchFrom } from "./companyDates";
import { MEETING_SOON, type CompanyPatch } from "./companyEdit";
import { todayIso } from "./dates";
import { NOTES } from "./noteWrites";
import { isParked } from "./parking";
import { addTask, PartlyChanged, TASKS, toTaskUpdate, withCompletedAt, type Undo } from "./taskWrites";
import type { CompaniesById } from "./kinds";
import type { PipelineEntry } from "./clientTypes";
import type { ProspectJournalEntry } from "./prospectJournalTypes";
import type { NewTask, Task } from "./types";

export { allocateCompanyId, PIPELINE } from "./companyCreate";
export { companyPatchFrom } from "./companyDates";

export function toCompanyUpdate(patch: CompanyPatch & { id?: unknown }): UpdateData<PipelineEntry> {
  const { id: _id, ...rest } = patch;
  void _id;
  return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v === undefined ? deleteField() : v])) as UpdateData<PipelineEntry>;
}

// What the fields in `patch` were before, so Undo can put them back.
function previousValues(current: PipelineEntry, patch: CompanyPatch): CompanyPatch {
  return Object.fromEntries(Object.keys(patch).map((k) => [k, current[k]])) as CompanyPatch;
}

/* ---------- New companies ---------- */

export async function addCompany(fields: CompanyPatch, knownMaxId: number, addedBy?: string, attempt?: CompanyCreateAttempt): Promise<number> {
  assertOnline("No connection. The company wasn't added.");
  return createCompany({ ...fields, addedBy: addedBy?.trim() || undefined }, knownMaxId, (id) => expectOwnWrite("companies", String(id)), attempt);
}

/* ---------- Changing a company ---------- */

export async function updateCompany(current: PipelineEntry, patch: CompanyPatch): Promise<Undo> {
  assertOnline("No connection. The change wasn't saved.");
  const before = previousValues(current, patch);
  const renamed = "company" in patch && current.company !== patch.company;
  await updateDoc(companyRef(current.id), toCompanyUpdate(patch));
  if (renamed) void requestCalendarContextSync("linkedClientId", current.id);
  return async () => {
    assertOnline("No connection. The change wasn't undone.");
    await updateDoc(companyRef(current.id), toCompanyUpdate(before));
    if (renamed) void requestCalendarContextSync("linkedClientId", current.id);
  };
}

function openTasksOf(companyId: number, tasks: Task[]) {
  return tasks.filter((t) => t.linkedClientId === companyId && !t.completed);
}

type TaskChange = { t: Task; p: Partial<NewTask> };

async function writeTaskChanges(changes: TaskChange[], notify = true): Promise<void> {
  const sync = (written: TaskChange[]) => {
    requestCalendarSync(written.filter(({ t, p }) => taskCalendarChanged(t, p)).map(({ t }) => t.id));
    for (const { t, p } of written) {
      if ("task" in p && t.task !== p.task) void requestCalendarContextSync("parentId", t.id);
    }
  };
  try {
    await commitEach(db, changes, (b, { t, p }) => b.update(doc(db, TASKS, t.id), toTaskUpdate(p)),
      undefined, undefined, notify ? undefined : () => {});
  } catch (err) {
    if (err instanceof PartlyCommitted) sync(err.done);
    throw err;
  }
  sync(changes);
}

// Puts back only the fields each task had before its patch, then syncs the restored event content.
function restoreTasks(changes: TaskChange[]): Promise<void> {
  return writeTaskChanges(changes.map(({ t, p }) => ({
    t: { ...t, ...p },
    p: Object.fromEntries(Object.keys(p).map((k) => [k, t[k as keyof Task]])) as Partial<NewTask>,
  })));
}

// The second of two writes (one per Firebase project) failed: undo the first
// as far as possible, so a failure leaves nothing half saved, then report it.
async function rollBack(err: unknown, undoFirst: () => Promise<void>): Promise<never> {
  try {
    await undoFirst();
  } catch (undoErr) {
    console.error("Couldn't undo the first half of a failed change", undoErr);
  }
  throw err;
}

// Saves a company task. When its last action or deadline changes, the company follows (B12). The company's other tasks
// keep their own dates: each task's deadline is its own. Pass only the fields that change: a save that leaves the dates
// alone never moves the company.
export async function saveTaskKeptInStep(task: Task, patch: Partial<NewTask>, companies: CompaniesById): Promise<{ companyChanged: boolean }> {
  assertOnline("No connection. The task wasn't saved.");
  const next = { ...task, ...patch };
  const company = next.linkedClientId != null ? companies.get(next.linkedClientId) : undefined;
  const ownPatch = withCompletedAt(patch, task);
  const changes: { t: Task; p: Partial<NewTask> }[] = [{ t: task, p: ownPatch }];
  const datesChanged = "lastActionDate" in patch || "endDate" in patch;
  const companyPatch = company && !next.completed && datesChanged ? companyPatchFrom(company, next) : null;
  // The company write may roll the task back. Announce only the final successful save.
  await writeTaskChanges(changes, false);
  if (company && companyPatch) {
    try {
      await updateDoc(companyRef(company.id), toCompanyUpdate(companyPatch));
    } catch (err) {
      return rollBack(err, () => restoreTasks(changes));
    }
  }
  if ("responsible" in patch) requestAssignNotify([task.id]);
  return { companyChanged: !!companyPatch };
}

// A change made in a task's cell on All tasks (lib/taskCells): saved as task details saves it, with Undo that puts the
// task's fields back and, when its company followed the dates, the company's last action and target too.
export async function saveTaskWithUndo(task: Task, patch: Partial<NewTask>, companies: CompaniesById): Promise<{ companyChanged: boolean; undo: Undo }> {
  const company = task.linkedClientId != null ? companies.get(task.linkedClientId) : undefined;
  const { companyChanged } = await saveTaskKeptInStep(task, patch, companies);
  const written = withCompletedAt(patch, task);
  return {
    companyChanged,
    undo: async () => {
      assertOnline("No connection. The change wasn't undone.");
      await restoreTasks([{ t: task, p: written }]);
      if (company && companyChanged) await updateDoc(companyRef(company.id), toCompanyUpdate({ date: company.date, target: company.target }));
    },
  };
}

// Adds a task. A new company task with a last action or deadline brings its company in step (B12); the company's other
// tasks keep their own dates. If that fails, the new task goes again, so trying once more can't make two.
export async function addTaskKeptInStep(task: NewTask, companies: CompaniesById): Promise<{ id: string; companyChanged: boolean }> {
  const id = await addTask(task, false);
  const company = task.linkedClientId != null ? companies.get(task.linkedClientId) : undefined;
  const dated = !!task.lastActionDate || !!task.endDate;
  const companyPatch = company && !task.completed && dated ? companyPatchFrom(company, task) : null;
  if (!company || !companyPatch) {
    requestAssignNotify([id]);
    return { id, companyChanged: false };
  }
  try {
    await updateDoc(companyRef(company.id), toCompanyUpdate(companyPatch));
  } catch (err) {
    return rollBack(err, async () => {
      // Cleanup must still be attempted if the connection dropped after creation.
      await deleteDoc(doc(db, TASKS, id));
      if (task.calendar) requestCalendarSync([id]);
    });
  }
  requestAssignNotify([id]);
  return { id, companyChanged: true };
}

/* ---------- Moving between groups (B5) ---------- */

// Moves a company to another group, carrying over everything already known
// and adding what the new group asks for. Returns how many open tasks switch
// between prospect and client work.
export async function moveCompany(
  current: PipelineEntry,
  to: CompanyGroup,
  fields: CompanyPatch,
  tasks: Task[]
): Promise<{ undo: Undo; tasksSwitchKind: number }> {
  const patch: CompanyPatch = { ...fields, ...groupFlags(to) };
  if (to === "dealDone") patch.status = DEAL_DONE_STATUS;
  // Leaving Deal done lets go of its status, so the company never reads as a client again by mistake.
  if (to !== "dealDone" && ("status" in patch ? patch.status : current.status) === DEAL_DONE_STATUS) patch.status = undefined;
  // Only Active companies are parked: leaving Active ends it (N20). Its tasks keep theirs.
  if (current.parkedAt && to !== "active") Object.assign(patch, { parkedAt: undefined, parkedUntil: undefined });
  const from = companyGroup(current);
  const crossesDealDone = (from === "dealDone") !== (to === "dealDone");
  const tasksSwitchKind = crossesDealDone ? openTasksOf(current.id, tasks).length : 0;
  // Its tasks keep their own dates: a company's dates never change a task's (B12).
  const undo = await updateCompany(current, patch);
  return { undo, tasksSwitchKind };
}

export async function qualifyCompany(current: PipelineEntry, today = todayIso()): Promise<{ undo: Undo }> {
  assertOnline("No connection. The company wasn't moved to Active.");
  const ref = companyRef(current.id);
  const patch = { ...groupFlags("active"), status: MEETING_SOON, date: today };
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  const before = await runTransaction(clientsDb, async (tx) => {
    const stored = (await tx.get(ref)).data() as PipelineEntry | undefined;
    if (!stored) throw new Error("The company could not be found.");
    if (companyGroup(stored) !== "toApproach") throw new Error("The company is no longer in To approach.");
    expectOwnWrite("companies", ref.id);
    tx.update(ref, toCompanyUpdate(patch));
    return previousValues(stored, patch);
  });

  const undoMove = async () => {
    assertOnline("No connection. The move wasn't undone.");
    await runTransaction(clientsDb, async (tx) => {
      const stored = (await tx.get(ref)).data() as PipelineEntry | undefined;
      if (!stored) throw new Error("The company could not be found.");
      // A retry can see its own Undo after a lost reply.
      if (keys.every((key) => stored[key] === before[key])) return;
      if (keys.some((key) => stored[key] !== patch[key])) throw new Error("The company changed after it was moved to Active.");
      expectOwnWrite("companies", ref.id);
      tx.update(ref, toCompanyUpdate(before));
    });
  };
  let undoSave: Promise<void> | undefined;
  return {
    undo: () => undoSave ??= undoMove().catch((err: unknown) => {
      undoSave = undefined;
      throw err;
    }),
  };
}

/* ---------- Parking (N20) ---------- */

// Parks Active companies until a day, or until brought back when `until` is null. Their open tasks that aren't parked
// already are parked with them, stamped with the same time, so bringing a company back brings back just those.
export async function parkCompanies(
  companies: PipelineEntry[],
  until: string | null,
  tasks: Task[],
  now = Date.now()
): Promise<{ undo: Undo; tasksChanged: number }> {
  assertOnline(`No connection. The ${companies.length === 1 ? "company wasn't" : "companies weren't"} parked.`);
  const parking = { parkedAt: now, parkedUntil: until ?? undefined };
  const ids = new Set(companies.map((c) => c.id));
  const changes = tasks
    .filter((t) => t.linkedClientId != null && ids.has(t.linkedClientId) && !t.completed && !isParked(t))
    .map((t) => ({ t, p: parking as Partial<NewTask> }));
  return writeParking(companies, parking, changes);
}

// Brings parked companies back, with the tasks that were parked along with them.
export async function bringBackCompanies(companies: PipelineEntry[], tasks: Task[]): Promise<{ undo: Undo; tasksChanged: number }> {
  assertOnline(`No connection. The ${companies.length === 1 ? "company wasn't" : "companies weren't"} brought back.`);
  const parkedAt = new Map(companies.filter((c) => c.parkedAt).map((c) => [c.id, c.parkedAt]));
  const cleared = { parkedAt: undefined, parkedUntil: undefined };
  const changes = tasks
    .filter((t) => t.linkedClientId != null && !t.completed && t.parkedAt !== undefined && parkedAt.get(t.linkedClientId) === t.parkedAt)
    .map((t) => ({ t, p: cleared as Partial<NewTask> }));
  return writeParking(companies, cleared, changes);
}

export const parkCompany = (c: PipelineEntry, until: string | null, tasks: Task[], now = Date.now()) => parkCompanies([c], until, tasks, now);
export const bringBackCompany = (c: PipelineEntry, tasks: Task[]) => bringBackCompanies([c], tasks);

// Tasks first, then the companies; if the companies can't be written, the tasks go back as they were. Undo puts each
// company's parking and each task's back as they were.
async function writeParking(
  companies: PipelineEntry[],
  patch: CompanyPatch,
  changes: { t: Task; p: Partial<NewTask> }[]
): Promise<{ undo: Undo; tasksChanged: number }> {
  await commitInChunks(
    db,
    changes.map(({ t, p }) => (b) => b.update(doc(db, TASKS, t.id), toTaskUpdate(p)))
  );
  const writeCompanies = (patchOf: (c: PipelineEntry) => CompanyPatch) =>
    commitInChunks(
      clientsDb,
      companies.map((c) => (b) => b.update(companyRef(c.id), toCompanyUpdate(patchOf(c))))
    );
  try {
    await writeCompanies(() => patch);
  } catch (err) {
    return rollBack(err, () => restoreTasks(changes));
  }
  return {
    tasksChanged: changes.length,
    undo: async () => {
      assertOnline("No connection. The change wasn't undone.");
      await writeCompanies((c) => ({ parkedAt: c.parkedAt, parkedUntil: c.parkedUntil }));
      await restoreTasks(changes);
    },
  };
}

/* ---------- Choice options (C3) ---------- */

// Replaces one value of a field on every company that has it (a renamed
// option), or clears it when `to` is undefined (a removed option). Returns how
// many companies changed.
export async function replaceFieldValue(companies: PipelineEntry[], field: string, from: string, to: string | undefined): Promise<number> {
  assertOnline("No connection. The companies weren't changed.");
  const using = companies.filter((c) => c[field] === from);
  await commitInChunks(
    clientsDb,
    using.map((c) => (b) => b.update(companyRef(c.id), toCompanyUpdate({ [field]: to })))
  );
  return using.length;
}

/* ---------- Deleting (B14, D-012) ---------- */

// Deletes a company. Its tasks stay, as internal work, and its qualification
// notes stay, as notes for someone not tracked yet under the company's name.
export async function deleteCompany(
  c: PipelineEntry,
  tasks: Task[],
  notes: ProspectJournalEntry[]
): Promise<{ tasks: number; notes: number }> {
  assertOnline("No connection. The company wasn't deleted.");
  const ownNotes = notes.filter((n) => n.pipelineEntryId === c.id);
  const ownTasks = tasks.filter((t) => t.linkedClientId === c.id);
  await retireCompanyId(c.id);
  // Tasks first and the company last, so a failure part way leaves the company
  // in place to try again, never tasks pointing at a company that's gone.
  const unlink = ownTasks.map((t) => ({ t, p: { linkedClientId: undefined } as Partial<NewTask> }));
  try {
    await writeTaskChanges(unlink);
  } catch (err) {
    // Stopped part way: some tasks are internal work already, and the company is still there. Deleting again finishes it.
    if (err instanceof PartlyCommitted) throw new PartlyChanged(err.done.length, err.left.length, null, err.cause);
    throw err;
  }
  try {
    await commitInChunks(clientsDb, [
      ...ownNotes.map((n): BatchOp => (b) =>
        b.update(doc(clientsDb, NOTES, n.id), { pipelineEntryId: deleteField(), prospectName: c.company })
      ),
      (b) => b.delete(companyRef(c.id)),
    ]);
  } catch (err) {
    return rollBack(err, () => restoreTasks(unlink));
  }
  return { tasks: ownTasks.length, notes: ownNotes.length };
}
