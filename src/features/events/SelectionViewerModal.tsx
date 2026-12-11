import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Download,
  FolderDown,
  Image as ImageIcon,
  MessageCircle,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import {
  buildExportFilename,
  buildSelectionsCsv,
  downloadCsvFile,
} from "../../lib/exportSelections";
import { getThumbnailStoragePath } from "../../lib/imageThumbnails";
import { downloadZipFile } from "../../lib/zipBuilder";
import type { ZipEntry } from "../../lib/zipBuilder";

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
  folderName: string;
  storagePath: string;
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
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [generatingGuestLink, setGeneratingGuestLink] = useState(false);
  const [guestExpiryDays, setGuestExpiryDays] = useState("30");
  const [guestShare, setGuestShare] = useState<{
    url: string;
    pin: string;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSelections() {
      setLoading(true);
      setMessage("");
      setMessageError(false);

      const [{ data: eventLinkRow }, { data: selectionRows, error: selError }] =
        await Promise.all([
          supabase
            .from("events")
            .select("guest_token, guest_pin")
            .eq("id", event.id)
            .maybeSingle(),
          supabase
            .from("selections")
            .select("photo_id, selected_at")
            .eq("event_id", event.id)
            .order("selected_at", { ascending: true }),
        ]);

      if (eventLinkRow?.guest_token && eventLinkRow?.guest_pin) {
        setGuestShare({
          url: `${window.location.origin}/guest/${eventLinkRow.guest_token}`,
          pin: String(eventLinkRow.guest_pin),
        });
      }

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
      const [{ data: folderRows }, { data: photoRows, error: photoError }] =
        await Promise.all([
          supabase
            .from("event_folders")
            .select("id, name")
            .eq("event_id", event.id),
          supabase
            .from("event_photos")
            .select("id, storage_path, file_name, size_bytes, folder_id")
            .eq("event_id", event.id)
            .in("id", photoIds),
        ]);

      const folderNameById = new Map(
        (folderRows ?? []).map((f) => [f.id as string, f.name as string])
      );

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
          folderName: photo.folder_id
            ? folderNameById.get(photo.folder_id as string) ?? "General"
            : "General",
          storagePath: photo.storage_path as string,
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
        folderName: item.folderName,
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

  async function handleDownloadZip() {
    if (items.length === 0 || downloadingZip) return;

    setDownloadingZip(true);
    setZipProgress({ done: 0, total: items.length });
    setMessage("");
    setMessageError(false);

    try {
      const storagePaths = items.map((item) => item.storagePath);
      const { data: signedFiles, error: signedError } = await supabase.storage
        .from("event-photos")
        .createSignedUrls(storagePaths, 60 * 60);

      if (signedError || !signedFiles) {
        throw new Error(
          signedError?.message || "Could not create download links."
        );
      }

      const urlByPath = new Map<string, string>();
      for (const file of signedFiles) {
        if (file.path && file.signedUrl) {
          urlByPath.set(file.path, file.signedUrl);
        }
      }

      const entries: ZipEntry[] = [];
      let completed = 0;
      let nextIndex = 0;
      const failedNames: string[] = [];

      async function fetchWorker(): Promise<void> {
        while (nextIndex < items.length) {
          const idx = nextIndex;
          nextIndex += 1;
          const item = items[idx];
          const url = urlByPath.get(item.storagePath);

          if (!url) {
            failedNames.push(item.fileName);
            completed += 1;
            setZipProgress({ done: completed, total: items.length });
            continue;
          }

          try {
            const response = await fetch(url);
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}`);
            }
            const buffer = await response.arrayBuffer();
            entries.push({
              name: item.fileName,
              data: new Uint8Array(buffer),
            });
          } catch {
            failedNames.push(item.fileName);
          } finally {
            completed += 1;
            setZipProgress({ done: completed, total: items.length });
          }
        }
      }

      const workers = Math.min(4, items.length);
      await Promise.all(Array.from({ length: workers }, () => fetchWorker()));

      if (entries.length === 0) {
        throw new Error("Could not download any selected photos.");
      }

      const zipFilename = buildExportFilename(event.client, event.title).replace(
        /-selections\.csv$/,
        "-selected-photos.zip"
      );
      downloadZipFile(zipFilename, entries);

      if (failedNames.length > 0) {
        setMessage(
          `Downloaded ${entries.length} photo(s) in ZIP. Failed: ${failedNames.join(", ")}`
        );
        setMessageError(true);
      } else {
        setMessage(
          `Downloaded ${entries.length} selected photo(s) as ${zipFilename}.`
        );
        setMessageError(false);
      }
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Could not create ZIP archive."
      );
      setMessageError(true);
    } finally {
      setDownloadingZip(false);
      setZipProgress(null);
    }
  }

  async function handleGenerateGuestLink(regenerate = false) {
    if (items.length === 0 || generatingGuestLink) return;

    setGeneratingGuestLink(true);
    setMessage("");
    setMessageError(false);

    const parsedDays = Number(guestExpiryDays);
    const expiresInDays =
      Number.isInteger(parsedDays) && parsedDays > 0 ? parsedDays : null;

    try {
      const { data, error } = await supabase.functions.invoke(
        "generate-guest-link",
        {
          body: {
            event_id: event.id,
            ...(regenerate ? { regenerate: true } : {}),
            ...(expiresInDays ? { expires_in_days: expiresInDays } : {}),
          },
        }
      );

      if (error) throw error;
      if (!data?.success || !data?.token || !data?.pin) {
        throw new Error(
          data?.error || "Could not generate guest delivery link."
        );
      }

      const url = `${window.location.origin}/guest/${data.token}`;
      setGuestShare({ url, pin: String(data.pin) });
      setMessage(
        data.reused
          ? `Using existing guest link & 6-digit code (${data.pin}).`
          : `Guest link & 6-digit code (${data.pin}) generated for ${items.length} selected photo(s).`
      );
      setMessageError(false);
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Unable to generate guest link. Make sure guest-gallery Edge Functions are deployed."
      );
      setMessageError(true);
    } finally {
      setGeneratingGuestLink(false);
    }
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
        className="animate-modal-in my-auto max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#E6E4DF] bg-white p-6 text-[#1E2022] shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="selection-viewer-title" className="text-xl font-bold text-[#1E2022]">
              Client photo selections
            </h2>
            <p className="mt-1 text-sm text-[#687076]">
              {event.client} · {event.title} · {items.length} of {event.limit} selected
            </p>
            {event.selectionSubmittedAt && (
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#3D8B7D]">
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
            className="rounded-lg p-2 text-[#687076] hover:bg-[#FAF9F6] disabled:opacity-50"
          >
            <X size={19} />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || items.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={16} />
            Export CSV
          </button>

          <button
            type="button"
            disabled={loading || items.length === 0 || downloadingZip}
            onClick={() => void handleDownloadZip()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2A5C55] bg-white px-4 py-2 text-sm font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/8 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderDown size={16} />
            {downloadingZip && zipProgress
              ? `Preparing ZIP (${zipProgress.done}/${zipProgress.total})...`
              : "Download ZIP"}
          </button>

          <button
            type="button"
            disabled={loading || items.length === 0 || downloadingZip}
            onClick={handleCopyFilenames}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E6E4DF] bg-white px-4 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Copy size={16} />
            Copy filenames
          </button>

          <button
            type="button"
            disabled={loading || items.length === 0 || generatingGuestLink}
            onClick={() => void handleGenerateGuestLink(Boolean(guestShare))}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2A5C55]/35 bg-[#2A5C55]/8 px-4 py-2 text-sm font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/15 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Share2 size={16} />
            {generatingGuestLink
              ? "Generating..."
              : guestShare
                ? "Regenerate Guest Link"
                : "Guest Link + 6-Digit Code"}
          </button>

          <select
            aria-label="Guest link expiry"
            value={guestExpiryDays}
            onChange={(e) => setGuestExpiryDays(e.target.value)}
            className="rounded-lg border border-[#E6E4DF] bg-white px-2.5 py-2 text-xs font-semibold text-[#687076] outline-none focus:border-[#2A5C55]"
          >
            <option value="14">Guest link: 14d</option>
            <option value="30">Guest link: 30d</option>
            <option value="90">Guest link: 90d</option>
            <option value="">Guest link: No expiry</option>
          </select>

          {isSubmitted && (
            <button
              type="button"
              disabled={reopening}
              onClick={() => void handleReopenSelection()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#C87D28]/40 bg-[#C87D28]/10 px-4 py-2 text-sm font-semibold text-[#9A5E1A] hover:bg-[#C87D28]/20 disabled:opacity-50"
            >
              <RotateCcw size={16} />
              {reopening ? "Reopening..." : "Reopen selection"}
            </button>
          )}
        </div>

        {guestShare && (
          <div className="mt-4 rounded-xl border border-[#3D8B7D]/35 bg-[#3D8B7D]/8 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#2A5C55]">
                  Guest Delivery Link ({items.length} selected photos)
                </p>
                <p className="mt-0.5 text-xs text-[#687076]">
                  Share this link and 6-digit code with your client so guests can view and download their photos.
                </p>
              </div>
              <div className="rounded-lg border border-[#2A5C55]/25 bg-white px-3 py-1.5 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687076]">
                  6-Digit Code
                </p>
                <p className="font-mono text-lg font-bold tracking-[0.2em] text-[#2A5C55]">
                  {guestShare.pin}
                </p>
              </div>
            </div>

            <input
              readOnly
              aria-label="Guest delivery gallery link"
              value={guestShare.url}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-3 w-full rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-xs text-[#1E2022]"
            />

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const text = `Here are the selected ${event.title} photos for ${event.client}.\nLink: ${guestShare.url}\nAccess Code: ${guestShare.pin}`;
                  void navigator.clipboard.writeText(text).then(
                    () => {
                      setMessage("Copied guest link and 6-digit code!");
                      setMessageError(false);
                    },
                    () => {
                      setMessage("Could not copy automatically.");
                      setMessageError(true);
                    }
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#224A44]"
              >
                <Copy size={13} />
                Copy Link + Code
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Here are the selected ${event.title} photos for ${event.client}!\nGallery Link: ${guestShare.url}\n6-Digit Access Code: ${guestShare.pin}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1ebe5d]"
              >
                <MessageCircle size={13} />
                Send on WhatsApp
              </a>

              <a
                href={guestShare.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
              >
                <ArrowUpRight size={13} />
                Open
              </a>
            </div>
          </div>
        )}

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
                  <span className="mb-1 inline-block rounded bg-[#2A5C55]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#2A5C55]">
                    {item.folderName}
                  </span>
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
            className="rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
