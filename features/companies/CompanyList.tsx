"use client";

// The list (guide 4.9, 5.7): the head sorts, then one row per company, 100 at a time. The first column (a badge in the
// group's colour, the name, and a contact or industry where needed) stays pinned when the list scrolls sideways. Every shown
// field is a cell, and every cell is a button that opens its quick editor. The name opens the record, and so does a click
// anywhere else on the row; ⋯ opens the row menu. On phones the head goes and each row becomes a card with labelled details.
// Parked companies (N20) get a Comes back column, a ringed pill like a parked task's. While selecting several (Active), a
// checkbox leads each row, the head's ticks every row shown, the name is plain text and a row's click ticks it.
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { PipelineEntry } from "@/lib/clientTypes";
import { searchedFields, type CompanyGroup, type CompanySortDir } from "@/lib/companies";
import type { CompanyField, CompanySettings } from "@/lib/companySettings";
import { isReadOnlyCompanyField, LEAD_COLUMN_WIDTHS } from "@/lib/companySettingsModel";
import { COMES_BACK } from "@/lib/companies";
import { cellOf, cellWords, COMES_BACK_LABEL, gridOf, subline, type Cell } from "@/lib/companyView";
import { parkedLabel } from "@/lib/parking";
import { isTagged, useArrivals } from "@/lib/liveChanges";
import { initials } from "@/lib/people";
import Avatar from "@/ui/Avatar";
import Button from "@/ui/Button";
import DoneCircle from "@/ui/DoneCircle";
import Highlight from "@/ui/Highlight";
import Icon from "@/ui/Icon";
import OptionChip from "@/ui/OptionChip";
import SelectBox from "@/ui/SelectBox";
import Pill from "@/ui/Pill";
import { LiveTag } from "@/ui/Tag";
import { sheetStartCharacter } from "./sheetEditing";
import styles from "./Companies.module.css";

const num = (n: number) => n.toLocaleString("en-GB");

interface CompanyListProps {
  summary: ReactNode;
  companies: PipelineEntry[]; // what's shown, in order
  justAdded: ReadonlySet<number>;
  hidden: number; // matching companies beyond them
  pageSize: number;
  group: CompanyGroup;
  fields: CompanyField[]; // the shown ones
  settings: CompanySettings;
  query: string;
  today: string;
  sort: { key: string; dir: CompanySortDir };
  onSort: (key: string) => void;
  onMore: () => void;
  recordHref: (id: number) => string; // opens the company record over the list
  onEdit: (anchor: HTMLElement, company: PipelineEntry, field: CompanyField) => void;
  onEditLead: (anchor: HTMLElement, company: PipelineEntry, field: CompanyField, initialText?: string) => void;
  openCell?: { id: number; key: string };
  onRowMenu: (anchor: HTMLElement, company: PipelineEntry) => void;
  onQualify: (company: PipelineEntry) => void;
  canQualify: boolean;
  qualifying: ReadonlySet<number>;
  comesBack?: boolean; // the parked companies: when each comes back
  selecting?: { head: boolean | "mixed"; chosen: ReadonlySet<string>; onHead: () => void; onToggle: (id: string) => void };
}

// A click on the row that isn't on a cell, the menu or the name opens the record, as the name's link would.
function openFromRow(e: MouseEvent<HTMLElement>) {
  if (!(e.target instanceof Element) || e.target.closest("a, button, input, [data-readonly]")) return;
  e.currentTarget.querySelector<HTMLAnchorElement>("a[data-row-link]")?.click();
}

export function revealLeadCell(cell: HTMLElement) {
  cell.scrollIntoView({ block: "nearest", inline: "nearest" });
  const port = cell.closest<HTMLElement>(`.${styles.wrap}`);
  const pinned = cell.parentElement?.querySelector(`.${styles.qualified}`);
  if (!port || !pinned || getComputedStyle(pinned).position !== "sticky") return;
  const { left, right } = cell.getBoundingClientRect();
  const visibleLeft = pinned.getBoundingClientRect().right + 1;
  const visibleRight = port.getBoundingClientRect().right - 1;
  if (left < visibleLeft) port.scrollLeft += left - visibleLeft;
  else if (right > visibleRight) port.scrollLeft += Math.min(right - visibleRight, left - visibleLeft);
}

