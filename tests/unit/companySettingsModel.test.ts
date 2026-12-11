import { describe, expect, it } from "vitest";
import { readCompanySettings, type CompanyField } from "@/lib/companySettingsModel";

const order = ["addedBy", "addedAt", "industry", "product", "pic", "contact", "sourcing", "teamPic", "priority", "reach", "type", "notes"];
const legacy: CompanyField[] = [
  { key: "teamPic", label: "PIC", type: "person", shown: true, own: false },
  { key: "reach", label: "Planned outreach", type: "date", shown: true, own: false },
  { key: "priority", label: "Priority", type: "choice", shown: true, own: false },
  { key: "type", label: "Type", type: "choice", shown: true, own: false },
  { key: "industry", label: "Industry", type: "text", shown: false, own: false },
  { key: "sourcing", label: "How we found it", type: "text", shown: true, own: false },
  { key: "notes", label: "Notes", type: "long", shown: true, own: false },
  { key: "cx_region", label: "Region", type: "text", shown: true, own: true },
];

describe("To approach layout", () => {
  it("shows the leads columns by default and keeps the new fields hidden in other groups", () => {
    const s = readCompanySettings(undefined);
    const leads = s.fields.toApproach.filter((f) => f.shown);
    expect(leads.map((f) => f.key)).toEqual(order);
    expect(leads.map((f) => f.label)).toContain("Desired product");
    expect(leads.map((f) => f.label)).toContain("Lead source");
    for (const group of ["active", "dealDone", "noOrNotNow"] as const) {
      expect(s.fields[group].filter((f) => ["contact", "addedBy", "addedAt"].includes(f.key))).toMatchObject([
        { label: "Contact details", type: "text", shown: false },
        { label: "Added by", type: "addedBy", shown: false },
        { label: "Added on", type: "addedAt", shown: false },
      ]);
    }
  });

  it.each([["How we found it", "Lead source"], ["Origin", "Origin"]])("migrates the stored order and reads %s as %s", (oldLabel, newLabel) => {
    const toApproach = legacy.map((f) => f.key === "sourcing" ? { ...f, label: oldLabel } : f);
    const s = readCompanySettings({ fields: { toApproach } });
    expect(s.fields.toApproach.map((f) => f.key)).toEqual([...order, "cx_region", "gbaTrials"]);
    expect(s.fields.toApproach.find((f) => f.key === "industry")?.shown).toBe(false);
    expect(s.fields.toApproach.find((f) => f.key === "sourcing")?.label).toBe(newLabel);
    expect(s.fields.toApproach.filter((f) => f.key === "pic" || f.key === "product").every((f) => f.shown)).toBe(true);
  });

  it("keeps a team's existing Lead source label and does not repeat a duplicate field key", () => {
    const toApproach = [...legacy.slice(0, -1), { ...legacy.at(-1)!, label: "lead SOURCE" }, legacy[0]];
    const s = readCompanySettings({ fields: { toApproach } });
    expect(s.fields.toApproach.map((f) => f.key)).toEqual([...order, "cx_region", "gbaTrials"]);
    expect(s.fields.toApproach.find((f) => f.key === "sourcing")?.label).toBe("How we found it");
    expect(s.fields.toApproach.find((f) => f.key === "cx_region")?.label).toBe("lead SOURCE");
  });
});
