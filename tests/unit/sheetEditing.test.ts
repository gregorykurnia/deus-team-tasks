import { describe, expect, it } from "vitest";
import type { PipelineEntry } from "@/lib/clientTypes";
import { holdLeadRow, sheetStartCharacter } from "@/features/companies/sheetEditing";

const keydown = { key: "P", ctrlKey: false, metaKey: false, altKey: false, isComposing: false };
const lead = (id: number, industry?: string): PipelineEntry => ({ id, industry, company: `Lead ${id}` });

describe("lead sheet keyboard", () => {
  it.each(["P", "+", "@", "8", "é", "𠮷"])("starts the draft with %s", (key) => {
    expect(sheetStartCharacter({ ...keydown, key })).toBe(key);
  });

  it.each(["Tab", "Escape", "ArrowRight", "Dead", "Process"])("leaves %s to the button and browser", (key) => {
    expect(sheetStartCharacter({ ...keydown, key })).toBeUndefined();
  });

  it.each(["ctrlKey", "metaKey", "altKey", "isComposing"] as const)("leaves %s input alone", (modifier) => {
    expect(sheetStartCharacter({ ...keydown, [modifier]: true })).toBeUndefined();
  });

  it("holds a re-sorted lead at its row position with the live value even when another lead has the same value", () => {
    const changed = lead(1, "New");
    const other = lead(2, "New");
    expect(holdLeadRow([other, changed], changed, 0)).toEqual([changed, other]);
  });

  it("holds a lead that falls out of the search and leaves other results in order", () => {
    const edited = lead(2);
    expect(holdLeadRow([lead(1), lead(3)], edited, 1)).toEqual([lead(1), edited, lead(3)]);
    expect(holdLeadRow([], edited, 2)).toEqual([edited]);
  });
});
