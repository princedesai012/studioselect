import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExportFilename,
  buildSelectionsCsv,
} from "../src/lib/exportSelections.ts";
import { getThumbnailStoragePath } from "../src/lib/imageThumbnails.ts";
import { formatPgVector } from "../src/lib/faceRecognition.ts";
import { extractFolderFromRelativePath } from "../src/lib/folderUpload.ts";
import {
  buildZipBytes,
  deduplicateZipFilenames,
} from "../src/lib/zipBuilder.ts";
import { mapDatabaseEvent } from "../src/types/studio.ts";
import type { DatabaseEvent } from "../src/types/studio.ts";

describe("exportSelections", () => {
  it("builds properly escaped CSV with headers and MB size", () => {
    const csv = buildSelectionsCsv([
      {
        fileName: 'IMG_001, "Final".jpg',
        folderName: "Haldi",
        selectedAt: "2026-12-01T10:00:00.000Z",
        sizeBytes: 5 * 1024 * 1024,
      },
      {
        fileName: "DSC_1024.jpg",
        selectedAt: "2026-12-01T10:05:00.000Z",
        sizeBytes: 2_621_440,
      },
    ]);

    const lines = csv.split("\r\n");
    assert.equal(lines[0], "file_name,ceremony_folder,selected_at,size_mb");
    assert.equal(
      lines[1],
      '"IMG_001, ""Final"".jpg",Haldi,2026-12-01T10:00:00.000Z,5.00'
    );
    assert.equal(
      lines[2],
      "DSC_1024.jpg,General,2026-12-01T10:05:00.000Z,2.50"
    );
  });

  it("slugifies export filenames cleanly", () => {
    assert.equal(
      buildExportFilename("Rahul & Priya", "Wedding"),
      "rahul-priya-wedding-selections.csv"
    );
    assert.equal(buildExportFilename("   ", "!!!"), "event-selections.csv");
  });
});

describe("imageThumbnails", () => {
  it("prefixes storage paths with thumbs/", () => {
    assert.equal(
      getThumbnailStoragePath("evt-1/abc-photo.jpg"),
      "thumbs/evt-1/abc-photo.jpg"
    );
  });
});

describe("mapDatabaseEvent", () => {
  const baseRow: DatabaseEvent = {
    id: "evt-1",
    studio_id: "std-1",
    client_name: "Aarav & Meera",
    client_email: null,
    event_name: "Wedding",
    event_date: null,
    selection_limit: 150,
    status: "draft",
    selection_submitted_at: null,
    created_at: "2026-12-01T00:00:00.000Z",
  };

  it("maps draft/published/submitted statuses with real selection count", () => {
    assert.equal(mapDatabaseEvent(baseRow, 0).status, "Awaiting selection");
    assert.equal(
      mapDatabaseEvent({ ...baseRow, status: "published" }, 42).status,
      "In progress"
    );
    assert.equal(
      mapDatabaseEvent({ ...baseRow, status: "published" }, 42).selected,
      42
    );
    const submitted = mapDatabaseEvent(
      {
        ...baseRow,
        status: "submitted",
        selection_submitted_at: "2026-12-02T09:00:00.000Z",
      },
      120
    );
    assert.equal(submitted.status, "Completed");
    assert.equal(submitted.selected, 120);
    assert.equal(submitted.selectionSubmittedAt, "2026-12-02T09:00:00.000Z");
  });
});

describe("zipBuilder", () => {
  it("deduplicates duplicate filenames safely", () => {
    assert.deepEqual(
      deduplicateZipFilenames(["IMG_1.jpg", "IMG_1.jpg", "a/b.png"]),
      ["IMG_1.jpg", "IMG_1 (2).jpg", "a_b.png"]
    );
  });

  it("builds a valid PKZIP archive with local, central, and EOCD signatures", () => {
    const data = new TextEncoder().encode("hello photo");
    const zip = buildZipBytes([{ name: "test.txt", data }]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    // Local file header signature PK\x03\x04
    assert.equal(view.getUint32(0, true), 0x04034b50);
    // End of central directory signature PK\x05\x06 at end - 22
    assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
    // Total entries = 1
    assert.equal(view.getUint16(zip.length - 12, true), 1);
  });
});

describe("faceRecognition", () => {
  it("formats 128-d face embeddings into pgvector syntax", () => {
    const vec = formatPgVector([0.12345678, -0.5, Number.NaN]);
    assert.equal(vec, "[0.123457,-0.500000,0]");
  });
});

describe("folderUpload", () => {
  it("extracts ceremony folder name from relative folder paths", () => {
    assert.equal(extractFolderFromRelativePath("Haldi/IMG_001.jpg"), "Haldi");
    assert.equal(
      extractFolderFromRelativePath("Aarav_Wedding/Sangeet/IMG_002.jpg"),
      "Sangeet"
    );
    assert.equal(extractFolderFromRelativePath("IMG_003.jpg"), null);
    assert.equal(extractFolderFromRelativePath(""), null);
  });
});
