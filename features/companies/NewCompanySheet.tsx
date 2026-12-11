"use client";

// New company (guide 6.5, 5.3, 5.5, B1, B3): a form with Save. Only the name is needed; it says so when it's missing and
// takes focus back to it. The group it goes in, then what that group's list shows and the contact person. When adding
// fails the sheet stays, with what was typed.
import { useId, useState } from "react";
import { useCompanies } from "@/desk/DeskData";
import { leadDetailFields, maxCompanyId, moveChoices, NAME_MISSING, newCompanyData, newCompanyFields, type CompanyPatch } from "@/lib/companyEdit";
import { COMPANY_GROUPS, TEAM_PIC, type CompanyGroup } from "@/lib/companies";
import type { CompanySettings } from "@/lib/companySettings";
import { failureMessage, useConnection } from "@/lib/connection";
import { useSignedIn } from "@/lib/useSignedIn";
import Button from "@/ui/Button";
import Field from "@/ui/Field";
import { TextInput } from "@/ui/Inputs";
import Sheet, { SheetSpacer } from "@/ui/Sheet";
import { useToast } from "@/ui/Toaster";
import { DetailField, GroupOptions } from "./CompanyInputs";
import { useCompanyCreation } from "./useCompanyCreation";
import { useTeamNames } from "./useTeamNames";
import styles from "./Companies.module.css";

interface NewCompanySheetProps {
  group: CompanyGroup; // the group being looked at
  lead: boolean;
  settings: CompanySettings;
  onClose: () => void;
  onAdded: (id: number, name: string, group: CompanyGroup) => void;
}

export default function NewCompanySheet({ group: initialGroup, lead, settings, onClose, onAdded }: NewCompanySheetProps) {
  const people = useTeamNames().names;
  const companies = useCompanies();
  const person = useSignedIn();
  const { online, status } = useConnection();
  const toast = useToast();
  const [name, setName] = useState("");
  const [group, setGroup] = useState<CompanyGroup>(initialGroup);
  const [values, setValues] = useState<CompanyPatch>({});
  const [missing, setMissing] = useState(false);
  const [tries, setTries] = useState(0);
  const { busy, save } = useCompanyCreation();
  const groupLabel = useId();

  const fields = lead ? leadDetailFields(settings) : newCompanyFields(settings, group);
  const error = missing && !name.trim() ? (lead ? "Enter a company name" : NAME_MISSING) : undefined;
  const unavailable = lead && (!online || !person);

  async function submit() {
    if (busy || unavailable) return;
    setTries((n) => n + 1);
    const clean = name.trim();
    if (!clean) {
      setMissing(true);
      return;
    }
    try {
      const data = newCompanyData(clean, group, fields, values);
      if (lead && person) data[TEAM_PIC] = person.name;
      const id = await save(data, maxCompanyId(companies.rows), person?.name);
      if (id !== undefined) onAdded(id, clean, group);
    } catch (err) {
      toast(failureMessage(err, "The company wasn't added. Check your connection and try again."), { error: true });
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="New company"
      size="wide"
      short={lead}
      initialFocus="input"
      footer={
        <>
          <SheetSpacer />
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="main" className={lead ? styles.leadButton : undefined} busy={busy} disabled={unavailable} busyLabel="Adding…" onClick={() => void submit()}>
            {lead ? "Add lead" : "Add company"}
          </Button>
        </>
      }
    >
      <fieldset className={`${styles.newForm}${lead ? ` ${styles.newLeadForm}` : ""}`} disabled={busy || unavailable}>
        <Field label="Company name" error={error} focusKey={tries}>
          {(control) => (
            <TextInput
              {...control}
              className={styles.bigName}
              value={name}
              placeholder="Who are they?"
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
          )}
        </Field>
        {!lead && (
          <div>
            <span className={styles.fieldLabel} id={groupLabel}>
              Goes in
            </span>
            <GroupOptions groups={COMPANY_GROUPS} value={group} onChange={setGroup} labelledBy={groupLabel} four />
          </div>
        )}
        {fields.map((f) => (
          <DetailField key={f.key} field={f} value={values[f.key]} options={moveChoices(settings, f.key)} people={people} onChange={(v) => setValues((now) => ({ ...now, [f.key]: v }))} />
        ))}
        {!lead && <p className={styles.help}>Everything except the name is optional, and more fields are in the record once it’s added.</p>}
      </fieldset>
      {lead && status === "offline" && <p className={styles.help} role="status">Offline. Leads can&apos;t be added.</p>}
    </Sheet>
  );
}
