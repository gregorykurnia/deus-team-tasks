"use client";

// Every change Companies makes (guide 5.3, 5.4): each saves itself and the toast offers Undo; a failure says what wasn't
// saved. The list, the row menu, the record and the dialogs all come through here, so they say the same things.
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCompaniesById, useNotes, useTasks } from "@/desk/DeskData";
import { over } from "@/desk/areas";
import type { PipelineEntry } from "@/lib/clientTypes";
import { changeMessage, moveMessage, movesToDealDone, type CompanyPatch, type FieldValue } from "@/lib/companyEdit";
import { followUpTaskFor, type CompanyGroup } from "@/lib/companies";
import type { CompanyField } from "@/lib/companySettings";
import { addTaskKeptInStep, bringBackCompanies, deleteCompany, moveCompany, parkCompanies, qualifyCompany, updateCompany } from "@/lib/companyWrites";
import { failureMessage } from "@/lib/connection";
import { plural, weekdayDate } from "@/lib/dates";
import { putBackDone, setTasksDone, type Undo } from "@/lib/taskWrites";
import type { Task } from "@/lib/types";
import { useToast, type ToastOptions } from "@/ui/Toaster";

export const FOLLOW_UP_FAILED = "Couldn’t create the follow-up task. Check your connection and try again.";

export function useCompanyActions() {
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const tasks = useTasks();
  const notes = useNotes();
  const byId = useCompaniesById();
  const qualificationSaves = useRef(new Set<number>());
  const qualificationErrors = useRef(new Map<number, number>());
  const sheetEdits = useRef({ pending: new Set<string>(), started: 0, announced: 0, toast: undefined as number | undefined });
  const [qualifying, setQualifying] = useState<ReadonlySet<number>>(() => new Set());

  // A toast's Undo or Try again runs later: it reads the data as it is then, not as it was when the toast appeared.
  const latest = useRef({ tasks: tasks.rows, notes: notes.rows, byId });
  useEffect(() => {
    latest.current = { tasks: tasks.rows, notes: notes.rows, byId };
  });

  const undoing = useCallback(
    (undo: Undo) => () => void undo().catch((err) => toast(failureMessage(err, "The change couldn't be undone."), { error: true })),
    [toast]
  );

  const openOver = useCallback(
    (param: string) => router.push(over(pathname, window.location.search, param), { scroll: false }),
    [router, pathname]
  );

  // Moves a company to another group (5.10). Throws when it fails, so the move dialog can say so and keep what was typed.
  const move = useCallback(
    async (c: PipelineEntry, to: CompanyGroup, values: CompanyPatch) => {
      const { undo, tasksSwitchKind } = await moveCompany(c, to, values, latest.current.tasks);
      toast(moveMessage(c.company, to, tasksSwitchKind), { action: "Undo", onAction: undoing(undo) });
    },
    [toast, undoing]
  );

  const qualify = useCallback(async (c: PipelineEntry, today: string) => {
    const saves = qualificationSaves.current;
    if (saves.has(c.id)) return;
    saves.add(c.id);
    setQualifying(new Set(saves));
    const previousError = qualificationErrors.current.get(c.id);
    if (previousError !== undefined) {
      toast.dismiss(previousError);
      qualificationErrors.current.delete(c.id);
    }
    try {
      const { undo } = await qualifyCompany(c, today);
      toast("Moved to Active", { action: "Undo", onAction: undoing(undo) });
    } catch (err) {
      const error = toast(failureMessage(err, "The company couldn’t be moved to Active. Try again."), { error: true });
      qualificationErrors.current.set(c.id, error);
    } finally {
      saves.delete(c.id);
      setQualifying(new Set(saves));
    }
  }, [toast, undoing]);

  // One field changed from a quick editor. Deal done as an Active company's status moves it to Deal done. Says whether it
  // was saved, so the editor can stay open with what was typed when it wasn't.
  const isSheetFieldSaving = useCallback((id: number, field: string) => sheetEdits.current.pending.has(`${id}:${field}`), []);
  const setValue = useCallback(
    async (c: PipelineEntry, field: Pick<CompanyField, "key" | "label">, value: FieldValue, sheet = false): Promise<boolean> => {
      const edits = sheetEdits.current;
      const key = `${c.id}:${field.key}`;
      if (edits.pending.has(key)) return false;
      const attempt = sheet ? ++edits.started : 0;
      if (sheet) edits.pending.add(key);
      function notify(message: string, options: ToastOptions) {
        if (!sheet) {
          toast(message, options);
        } else if (attempt > edits.announced) {
          if (edits.toast !== undefined) toast.dismiss(edits.toast);
          edits.announced = attempt;
          edits.toast = toast(message, options);
        }
      }
      try {
        if (movesToDealDone(c, field.key, value)) {
          await move(c, "dealDone", {});
          return true;
        }
        const undo = await updateCompany(c, { [field.key]: value });
        notify(changeMessage(field.label, value === undefined), { action: "Undo", onAction: undoing(undo) });
        return true;
      } catch (err) {
        notify(failureMessage(err, `${field.label} couldn't be saved. Check your connection and try again.`), { error: true });
        return false;
      } finally {
        if (sheet) edits.pending.delete(key);
      }
    },
    [move, toast, undoing]
  );

  const rename = useCallback(
    async (c: PipelineEntry, name: string): Promise<boolean> => {
      try {
        const undo = await updateCompany(c, { company: name });
        toast("Company renamed", { action: "Undo", onAction: undoing(undo) });
        return true;
      } catch (err) {
        toast(failureMessage(err, "The new name couldn't be saved. Check your connection and try again."), { error: true });
        return false;
      }
    },
    [toast, undoing]
  );

  const logToday = useCallback((c: PipelineEntry, today: string) => setValue(c, { key: "date", label: "Last action" }, today), [setValue]);

  // A follow-up task (B11): Open goes straight to it; a failure offers Try again.
  const followUp = useCallback(
    async function followUp(c: PipelineEntry, today: string): Promise<void> {
      try {
        const { id } = await addTaskKeptInStep(followUpTaskFor(c, today), latest.current.byId);
        toast(`Follow-up task created for ${c.company}`, { action: "Open", onAction: () => openOver(`task=${id}`) });
      } catch (err) {
        console.error("Couldn't create the follow-up task", err);
        toast(FOLLOW_UP_FAILED, { error: true, action: "Try again", onAction: () => void followUp(latest.current.byId.get(c.id) ?? c, today) });
      }
    },
    [toast, openOver]
  );

  // Parks Active companies with their open tasks (N20), or brings them back with the tasks parked along with them. Says
  // whether it worked, so selecting can stop.
  const park = useCallback(
    async (cs: PipelineEntry[], until: string | null): Promise<boolean> => {
      try {
        const { undo, tasksChanged } = await parkCompanies(cs, until, latest.current.tasks);
        toast(`${who(cs)} parked${until ? ` until ${weekdayDate(until)}` : ""}${withTasks(tasksChanged, cs.length)}`, { action: "Undo", onAction: undoing(undo) });
        return true;
      } catch (err) {
        toast(failureMessage(err, `${who(cs)} couldn't be parked. Check your connection and try again.`), { error: true });
        return false;
      }
    },
    [toast, undoing]
  );

  const bringBack = useCallback(
    async (cs: PipelineEntry[]): Promise<boolean> => {
      try {
        const { undo, tasksChanged } = await bringBackCompanies(cs, latest.current.tasks);
        toast(`${who(cs)} brought back${withTasks(tasksChanged, cs.length)}`, { action: "Undo", onAction: undoing(undo) });
        return true;
      } catch (err) {
        toast(failureMessage(err, `${who(cs)} couldn't be brought back. Check your connection and try again.`), { error: true });
        return false;
      }
    },
    [toast, undoing]
  );

  // Deletes a company (B14). Throws when it fails, so the confirmation can stay.
  const remove = useCallback(
    async (c: PipelineEntry) => {
      await deleteCompany(c, latest.current.tasks, latest.current.notes);
      toast(`${c.company} deleted`);
    },
    [toast]
  );

  const setTaskDone = useCallback(
    async (task: Task, done: boolean) => {
      try {
        await setTasksDone([task], done);
        toast(done ? "Marked done" : "Moved back to open tasks", {
          action: "Undo",
          onAction: () => void putBackDone([task]).catch((err) => toast(failureMessage(err, "The change couldn't be undone."), { error: true })),
        });
      } catch (err) {
        toast(failureMessage(err, `The task couldn't be marked ${done ? "done" : "not done"}. Check your connection and try again.`), { error: true });
      }
    },
    [toast]
  );

  return useMemo(
    () => ({ setValue, isSheetFieldSaving, rename, logToday, followUp, move, qualify, qualifying, park, bringBack, remove, setTaskDone, openOver }),
    [setValue, isSheetFieldSaving, rename, logToday, followUp, move, qualify, qualifying, park, bringBack, remove, setTaskDone, openOver]
  );
}

