import { describe, expect, it } from "vitest";
import { escapeCsvValue } from "@/lib/exportCsv";
import { companiesCsv } from "@/lib/exports";

describe("CSV values", () => {
  it("quotes text, and keeps text a spreadsheet would run as a formula as plain text", () => {
    expect(escapeCsvValue('Say "hi"')).toBe('"Say ""hi"""');
    expect(escapeCsvValue("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(escapeCsvValue("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(escapeCsvValue(-5)).toBe('"-5"');
    expect(escapeCsvValue(null)).toBe('""');
  });

  it("exports company attribution, contact details, and the Jakarta timestamp", () => {
    const contact = "+62 812 5555 1234, maya@juniper.example";
    const { rows } = companiesCsv([
      { id: 1, company: "Juniper Works", addedBy: "Maya Chen", addedAt: Date.parse("2026-12-11T07:32:00Z"), contact },
      { id: 2, company: "Legacy company" },
      { id: 3, company: "Invalid timestamp", addedAt: 1e20 },
    ], [
      { key: "addedBy", label: "Added by" },
      { key: "addedAt", label: "Added on" },
      { key: "contact", label: "Contact details" },
    ], "To approach", "2026-12-11");
    expect(rows).toEqual([["Maya Chen", "2026-12-11 14:32", contact], ["", "", ""], ["", "", ""]]);
    expect(rows[0].map(escapeCsvValue).join(",")).toBe(`"Maya Chen","2026-12-11 14:32","'${contact}"`);
  });
});
