"use client";

// The quick editor (guide 4.9): one detail changed in one step, in a menu anchored to the value. A choice shows its options
// as chips with the chosen one ticked, then Clear and Edit options. A date has a field, quick picks, then Clear and Save. Text has a field
// (or a 130px text box) with Save. Pick several (GBA trials, N22) ticks and unticks options, each saved as it's ticked,
// and stays open. Enter saves (Ctrl + Enter in a text box), and the screen's toast offers Undo. It closes
// once saved: when saving fails, it stays open with what was typed, and the toast says what wasn't saved.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { choicesOf, toggleChoice } from "@/lib/companies";
import { inputValue, parseValue, quickPicks, sameValue, type FieldValue } from "@/lib/companyEdit";
import type { ChoiceOption, CompanyField } from "@/lib/companySettings";
import Button from "@/ui/Button";
import { ChoiceChip } from "@/ui/ChipGroup";
import Field from "@/ui/Field";
import { DateInput, NumberInput, TextArea, TextInput } from "@/ui/Inputs";
import Menu, { MenuCheck, MenuChoice, MenuFoot, MenuHeading, MenuItem, MenuSeparator } from "@/ui/Menu";
import Avatar from "@/ui/Avatar";
import OptionChip from "@/ui/OptionChip";
import type { MenuBounds } from "@/ui/placeMenu";
import styles from "./Companies.module.css";

function leadEditorBounds(anchor: HTMLElement): MenuBounds | undefined {
  const list = anchor.closest("[data-lead-list]");
  const header = list?.querySelector<HTMLElement>("[data-lead-table-head]");
  const table = !!header?.getClientRects().length;
  const target = table ? list : anchor.closest("article");
  if (!target) return undefined;
  const box = target.getBoundingClientRect();
  return { left: box.left + 8, right: box.right - 8, top: table ? header!.getBoundingClientRect().bottom + 4 : undefined };
}

interface CellEditorProps {
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  field: Pick<CompanyField, "key" | "label" | "type">;
  value: unknown; // what's stored now
  options?: ChoiceOption[]; // a choice field's
  people?: string[]; // a person field's: the team members to pick from
  peopleLoading?: boolean; // the team is still loading, so an empty list doesn't mean there's no one
  optionNotes?: Record<string, string>; // a note beside an option: "Moves it to Deal done"
  required?: string; // the company's name: what to say when it's emptied
  onEditOptions?: () => void; // a choice field: its options dialog
  onAddOption?: { label: string; run: () => void }; // a choice field: add a new option from here ("Add task type…")
  noClear?: boolean; // a choice that always holds one of its options (a task's status)
  today: string;
  onSave: (value: FieldValue) => Promise<boolean>; // true once saved
  onStep?: (step: -1 | 1) => void;
  initialText?: string;
}

export default function CellEditor(props: CellEditorProps) {
  const { field, anchorRef, onClose, onStep, initialText, value, required } = props;
  const text = field.type === "text" || field.type === "long" || field.type === "number";
  const date = field.type === "date";
  const stored = date && typeof value !== "string" ? "" : inputValue(value);
  const [initialValue] = useState(stored);
  const [draft, setDraft] = useState(initialText ?? initialValue);
  const [missing, setMissing] = useState(false);
  const { busy, save } = useSave(props.onSave);

  function saveDraft(raw: string, finish = onClose) {
    const next = date ? raw || undefined : parseValue(field, raw);
    if (required && next === undefined) {
      setMissing(true);
      return;
    }
    void save(next, finish, (!!onStep && raw === initialValue) || sameValue(next, stored));
  }

  const tab = onStep && ((step: -1 | 1) => {
    const advance = () => onStep(step);
    if (text || date) saveDraft(draft, advance);
    else void save(undefined, advance, true);
  });
  const pick = (next: FieldValue) => save(next, onClose, sameValue(next, value));
  const input = {
    draft,
    setDraft: (next: string) => { if (!onStep || !busy) setDraft(next); },
    save: saveDraft,
    busy,
    readOnly: !!onStep && busy,
  };
  return (
    <Menu
      open
      anchorRef={anchorRef}
      onClose={onClose}
      label={field.label}
      onTab={tab}
      avoidToasts={!!onStep}
      placementBounds={onStep ? leadEditorBounds : undefined}
      className={onStep ? styles.leadEditor : undefined}
      form={field.type !== "choice" && field.type !== "choices" && field.type !== "person"}
      initialFocus={text || date ? ["input", "textarea"] : undefined}
    >
      <MenuHeading>{field.label}</MenuHeading>
      {field.type === "choice" ? (
        <ChoiceEditor {...props} onSave={onStep ? pick : props.onSave} />
      ) : field.type === "choices" ? (
        <ChoicesEditor {...props} onSave={onStep ? (next) => save(next) : props.onSave} busy={!!onStep && busy} />
      ) : field.type === "person" ? (
        <PersonEditor {...props} onSave={onStep ? pick : props.onSave} />
      ) : date ? (
        <DateEditor {...props} {...input} />
      ) : (
        <TextEditor {...props} {...input} error={missing && !draft.trim() ? required : undefined} />
      )}
    </Menu>
  );
}

