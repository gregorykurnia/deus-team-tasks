import { jakartaDateTime } from "./dates";

export function csvTimestamp(value: unknown): string {
  const stamp = jakartaDateTime(value);
  return stamp ? `${stamp.date} ${stamp.time}` : "";
}

export function escapeCsvValue(value: unknown): string {
  let text = value == null ? "" : String(value);
  // Text that a spreadsheet would run as a formula is kept as plain text.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCsvValue).join(","))
    .join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();

  // Safari may still be reading the Blob after click() returns. Revoking the
  // URL immediately can produce a zero-byte or damaged download on macOS.
  window.setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}
