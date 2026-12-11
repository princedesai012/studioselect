export type UploadCandidate = {
  file: File;
  folderName: string | null;
};

const IGNORED_SYSTEM_FILES = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

/**
 * Extracts the immediate parent folder name from a relative file path
 * (e.g. "Haldi/IMG_01.jpg" -> "Haldi", "Wedding/Sangeet/IMG_02.jpg" -> "Sangeet").
 */
export function extractFolderFromRelativePath(
  relativePath: string | undefined | null
): string | null {
  if (!relativePath) return null;
  const parts = relativePath
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length < 2) return null;
  return parts[parts.length - 2] || null;
}

function isIgnoredSystemFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.startsWith(".") || IGNORED_SYSTEM_FILES.has(lower);
}

export function candidatesFromFileList(
  fileList: FileList | null
): UploadCandidate[] {
  if (!fileList?.length) return [];
  const candidates: UploadCandidate[] = [];

  for (const file of Array.from(fileList)) {
    const folderName = extractFolderFromRelativePath(file.webkitRelativePath);
    if (folderName && isIgnoredSystemFile(file.name)) {
      continue;
    }
    candidates.push({ file, folderName });
  }

  return candidates;
}

type WebkitEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (
    success: (file: File) => void,
    error?: (err: unknown) => void
  ) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitEntry[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
};

async function readAllDirectoryEntries(
  reader: NonNullable<WebkitEntry["createReader"]> extends () => infer R ? R : never
): Promise<WebkitEntry[]> {
  const all: WebkitEntry[] = [];
  while (true) {
    const batch = await new Promise<WebkitEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function traverseEntry(
  entry: WebkitEntry,
  parentFolderName: string | null,
  results: UploadCandidate[]
): Promise<void> {
  if (entry.isFile && entry.file) {
    if (parentFolderName && isIgnoredSystemFile(entry.name)) {
      return;
    }
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    results.push({ file, folderName: parentFolderName });
    return;
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const children = await readAllDirectoryEntries(reader);
    for (const child of children) {
      await traverseEntry(child, entry.name, results);
    }
  }
}

export async function collectDroppedUploadItems(
  dataTransfer: DataTransfer
): Promise<UploadCandidate[]> {
  const items = dataTransfer.items;
  if (items && items.length > 0) {
    const entries: WebkitEntry[] = [];
    for (const item of Array.from(items)) {
      const getEntry = (
        item as DataTransferItem & {
          webkitGetAsEntry?: () => WebkitEntry | null;
        }
      ).webkitGetAsEntry;
      if (typeof getEntry === "function") {
        const entry = getEntry.call(item);
        if (entry) entries.push(entry);
      }
    }

    if (entries.length > 0) {
      const results: UploadCandidate[] = [];
      for (const entry of entries) {
        await traverseEntry(entry, null, results);
      }
      return results;
    }
  }

  return candidatesFromFileList(dataTransfer.files);
}