export type CompanyActions = ReturnType<typeof useCompanyActions>;

// The company's name, or "3 companies".
function who(cs: PipelineEntry[]): string {
  return cs.length === 1 ? cs[0].company : plural(cs.length, "company", "companies");
}

// ", with its open task" or ", with its 3 open tasks" after one company is parked or brought back; ", and 5 open tasks"
// after several.
function withTasks(n: number, companies: number): string {
  if (n === 0) return "";
  if (companies > 1) return `, and ${plural(n, "open task")}`;
  return n === 1 ? ", with its open task" : `, with its ${n.toLocaleString("en-GB")} open tasks`;
}

// The company wording of the park menu (features/tasks/ParkMenu).
export const COMPANY_PARK_MENU = {
  heading: "Park this company",
  foot: "It stays in Active but leaves Where to act and never shows as gone cold or late. Its open tasks are parked with it. Find it under Parked.",
};

// Where a company's qualification notes are: its notes when it has some, or a start on new ones (3.11 reads ?company=).
export function notesLink(c: PipelineEntry, notes: { id: string; pipelineEntryId?: number }[]): { href: string; label: string } {
  const own = notes.find((n) => n.pipelineEntryId === c.id);
  return own
    ? { href: `/notes/${encodeURIComponent(own.id)}`, label: "Qualification notes" }
    : { href: `/notes?company=${c.id}`, label: "Start qualification notes" };
}
