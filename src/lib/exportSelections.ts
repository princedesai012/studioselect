export type ExportableSelection = {
  fileName: string;
  folderName?: string;
  selectedAt: string;
  sizeBytes: number;
};

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildSelectionsCsv(rows: ExportableSelection[]): string {
  const header = ["file_name", "ceremony_folder", "selected_at", "size_mb"].join(",");
  const lines = rows.map((row) =>
    [
      escapeCsvCell(row.fileName),
      escapeCsvCell(row.folderName ?? "General"),
      escapeCsvCell(row.selectedAt),
      (row.sizeBytes / (1024 * 1024)).toFixed(2),
    ].join(",")
  );
  return [header, ...lines].join("\r\n");
}

export function buildExportFilename(client: string, title: string): string {
  const slug = `${client}-${title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "event"}-selections.csv`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