function columnStyle(index: number | undefined) {
  if (index === undefined) return undefined;
  return {
    "--lead-cell-opacity": `var(--lead-column-${index}-opacity, 1)`,
    "--lead-cell-pointer": `var(--lead-column-${index}-pointer, auto)`,
  } as CSSProperties;
}

// coldIcon: a last action that has gone cold carries the snowflake (the record shows it; the list keeps just the words).
export function CellValue({ cell, query, searched, coldIcon }: { cell: Cell; query: string; searched: boolean; coldIcon?: boolean }) {
  switch (cell.kind) {
    case "empty":
      return null;
    case "choice":
      return <OptionChip tone={cell.colour}>{cell.label}</OptionChip>;
    case "choices":
      return (
        <span className={styles.chips}>
          {cell.items.map((i) => (
            <OptionChip key={i.label} tone={i.colour}>
              {i.label}
            </OptionChip>
          ))}
        </span>
      );
    case "date":
      if (cell.pill) {
        const pill = (
          <Pill tone={cell.tone === "plain" ? "calm" : cell.tone} icon={cell.tone === "red" ? "alert" : undefined} title={cell.title}>
            {cell.date ?? cell.label}
          </Pill>
        );
        // The date in the pill, and "Tomorrow" or "Missed by 3 days" under it in its tone (N31).
        if (!cell.word) return pill;
        return (
          <span className={styles.dateStack}>
            {pill}{" "}
            <span className={cell.tone === "red" ? styles.redWords : cell.tone === "amber" ? styles.amberWords : styles.dv}>{cell.word}</span>
          </span>
        );
      }
      return (
        <span className={cell.tone === "red" ? styles.redWords : cell.tone === "amber" ? styles.amberWords : styles.dv} title={cell.title}>
          {coldIcon && cell.tone === "red" && cell.title.endsWith("Gone cold") && <Icon name="snow" size={14} className={styles.coldIcon} />}
          {cell.label}
        </span>
      );
    case "number":
      return <span className={styles.nv}>{cell.label}</span>;
    case "stamp":
      return <span className={styles.stamp} title={cell.title}>{cell.label}</span>;
    case "person":
      return (
        <span className={styles.teamPic} title={cell.label}>
          <Avatar name={cell.label} size="chip" />
          <span>{searched ? <Highlight text={cell.label} query={query} /> : cell.label}</span>
        </span>
      );
    case "text":
      return (
        <span className={styles.tx} title={cell.label}>
          {searched ? <Highlight text={cell.label} query={query} /> : cell.label}
        </span>
      );
  }
}

// On phones these say what they are on their own, so they drop their label; Priority and Last action keep theirs (guide 5.13).
const BARE_ON_PHONE = new Set(["status", "answer", "target", "reach", "type"]);

function ReadOnlyCell({ field, cell, column }: { field: CompanyField; cell: Cell; column?: number }) {
  return (
    <div className={`${styles.cell} ${styles.readOnlyCell}`} data-readonly data-lead-column={column} style={columnStyle(column)}>
      <span className={styles.lbl}>{field.label}</span>
      {cell.kind === "empty" ? (
        <span className={styles.none}>–</span>
      ) : field.type === "addedBy" ? (
        <span className={styles.addedBy} tabIndex={0} role="img" aria-label={`Added by ${cell.label}`} title={cell.label}>
          <Avatar name={cell.label} size="chip" />
          <span className={styles.addedByName} aria-hidden="true">{cell.label}</span>
        </span>
      ) : (
        <CellValue cell={cell} query="" searched={false} />
      )}
    </div>
  );
}