function ChoiceEditor({ value, options = [], optionNotes = {}, noClear, onSave, onEditOptions, onAddOption, onStep }: CellEditorProps) {
  return (
    <>
      {options.map((o) => (
        <MenuChoice key={o.name} checked={value === o.name} keepOpen={!!onStep} onSelect={() => (onStep || value !== o.name) && void onSave(o.name)}>
          <span className={styles.miChoice}>
            <OptionChip tone={o.colour}>{o.name}</OptionChip>
            {optionNotes[o.name] && <small className={styles.miNote}>{optionNotes[o.name]}</small>}
          </span>
        </MenuChoice>
      ))}
      {options.length === 0 && <MenuFoot>No options yet.</MenuFoot>}
      {onAddOption && (
        <>
          <MenuSeparator />
          <MenuItem icon="plus" onSelect={onAddOption.run}>
            {onAddOption.label}
          </MenuItem>
        </>
      )}
      {value !== undefined && value !== "" && !noClear && (
        <>
          <MenuSeparator />
          <MenuItem icon="x" keepOpen={!!onStep} onSelect={() => void onSave(undefined)}>
            Clear
          </MenuItem>
        </>
      )}
      {onEditOptions && (
        <>
          <MenuSeparator />
          <MenuItem icon="sliders" onSelect={onEditOptions}>
            Edit options
          </MenuItem>
        </>
      )}
    </>
  );
}

// One team member, picked as a choice is. A name no longer on any task still shows, so it can be seen and cleared.
function PersonEditor({ value, people = [], peopleLoading, onSave, onStep }: CellEditorProps) {
  const current = typeof value === "string" ? value : "";
  const names = current && !people.includes(current) ? [current, ...people] : people;
  return (
    <>
      {names.map((name) => (
        <MenuChoice key={name} checked={current === name} keepOpen={!!onStep} onSelect={() => (onStep || current !== name) && void onSave(name)}>
          <span className={styles.miPerson}>
            <Avatar name={name} size="chip" />
            {name}
          </span>
        </MenuChoice>
      ))}
      {names.length === 0 && <MenuFoot>{peopleLoading ? "Loading the team…" : "No team members yet. Names appear here once they’re on a task."}</MenuFoot>}
      {current && (
        <>
          <MenuSeparator />
          <MenuItem icon="x" keepOpen={!!onStep} onSelect={() => void onSave(undefined)}>
            Clear
          </MenuItem>
        </>
      )}
    </>
  );
}

