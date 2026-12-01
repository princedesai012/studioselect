import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  RotateCcw,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import {
  buildExportFilename,
  buildSelectionsCsv,
  downloadCsvFile,
} from "../../lib/exportSelections";
import { getThumbnailStoragePath } from "../../lib/imageThumbnails";

export type SelectionViewerEvent = {
  id: string;
  client: string;
  title: string;
  limit: number;
  dbStatus: "draft" | "published" | "submitted" | "archived";
  selectionSubmittedAt: string | null;
};

type SelectedPhotoItem = {
  id: string;
  fileName: string;
  sizeBytes: number;
  selectedAt: string;
  signedUrl: string | null;
};

type SelectionViewerModalProps = {
  event: SelectionViewerEvent;
  studioId: string;
  onClose: () => void;
  onReopened: (eventId: string) => void;
};

export default function SelectionViewerModal({
  event,
  studioId,
  onClose,
  onReopened,
}: SelectionViewerModalProps) {
  const [items, setItems] = useState<SelectedPhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [reopening, setReopening] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSelections() {
      setLoading(true);
      setMessage("");
      setMessageError(false);

      const { data: selectionRows, error: selError } = await supabase
        .from("selections")
        .select("photo_id, selected_at")
        .eq("event_id", event.id)
        .order("selected_at", { ascending: true });

      if (cancelled) return;

      if (selError) {
        setMessage("Could not load selections: " + selError.message);
        setMessageError(true);
        setLoading(false);
        return;
      }

      const selections = selectionRows ?? [];
      if (selections.length === 0) {
        setItems([]);
        setLoading(false);
        return;
      }

      const photoIds = selections.map((row) => row.photo_id as string);
      const { data: photoRows, error: photoError } = await supabase
        .from("event_photos")
        .select("id, storage_path, file_name, size_bytes")
        .eq("event_id", event.id)
        .in("id", photoIds);

      if (cancelled) return;

      if (photoError) {
        setMessage("Could not load selected photo details: " + photoError.message);
        setMessageError(true);
        setLoading(false);
        return;
      }

      const photos = photoRows ?? [];
      const photoById = new Map(photos.map((photo) => [photo.id as string, photo]));

      const storagePaths = photos
        .map((photo) => photo.storage_path as string)
        .filter(Boolean);

      const signedUrlByPath = new Map<string, string | null>();
      if (storagePaths.length > 0) {
        const thumbPaths = storagePaths.map(getThumbnailStoragePath);
        const { data: thumbSignedFiles } = await supabase.storage
          .from("event-photos")
          .createSignedUrls(thumbPaths, 60 * 60);

        const missingOriginalPaths: string[] = [];
        for (let i = 0; i < storagePaths.length; i += 1) {
          const originalPath = storagePaths[i];
          const thumbUrl = thumbSignedFiles?.[i]?.signedUrl ?? null;
          if (thumbUrl) {
            signedUrlByPath.set(originalPath, thumbUrl);
          } else {
            missingOriginalPaths.push(originalPath);
          }
        }

        if (missingOriginalPaths.length > 0) {
          const { data: signedFiles } = await supabase.storage
            .from("event-photos")
            .createSignedUrls(missingOriginalPaths, 60 * 60);

          for (const file of signedFiles ?? []) {
            if (file.path) {
              signedUrlByPath.set(file.path, file.signedUrl);
            }
          }
        }
      }

      if (cancelled) return;

      const merged: SelectedPhotoItem[] = [];
      for (const sel of selections) {
        const photo = photoById.get(sel.photo_id as string);
        if (!photo) continue;
        merged.push({
          id: photo.id as string,
          fileName: photo.file_name as string,
          sizeBytes: Number(photo.size_bytes ?? 0),
          selectedAt: sel.selected_at as string,
          signedUrl: signedUrlByPath.get(photo.storage_path as string) ?? null,
        });
      }

      setItems(merged);
      setLoading(false);
    }

    void loadSelections();

    return () => {
      cancelled = true;
    };
  }, [event.id]);

  function handleExportCsv() {
    if (items.length === 0) return;
    const csv = buildSelectionsCsv(
      items.map((item) => ({
        fileName: item.fileName,
        selectedAt: item.selectedAt,
        sizeBytes: item.sizeBytes,
      }))
    );
    downloadCsvFile(buildExportFilename(event.client, event.title), csv);
    setMessage(`Exported ${items.length} filename(s) to CSV.`);
    setMessageError(false);
  }

  function handleCopyFilenames() {
    if (items.length === 0) return;
    const text = items.map((item) => item.fileName).join("\n");
    void navigator.clipboard.writeText(text).then(
      () => {
        setMessage(`Copied ${items.length} filename(s) to clipboard.`);
        setMessageError(false);
      },
      () => {
        setMessage("Could not copy filenames automatically.");
        setMessageError(true);
      }
    );
  }

  async function handleReopenSelection() {
    const confirmed = window.confirm(
      `Reopen photo selection for ${event.client} (${event.title})? The client will be able to edit and re-submit their selection.`
    );
    if (!confirmed) return;

    setReopening(true);
    setMessage("");
    setMessageError(false);

    const { error } = await supabase
      .from("events")
      .update({
        status: "published",
        selection_submitted_at: null,
      })
      .eq("id", event.id)
      .eq("studio_id", studioId);

    setReopening(false);

    if (error) {
      setMessage("Could not reopen selection: " + error.message);
      setMessageError(true);
      return;
    }

    onReopened(event.id);
    setMessage("Selection reopened. Client can now update their choices.");
    setMessageError(false);
  }

  const isSubmitted =
    event.dbStatus === "submitted" || Boolean(event.selectionSubmittedAt);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !reopening) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="selection-viewer-title"
        className="animate-modal-in my-auto max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="selection-viewer-title" className="text-xl font-bold text-slate-900">
              Client photo selections
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {event.client} · {event.title} · {items.length} of {event.limit} selected
            </p>
            {event.selectionSubmittedAt && (
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 size={14} />
                Submitted on{" "}
                {new Date(event.selectionSubmittedAt).toLocaleString()}
              </p>
            )}
          </div>

          <button
            type="button"
            aria-label="Close selection viewer"
            disabled={reopening}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X size={19} />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || items.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-violet-600/25 hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={16} />
            Export CSV
          </button>

          <button
            type="button"
            disabled={loading || items.length === 0}
            onClick={handleCopyFilenames}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Copy size={16} />
            Copy filenames
          </button>

          {isSubmitted && (
            <button
              type="button"
              disabled={reopening}
              onClick={() => void handleReopenSelection()}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <RotateCcw size={16} />
              {reopening ? "Reopening..." : "Reopen selection"}
            </button>
          )}
        </div>

        {message && (
          <p
            role={messageError ? "alert" : "status"}
            className={`mt-4 rounded-lg px-3 py-2 text-sm ${
              messageError
                ? "bg-red-50 text-red-700"
                : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {message}
          </p>
        )}

        {loading ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-xl bg-slate-200/70"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-5 rounded-xl border border-zinc-100 p-10 text-center">
            <ImageIcon size={30} className="mx-auto text-zinc-300" />
            <p className="mt-3 text-sm font-medium text-zinc-600">
              No photos selected yet
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Once your client selects photos in their private gallery, they will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-zinc-200 bg-white"
              >
                {item.signedUrl ? (
                  <img
                    src={item.signedUrl}
                    alt={item.fileName}
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-square items-center justify-center bg-zinc-100 text-zinc-400">
                    <ImageIcon size={28} />
                  </div>
                )}
                <div className="p-2">
                  <p
                    className="truncate text-xs font-medium"
                    title={item.fileName}
                  >
                    {item.fileName}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            disabled={reopening}
            onClick={onClose}
            className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