export default function CompanyList(props: CompanyListProps) {
  const { summary, companies, justAdded, hidden, pageSize, group, fields, settings, query, today, sort, onSort, onMore, recordHref, onEdit, onEditLead, openCell, onRowMenu, onQualify, canQualify, qualifying, comesBack, selecting } = props;
  const leads = group === "toApproach";
  const industryColumn = leads && fields.some((field) => field.key === "industry");
  const grid = gridOf(fields, comesBack, leads);
  const scrollPort = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const port = scrollPort.current;
    const content = table.current;
    if (!port || !content) return;
    const measure = () => {
      const left = port.scrollLeft > 1;
      const right = port.scrollWidth - port.clientWidth - port.scrollLeft > 1;
      setEdges((previous) => previous.left === left && previous.right === right ? previous : { left, right });
      if (!leads) return;
      const header = content.querySelector("[data-lead-table-head]");
      const pin = header?.querySelector(`.${styles.qualified}`);
      if (!header?.getClientRects().length || !pin) return;
      const first = pin.getBoundingClientRect().right;
      const last = port.getBoundingClientRect().right;
      const columns = [...header.querySelectorAll<HTMLElement>("[data-lead-column]")].map((column) => {
        const rect = column.getBoundingClientRect();
        return { index: column.dataset.leadColumn, visible: rect.left >= first - 1 && rect.right <= last + 1 };
      });
      for (const { index, visible } of columns) {
        content.style.setProperty(`--lead-column-${index}-opacity`, visible ? "1" : "0");
        content.style.setProperty(`--lead-column-${index}-pointer`, visible ? "auto" : "none");
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(port);
    observer.observe(content);
    port.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      port.removeEventListener("scroll", measure);
    };
  }, [leads, fields]);

  // Another group starts at its first column, not where the last group was scrolled sideways.
  useEffect(() => {
    scrollPort.current?.scrollTo({ left: 0 });
  }, [group]);

  const arrivals = useArrivals("companies");
  const searchedKeys = new Set(searchedFields(group));
  const head = (label: string, key: string, column?: number) => {
    const on = sort.key === key;
    return (
      <button key={key} type="button" className={styles.sortHead} aria-current={on || undefined} data-lead-column={column} style={columnStyle(column)} onClick={() => onSort(key)}>
        {label}
        {on && (
          <>
            <span className="sr-only">, sorted {sort.dir === "asc" ? "ascending" : "descending"}</span>
            <Icon name={sort.dir === "asc" ? "up" : "down"} size={13} />
          </>
        )}
      </button>
    );
  };
  return (
    <>
      <div className={styles.listTop}>
        {summary}
        {(edges.left || edges.right) && (
          <div className={styles.columnNav} role="group" aria-label="Scroll company columns">
            <span>More columns</span>
            <button type="button" aria-label="Scroll columns left" aria-disabled={!edges.left} onClick={() => edges.left && scrollPort.current?.scrollBy({ left: -240 })}>
              <Icon name="left" size={16} />
            </button>
            <button type="button" aria-label="Scroll columns right" aria-disabled={!edges.right} onClick={() => edges.right && scrollPort.current?.scrollBy({ left: 240 })}>
              <Icon name="right" size={16} />
            </button>
          </div>
        )}
      </div>
      <div className={styles.wrap} ref={scrollPort} data-more-left={edges.left || undefined} data-more-right={edges.right || undefined}
        data-lead-columns={leads || undefined} onFocus={leads && !openCell ? (event) => {
          const column = event.target.closest<HTMLElement>("[data-lead-column]");
          if (column && getComputedStyle(column).opacity === "0") revealLeadCell(column);
        } : undefined}>
        <div ref={table} className={`${styles.table}${leads ? ` ${styles.leads}` : ""}`} style={{
          "--cols": grid.columns,
          "--minw": `${grid.minWidth}px`,
          "--lead-company-width": leads ? `${LEAD_COLUMN_WIDTHS.company}px` : undefined,
        } as CSSProperties}>
          <div className={styles.head} data-lead-table-head={leads || undefined}>
            <div className={styles.name}>
              {selecting && <SelectBox checked={selecting.head} label="Select every company shown" onClick={selecting.onHead} />}
              {head("Company", "company")}
            </div>
            {leads && <span className={styles.qualified}>Qualified</span>}
            {fields.map((f, index) => head(f.label, f.key, leads ? index : undefined))}
            {comesBack && head(COMES_BACK_LABEL, COMES_BACK)}
            <span />
          </div>
          <div className={styles.list}>
            {companies.map((c) => {
              const sub = industryColumn ? "" : subline(c, group);
              const arrival = arrivals.get(String(c.id)) ?? "none";
              const added = justAdded.has(c.id) || (leads && arrival === "added");
              return (
                <article
                  key={c.id}
                  className={styles.row}
                  aria-label={c.company}
                  onClick={(e) => {
                    if (!selecting) openFromRow(e);
                    else if (e.target instanceof Element && !e.target.closest("a, button, input")) selecting.onToggle(String(c.id));
                  }}
                  data-new={arrival !== "none" || undefined}
                >
                  <div className={styles.name}>
                    {selecting && <SelectBox checked={selecting.chosen.has(String(c.id))} label={`Select: ${c.company}`} onClick={() => selecting.onToggle(String(c.id))} />}
                    <span className={`${styles.mono} ${styles[group]}`} aria-hidden="true">
                      {initials(c.company)}
                    </span>
                    <div className={styles.who}>
                      <p className={styles.title}>
                        {selecting ? (
                          <Highlight text={c.company} query={query} />
                        ) : (
                          <Link href={recordHref(c.id)} scroll={false} className={styles.nameLink} data-row-link>
                            <Highlight text={c.company} query={query} />
                          </Link>
                        )}
                      </p>
                      {(sub || (!added && isTagged(arrival))) && (
                        <p className={styles.meta}>
                          {sub && <Highlight text={sub} query={query} />}
                          {!added && isTagged(arrival) && (
                            <span className={sub ? styles.liveGap : undefined}>
                              <LiveTag />
                            </span>
                          )}
                        </p>
                      )}
                      {added && <p className={styles.meta}><LiveTag>Just added</LiveTag></p>}
                    </div>
                  </div>
                  {leads && (
                    <div className={styles.qualified}>
                      <DoneCircle
                        kind="prospect"
                        done={false}
                        title={c.company}
                        aria-label={`Move ${c.company} to Active`}
                        disabled={!canQualify || qualifying.has(c.id)}
                        aria-busy={qualifying.has(c.id) || undefined}
                        className={styles.qualify}
                        style={{ "--kind": "var(--g-lead)" } as CSSProperties}
                        onClick={() => onQualify(c)}
                      />
                      <span className={styles.lbl} aria-hidden="true">Qualified</span>
                    </div>
                  )}
                  {fields.map((f, index) => {
                    const cell = cellOf(c, f, group, settings, today);
                    const column = leads ? index : undefined;
                    if (isReadOnlyCompanyField(f.type)) return <ReadOnlyCell key={f.key} field={f} cell={cell} column={column} />;
                    const labelledLeadDetail = leads && (f.key === "reach" || f.key === "type");
                    const classes = [styles.cell, (f.type === "long" || labelledLeadDetail) && styles.long, cell.kind === "empty" && styles.emptyCell, !labelledLeadDetail && BARE_ON_PHONE.has(f.key) && styles.bare];
                    return (
                      <button
                        key={f.key}
                        type="button"
                        className={classes.filter(Boolean).join(" ")}
                        aria-label={`${f.label}: ${cellWords(cell)}. Change`}
                        aria-expanded={leads ? openCell?.id === c.id && openCell.key === f.key : undefined}
                        data-lead-column={column}
                        style={columnStyle(column)}
                        data-sheet-field={leads ? f.key : undefined}
                        onClick={(e) => (leads ? onEditLead : onEdit)(e.currentTarget, c, f)}
                        onKeyDown={leads && (f.type === "text" || f.type === "long") ? (e) => {
                          const character = sheetStartCharacter(e.nativeEvent);
                          if (character === undefined || e.defaultPrevented) return;
                          e.preventDefault();
                          onEditLead(e.currentTarget, c, f, character);
                        } : undefined}
                      >
                        <span className={styles.lbl} aria-hidden="true">
                          {f.label}
                        </span>{" "}
                        {leads && f.key === "contact" && <span className={styles.contactEdit} aria-hidden="true">Edit</span>}
                        {cell.kind === "empty" ? (
                          <span className={styles.none} aria-hidden="true">
                            –
                          </span>
                        ) : (
                          <CellValue cell={cell} query={query} searched={searchedKeys.has(f.key)} />
                        )}
                      </button>
                    );
                  })}
                  {comesBack && (
                    <div className={`${styles.cell} ${styles.bare}`}>
                      <span className={styles.lbl}>{COMES_BACK_LABEL}</span>{" "}
                      <Pill tone="none">
                        {parkedLabel({ parkedAt: c.parkedAt, parkedUntil: c.parkedUntil }, today)}
                      </Pill>
                    </div>
                  )}
                  <button
                    type="button"
                    className={styles.rowMenu}
                    aria-label={`More for ${c.company}`}
                    aria-haspopup="menu"
                    onClick={(e) => onRowMenu(e.currentTarget, c)}
                  >
                    <Icon name="more" />
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </div>
      {hidden > 0 && (
        <div className={styles.more}>
          Showing {num(companies.length)} of {num(companies.length + hidden)}
          <Button small onClick={onMore}>
            Show {num(Math.min(pageSize, hidden))} more
          </Button>
        </div>
      )}
    </>
  );
}
