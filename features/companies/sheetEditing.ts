import type { PipelineEntry } from "@/lib/clientTypes";

export function sheetStartCharacter({ key, altKey, ctrlKey, metaKey, isComposing }: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "isComposing">): string | undefined {
  return !altKey && !ctrlKey && !metaKey && !isComposing && [...key].length === 1 ? key : undefined;
}

// Keep the current lead in place while its saved values stream in, even if it no longer matches the search.
export function holdLeadRow(rows: PipelineEntry[], lead: PipelineEntry, index: number): PipelineEntry[] {
  if (rows[index]?.id === lead.id) return rows;
  const held = rows.filter((row) => row.id !== lead.id);
  held.splice(index, 0, lead);
  return held;
}