// Each tick saves the options picked so far. They're kept here too, so a quick second tick builds on the first before
// the company catches up.
function ChoicesEditor({ value, options = [], onSave, onStep, busy }: CellEditorProps & { busy: boolean }) {
  const [picked, setPicked] = useState<string | undefined>(choicesOf(value).join(", ") || undefined);
  const order = options.map((o) => o.name);
  const save = (next: string | undefined) => {
    if (busy) return;
    const before = picked;
    setPicked(next);
    void onSave(next).then((saved) => !saved && setPicked(before));
  };
  return (
    <>
      {options.map((o) => (
        <MenuCheck key={o.name} checked={choicesOf(picked).includes(o.name)} onSelect={() => save(toggleChoice(picked, o.name, order))}>
          <OptionChip tone={o.colour}>{o.name}</OptionChip>
        </MenuCheck>
      ))}
      {picked && (
        <>
          <MenuSeparator />
          <MenuItem icon="x" keepOpen={!!onStep} onSelect={() => save(undefined)}>
            Clear
          </MenuItem>
        </>
      )}
    </>
  );
}

// A second keystroke waits for the first save. An editor closed meanwhile can't move focus after the save returns.
function useSave(onSave: CellEditorProps["onSave"]) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function save(value: FieldValue, finish?: () => void, unchanged = false): Promise<boolean> {
    if (running.current) return false;
    if (unchanged) {
      finish?.();
      return true;
    }
    running.current = true;
    setBusy(true);
    const saved = await onSave(value);
    running.current = false;
    if (mounted.current) {
      setBusy(false);
      if (saved) finish?.();
    }
    return saved;
  }
  return { busy, save };
}

interface DraftControls {
  draft: string;
  setDraft: (next: string) => void;
  save: (raw: string) => void;
  busy: boolean;
  readOnly: boolean;
}

function DateEditor({ field, value, today, onClose, draft, setDraft, save, busy, readOnly }: CellEditorProps & DraftControls) {
  const stored = typeof value === "string" ? value : "";
  return (
    <>
      <div className={styles.qe}>
        <DateInput
          aria-label={field.label}
          value={draft}
          onChange={setDraft}
          readOnly={readOnly}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save(draft);
            }
          }}
        />
      </div>
      <div className={styles.qeQuick} role="group" aria-label="Quick dates">
        {quickPicks(field.key, today).map((p) => (
          <ChoiceChip key={p.label} pressed={stored === p.iso} onClick={() => save(p.iso)}>
            {p.label}
          </ChoiceChip>
        ))}
      </div>
      <div className={styles.qeActs}>
        {stored && (
          <Button small variant="quiet" onClick={() => save("")}>
            Clear
          </Button>
        )}
        <span className={styles.spacer} />
        <Button small onClick={onClose}>
          Cancel
        </Button>
        <Button small variant="main" busy={busy} busyLabel="Saving…" onClick={() => save(draft)}>
          Save
        </Button>
      </div>
    </>
  );
}

function TextEditor({ field, value, required, initialText, onClose, draft, setDraft, save, busy, readOnly, error }: CellEditorProps & DraftControls & { error?: string }) {
  const stored = inputValue(value);
  const long = field.type === "long";
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (!long || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      save(draft);
    }
  };
  return (
    <>
      <div className={long ? `${styles.qe} ${styles.qeLong}` : styles.qe}>
        <Field label={field.label} hideLabel error={error}>
          {(control) =>
            long ? (
              <TextArea {...control} rows={5} value={draft} readOnly={readOnly} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown}
                onFocus={initialText === undefined ? undefined : (e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)} />
            ) : field.type === "number" ? (
              <NumberInput {...control} inputMode="decimal" value={draft} readOnly={readOnly} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} />
            ) : (
              <TextInput
                {...control}
                value={draft}
                readOnly={readOnly}
                autoComplete="off"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
              />
            )
          }
        </Field>
      </div>
      <div className={styles.qeActs}>
        {stored && !required && (
          <Button small variant="quiet" onClick={() => save("")}>
            Clear
          </Button>
        )}
        <span className={styles.spacer} />
        <Button small onClick={onClose}>
          Cancel
        </Button>
        <Button small variant="main" busy={busy} busyLabel="Saving…" onClick={() => save(draft)}>
          Save
        </Button>
      </div>
      {long && <MenuFoot>Ctrl + Enter saves.</MenuFoot>}
    </>
  );
}
