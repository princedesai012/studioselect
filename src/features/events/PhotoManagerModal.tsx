import { useCallback, useEffect, useState } from "react";
import { Image as ImageIcon, ScanFace, Upload, X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import {
  createImageThumbnail,
  getThumbnailStoragePath,
} from "../../lib/imageThumbnails";
import {
  detectFacesFromUrl,
  formatPgVector,
} from "../../lib/faceRecognition";
import type { EventPhoto, StudioEvent } from "../../types/studio";

type PhotoManagerModalProps = {
  event: StudioEvent;
  onClose: () => void;
};

export default function PhotoManagerModal({
  event,
  onClose,
}: PhotoManagerModalProps) {
  const [photos, setPhotos] = useState<EventPhoto[]>([]);
  const [visibleCount, setVisibleCount] = useState(48);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [indexedPhotoIds, setIndexedPhotoIds] = useState<Set<string>>(
    () => new Set()
  );
  const [scanningFaces, setScanningFaces] = useState(false);
  const [scanProgress, setScanProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  const signPhotoBatch = useCallback(
    async (rowsToSign: EventPhoto[]): Promise<EventPhoto[]> => {
      if (rowsToSign.length === 0) return [];

      const originalPaths = rowsToSign.map((photo) => photo.storage_path);
      const thumbPaths = originalPaths.map(getThumbnailStoragePath);
      const { data: thumbSignedFiles } = await supabase.storage
        .from("event-photos")
        .createSignedUrls(thumbPaths, 60 * 60);

      const signedUrlByPath = new Map<string, string | null>();
      const missingOriginalPaths: string[] = [];

      for (let i = 0; i < originalPaths.length; i += 1) {
        const originalPath = originalPaths[i];
        const thumbUrl = thumbSignedFiles?.[i]?.signedUrl ?? null;
        if (thumbUrl) {
          signedUrlByPath.set(originalPath, thumbUrl);
        } else {
          missingOriginalPaths.push(originalPath);
        }
      }

      if (missingOriginalPaths.length > 0) {
        const { data: signedFiles, error: signedError } = await supabase.storage
          .from("event-photos")
          .createSignedUrls(missingOriginalPaths, 60 * 60);

        if (signedError) {
          setMessage(
            "Photos loaded, but previews could not be generated: " +
              signedError.message
          );
          setMessageError(true);
        }

        for (const file of signedFiles ?? []) {
          if (file.path) {
            signedUrlByPath.set(file.path, file.signedUrl);
          }
        }
      }

      return rowsToSign.map((photo) => ({
        ...photo,
        signedUrl: signedUrlByPath.get(photo.storage_path) ?? null,
      }));
    },
    []
  );

  const fetchAndSetPhotos = useCallback(async () => {
    const { data, error } = await supabase
      .from("event_photos")
      .select(
        "id, event_id, storage_path, file_name, mime_type, size_bytes, created_at"
      )
      .eq("event_id", event.id)
      .order("created_at", { ascending: false });

    if (error) {
      setMessage("Could not load photos: " + error.message);
      setMessageError(true);
      setPhotos([]);
      setLoading(false);
      return;
    }

    const rows = (data ?? []).map((photo) => ({
      ...photo,
      signedUrl: null,
    })) as EventPhoto[];

    if (rows.length === 0) {
      setPhotos([]);
      setLoading(false);
      return;
    }

    const initialBatch = await signPhotoBatch(rows.slice(0, 48));
    setPhotos([...initialBatch, ...rows.slice(48)]);
    setLoading(false);

    const { data: faceRows } = await supabase
      .from("photo_faces")
      .select("photo_id")
      .eq("event_id", event.id);

    if (faceRows) {
      setIndexedPhotoIds(
        new Set(faceRows.map((row) => row.photo_id as string))
      );
    }
  }, [event.id, signPhotoBatch]);

  const loadPhotos = useCallback(async () => {
    setLoading(true);
    setMessage("");
    setMessageError(false);
    await fetchAndSetPhotos();
  }, [fetchAndSetPhotos]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (cancelled) return;
      await fetchAndSetPhotos();
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [fetchAndSetPhotos]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !uploading) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [uploading, onClose]);

  async function loadMorePhotos() {
    const nextLimit = visibleCount + 48;
    const unsignedSlice = photos
      .slice(visibleCount, nextLimit)
      .filter((photo) => !photo.signedUrl);

    setVisibleCount(nextLimit);

    if (unsignedSlice.length === 0) return;

    const signed = await signPhotoBatch(unsignedSlice);
    const signedById = new Map(signed.map((p) => [p.id, p.signedUrl]));
    setPhotos((current) =>
      current.map((photo) =>
        signedById.has(photo.id)
          ? { ...photo, signedUrl: signedById.get(photo.id) ?? null }
          : photo
      )
    );
  }

  async function uploadPhotos(fileList: FileList | null) {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    setUploading(true);
    setUploadProgress({ done: 0, total: files.length });
    setMessage("");
    setMessageError(false);

    let uploadedCount = 0;
    let completedCount = 0;
    const failures: string[] = [];
    let nextIndex = 0;

    async function processNextFile(): Promise<void> {
      while (nextIndex < files.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        const file = files[currentIndex];

        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          failures.push(`${file.name}: only JPG, PNG and WebP are supported`);
          completedCount += 1;
          setUploadProgress({ done: completedCount, total: files.length });
          continue;
        }
        if (file.size > 20 * 1024 * 1024) {
          failures.push(`${file.name}: file exceeds 20 MB`);
          completedCount += 1;
          setUploadProgress({ done: completedCount, total: files.length });
          continue;
        }

        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${event.id}/${crypto.randomUUID()}-${safeName}`;
        const thumbPath = getThumbnailStoragePath(storagePath);

        const thumbBlob = await createImageThumbnail(file);

        const { error: uploadError } = await supabase.storage
          .from("event-photos")
          .upload(storagePath, file, { contentType: file.type, upsert: false });

        if (uploadError) {
          failures.push(
            `${file.name}: STORAGE UPLOAD FAILED - ${uploadError.message}`
          );
          completedCount += 1;
          setUploadProgress({ done: completedCount, total: files.length });
          continue;
        }

        if (thumbBlob) {
          await supabase.storage
            .from("event-photos")
            .upload(thumbPath, thumbBlob, {
              contentType: thumbBlob.type || "image/webp",
              upsert: false,
            });
        }

        const { error: recordError } = await supabase
          .from("event_photos")
          .insert({
            event_id: event.id,
            storage_path: storagePath,
            file_name: file.name,
            mime_type: file.type,
            size_bytes: file.size,
          });

        if (recordError) {
          await supabase.storage
            .from("event-photos")
            .remove([storagePath, thumbPath]);

          failures.push(
            `${file.name}: PHOTO DATABASE INSERT FAILED - ${recordError.message}`
          );
          completedCount += 1;
          setUploadProgress({ done: completedCount, total: files.length });
          continue;
        }

        uploadedCount += 1;
        completedCount += 1;
        setUploadProgress({ done: completedCount, total: files.length });
      }
    }

    const workerCount = Math.min(4, files.length);
    await Promise.all(
      Array.from({ length: workerCount }, () => processNextFile())
    );

    await loadPhotos();
    setUploading(false);
    setUploadProgress(null);

    if (failures.length) {
      setMessage(
        `${uploadedCount} photo(s) uploaded. Some files could not be uploaded: ${failures.join("; ")}`
      );
      setMessageError(true);
    } else {
      setMessage(`${uploadedCount} photo(s) uploaded successfully.`);
      setMessageError(false);
    }
  }

  async function deletePhoto(photo: EventPhoto) {
    const confirmed = window.confirm(
      `Delete ${photo.file_name}? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingPhotoId(photo.id);
    setMessage("");
    const { error: storageError } = await supabase.storage
      .from("event-photos")
      .remove([
        photo.storage_path,
        getThumbnailStoragePath(photo.storage_path),
      ]);

    if (storageError) {
      setMessage("Could not delete photo file: " + storageError.message);
      setMessageError(true);
      setDeletingPhotoId(null);
      return;
    }

    const { error: recordError } = await supabase
      .from("event_photos")
      .delete()
      .eq("id", photo.id)
      .eq("event_id", photo.event_id);

    setDeletingPhotoId(null);
    if (recordError) {
      setMessage(
        "Photo file was removed, but its database record could not be deleted: " +
          recordError.message
      );
      setMessageError(true);
      await loadPhotos();
      return;
    }

    setPhotos((previous) => previous.filter((item) => item.id !== photo.id));
    setMessage("Photo deleted successfully.");
    setMessageError(false);
  }

  async function handleScanFaces() {
    if (scanningFaces || uploading || photos.length === 0) return;

    const unindexed = photos.filter((photo) => !indexedPhotoIds.has(photo.id));
    if (unindexed.length === 0) {
      setMessage("All uploaded photos are already scanned for faces.");
      setMessageError(false);
      return;
    }

    setScanningFaces(true);
    setScanProgress({ done: 0, total: unindexed.length });
    setMessage("Loading face recognition models...");
    setMessageError(false);

    try {
      const originalPaths = unindexed.map((p) => p.storage_path);
      const { data: signedOriginals, error: signErr } = await supabase.storage
        .from("event-photos")
        .createSignedUrls(originalPaths, 60 * 60);

      if (signErr) {
        throw new Error(signErr.message);
      }

      const urlByPath = new Map<string, string>();
      for (const item of signedOriginals ?? []) {
        if (item.path && item.signedUrl) {
          urlByPath.set(item.path, item.signedUrl);
        }
      }

      let totalFacesFound = 0;

      for (let i = 0; i < unindexed.length; i += 1) {
        const photo = unindexed[i];
        const scanUrl = urlByPath.get(photo.storage_path);
        if (!scanUrl) {
          setScanProgress({ done: i + 1, total: unindexed.length });
          continue;
        }

        const faces = await detectFacesFromUrl(scanUrl);
        if (faces.length > 0) {
          const { error: insertError } = await supabase
            .from("photo_faces")
            .insert(
              faces.map((face) => ({
                event_id: event.id,
                photo_id: photo.id,
                embedding: formatPgVector(face.descriptor),
                box: face.box,
              }))
            );

          if (insertError) {
            throw new Error(insertError.message);
          }
          totalFacesFound += faces.length;
        }

        setIndexedPhotoIds((prev) => new Set(prev).add(photo.id));
        setScanProgress({ done: i + 1, total: unindexed.length });
      }

      setMessage(
        `Scanned ${unindexed.length} photo(s) and indexed ${totalFacesFound} face(s).`
      );
      setMessageError(false);
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Face scan failed. Make sure migration 20261207000001_face_recognition.sql is run."
      );
      setMessageError(true);
    } finally {
      setScanningFaces(false);
      setScanProgress(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-manager-title"
        className="animate-modal-in my-auto max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#E6E4DF] bg-white p-6 text-[#1E2022] shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="photo-manager-title" className="text-xl font-bold">
              Manage event photos
            </h2>
            <p className="mt-1 text-sm text-[#687076]">
              {event.client} · {event.title}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close photo manager"
            disabled={uploading}
            onClick={onClose}
            className="rounded-lg p-2 text-[#687076] hover:bg-[#FAF9F6] disabled:opacity-50"
          >
            <X size={19} />
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (!uploading && e.dataTransfer.files?.length) {
              void uploadPhotos(e.dataTransfer.files);
            }
          }}
          className={`mt-5 rounded-xl border-2 border-dashed p-5 transition ${
            dragActive
              ? "border-[#2A5C55] bg-[#2A5C55]/5"
              : "border-[#E6E4DF] bg-[#FAF9F6]"
          }`}
        >
          <label
            htmlFor="event-photo-upload"
            className="flex cursor-pointer flex-col items-center gap-2 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-white text-[#2A5C55] ring-1 ring-[#E6E4DF]">
              <Upload size={20} />
            </span>
            <span className="text-sm font-semibold">
              {uploading && uploadProgress
                ? `Uploading ${uploadProgress.done} of ${uploadProgress.total} photos...`
                : "Drag & drop photos here, or click to browse"}
            </span>
            <span className="text-xs text-[#687076]">
              JPG, PNG or WebP · Auto-generates fast mobile thumbnails · Max 20
              MB/photo
            </span>
          </label>
          <input
            id="event-photo-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={uploading}
            className="sr-only"
            onChange={(e) => {
              void uploadPhotos(e.target.files);
              e.currentTarget.value = "";
            }}
          />
          {uploading && uploadProgress && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-[#E6E4DF]">
                <div
                  className="h-full rounded-full bg-[#2A5C55] transition-all"
                  style={{
                    width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`,
                  }}
                />
              </div>
              <p className="mt-2 text-center text-xs text-[#687076]">
                Please keep this window open until uploads finish.
              </p>
            </div>
          )}
        </div>

        {message && (
          <p
            role={messageError ? "alert" : "status"}
            className={`mt-4 rounded-lg px-3 py-2 text-sm ${
              messageError
                ? "bg-red-50 text-red-700"
                : "bg-[#3D8B7D]/15 text-[#2A5C55]"
            }`}
          >
            {message}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h3 className="font-semibold">Uploaded photos</h3>
            <span className="text-xs tabular-nums text-[#687076]">
              {photos.length} photo(s)
            </span>
          </div>

          {photos.length > 0 && (
            <button
              type="button"
              disabled={scanningFaces || uploading}
              onClick={() => void handleScanFaces()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A5C55]/35 bg-[#2A5C55]/8 px-3 py-1.5 text-xs font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/15 disabled:opacity-50"
            >
              <ScanFace size={14} />
              {scanningFaces && scanProgress
                ? `Scanning ${scanProgress.done}/${scanProgress.total}...`
                : photos.some((p) => !indexedPhotoIds.has(p.id))
                  ? `Scan Faces (${photos.filter((p) => !indexedPhotoIds.has(p.id)).length})`
                  : "All Faces Scanned"}
            </button>
          )}
        </div>

        {loading ? (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-lg bg-[#E6E4DF]/60"
              />
            ))}
          </div>
        ) : photos.length === 0 ? (
          <div className="mt-3 rounded-xl border border-[#E6E4DF] p-10 text-center">
            <ImageIcon size={30} className="mx-auto text-[#687076]" />
            <p className="mt-3 text-sm font-medium text-[#1E2022]">
              No photos uploaded yet
            </p>
            <p className="mt-1 text-xs text-[#687076]">
              Choose photos above to add them to this event.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {photos.slice(0, visibleCount).map((photo) => (
                <div
                  key={photo.id}
                  className="overflow-hidden rounded-lg border border-[#E6E4DF] bg-white"
                >
                  {photo.signedUrl ? (
                    <img
                      src={photo.signedUrl}
                      alt={photo.file_name}
                      loading="lazy"
                      className="aspect-square w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-square items-center justify-center bg-[#FAF9F6] text-[#687076]">
                      <ImageIcon size={28} />
                    </div>
                  )}
                  <div className="p-2">
                    <p
                      className="truncate text-xs font-medium"
                      title={photo.file_name}
                    >
                      {photo.file_name}
                    </p>
                    <p className="mt-1 text-[11px] text-[#687076]">
                      {(photo.size_bytes / (1024 * 1024)).toFixed(2)} MB
                    </p>
                    <button
                      type="button"
                      disabled={deletingPhotoId === photo.id}
                      onClick={() => void deletePhoto(photo)}
                      className="mt-2 w-full rounded-lg border border-red-200 px-2 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {deletingPhotoId === photo.id
                        ? "Deleting..."
                        : "Delete photo"}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {photos.length > visibleCount && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => void loadMorePhotos()}
                  className="rounded-lg border border-[#E6E4DF] bg-white px-4 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                >
                  Load more photos ({photos.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </>
        )}

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            disabled={uploading}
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
