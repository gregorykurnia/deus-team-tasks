"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { PipelineEntry } from "@/lib/clientTypes";
import { maxCompanyId, newCompanyData, type CompanyPatch } from "@/lib/companyEdit";
import { COMPANY_GROUP_LABELS, companyGroup, normalizeKey, productOptions, TEAM_PIC } from "@/lib/companies";
import { matchingCompanies } from "@/lib/companySearch";
import type { CompanyField } from "@/lib/companySettings";
import { failureMessage } from "@/lib/connection";
import { normalizeSectorKey } from "@/lib/historicalClientTypes";
import Button, { buttonClass } from "@/ui/Button";
import Combobox from "@/ui/Combobox";
import Icon from "@/ui/Icon";
import { TextInput } from "@/ui/Inputs";
import { useScopedToast } from "@/ui/Toaster";
import { useCompanyCreation } from "./useCompanyCreation";
import styles from "./Companies.module.css";

function commonValues(companies: PipelineEntry[], field: "industry" | "sourcing", keyOf: (value: string) => string) {
  const counts = new Map<string, number>();
  for (const company of companies) {
    const value = company[field];
    const name = typeof value === "string" ? value.trim() : "";
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const ordered = [...counts].sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b));
  const spellings = new Map<string, string>();
  for (const [name] of ordered) {
    const key = keyOf(name);
    if (!spellings.has(key)) spellings.set(key, name);
  }
  return [...spellings.values()];
}

interface QuickAddLeadProps {
  companies: PipelineEntry[];
  fields: CompanyField[];
  person: string | null;
  online: boolean;
  offline: boolean;
  signInHref: string;
  onOpenSheet: () => void;
  onAdded: (id: number, name: string) => void;
}

export default function QuickAddLead({ person, signInHref, onOpenSheet, ...rest }: QuickAddLeadProps) {
  return (
    <div className={styles.quickAdd}>
      {!person ? (
        <Link href={signInHref} className={buttonClass("secondary")}>Sign in to add leads</Link>
      ) : (
        <>
          <div className={styles.phoneLead}>
            <Button variant="main" className={styles.leadButton} disabled={!rest.online} onClick={onOpenSheet}>
              <Icon name="plus" size={16} /> Add lead
            </Button>
            {rest.offline && <span role="status">Offline. Leads can&apos;t be added.</span>}
          </div>
          <LeadForm key={person} {...rest} person={person} />
        </>
      )}
    </div>
  );
}

function LeadForm({ companies, fields, person, online, offline, onAdded }: Omit<QuickAddLeadProps, "signInHref" | "onOpenSheet" | "person"> & { person: string }) {
  const [name, setName] = useState("");
  const [values, setValues] = useState<CompanyPatch>({});
  const [missing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  const retryToast = useRef<number | null>(null);
  const toast = useScopedToast();
  const { busy, save } = useCompanyCreation();
  const id = useId();
  const duplicate = useMemo(() => matchingCompanies(name, companies)[0], [name, companies]);
  const suggestions = useMemo(() => ({
    industry: commonValues(companies, "industry", normalizeSectorKey),
    product: productOptions(companies.filter((company) => typeof company.product === "string")).map(({ label }) => label),
    sourcing: commonValues(companies, "sourcing", normalizeKey),
  }), [companies]);
  const error = missing && !name.trim();
  const note = error ? "Enter a company name" : duplicate && `Already in ${COMPANY_GROUP_LABELS[companyGroup(duplicate)]}: ${duplicate.company}`;

  useLayoutEffect(() => {
    if (!busy && refocus.current) {
      refocus.current = false;
      // Preserve focus if the user moved to another part of the page during the save.
      if (document.activeElement === document.body || form.current?.contains(document.activeElement)) nameInput.current?.focus();
    }
  }, [busy, name]);

  function dismissRetry() {
    if (retryToast.current !== null) toast.dismiss(retryToast.current);
    retryToast.current = null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !online) return;
    if (!name.trim()) {
      setMissing(true);
      nameInput.current?.focus();
      return;
    }
    dismissRetry();
    const data = { ...newCompanyData(name, "toApproach", fields, values), [TEAM_PIC]: person };
    try {
      const saved = await save(data, maxCompanyId(companies), person);
      if (saved === undefined) return;
      refocus.current = true;
      setName("");
      setValues({});
      setMissing(false);
      onAdded(saved, data.company);
    } catch (err) {
      retryToast.current = toast(failureMessage(err, "The lead wasn’t added."), {
        error: true,
        action: "Try again",
        onAction: () => form.current?.requestSubmit(),
      });
    }
  }

  function submitOnEnter(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || event.defaultPrevented || !(event.target instanceof HTMLInputElement)) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }

  return (
    <form className={styles.leadForm} ref={form} aria-label="Quick add lead" onSubmit={(event) => void submit(event)} onKeyDown={submitOnEnter}>
      <div className={styles.leadFields}>
        <div className={styles.leadField}>
          <label htmlFor={`${id}-name`}>Company</label>
          <TextInput id={`${id}-name`} ref={nameInput} className={styles.leadInput} autoComplete="off" disabled={busy || !online}
            aria-required="true" aria-invalid={error || undefined} aria-describedby={note ? `${id}-note` : undefined}
            value={name} onChange={(event) => { dismissRetry(); setName(event.target.value); }} />
        </div>
        {fields.map(({ key, label }) => {
          const value = String(values[key] ?? "");
          const change = (text: string) => {
            dismissRetry();
            setValues((draft) => ({ ...draft, [key]: text }));
          };
          const control = { id: `${id}-${key}`, disabled: busy || !online, className: styles.leadInput };
          const offersValues = key === "industry" || key === "product" || key === "sourcing";
          const keyOf = key === "industry" ? normalizeSectorKey : normalizeKey;
          const comma = key === "product" ? value.lastIndexOf(",") : -1;
          const prefix = comma < 0 ? "" : `${value.slice(0, comma + 1)} `;
          const typed = keyOf(value.slice(comma + 1));
          return (
            <div className={styles.leadField} key={key}>
              <label htmlFor={control.id}>{label}</label>
              {offersValues ? (
                <Combobox {...control} listClassName={styles.leadSuggestions} text={value} onText={change} onPick={(picked) => change(prefix + picked)} highlightFirst={false}
                  options={suggestions[key].filter((option) => keyOf(option).includes(typed) && keyOf(option) !== typed).slice(0, 6)
                    .map((option) => ({ key: option, content: <span className={styles.leadOption}>{option}</span> }))} />
              ) : (
                <TextInput {...control} autoComplete="off" value={value} onChange={(event) => change(event.target.value)} />
              )}
            </div>
          );
        })}
      </div>
      <div className={styles.leadActions}>
        <div className={styles.leadNotes} data-named={note ? true : undefined}>
          {note && <p id={`${id}-note`} role={error ? "alert" : "status"}>{note}</p>}
          {offline && <p role="status">Offline. Leads can&apos;t be added.</p>}
          <span className="sr-only" role="status">{busy ? "Adding lead…" : ""}</span>
        </div>
        <Button type="submit" variant="secondary" className={styles.leadButton} small disabled={!online} busy={busy} busyLabel="Adding…">
          Add lead
        </Button>
      </div>
    </form>
  );
}
