import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Copy,
  FolderPlus,
  FolderUp,
  Image as ImageIcon,
  MessageCircle,
  ScanFace,
  Share2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import {
  createImageThumbnail,
  getThumbnailStoragePath,
} from "../../lib/imageThumbnails";
import {
  candidatesFromFileList,
  collectDroppedUploadItems,
  type UploadCandidate,
} from "../../lib/folderUpload";
import {
  detectFacesFromUrl,
  formatPgVector,
} from "../../lib/faceRecognition";
import {
  CEREMONY_PRESETS,
  type EventFolder,
  type EventPhoto,
  type StudioEvent,
} from "../../types/studio";

type PhotoManagerModalProps = {
  event: StudioEvent;
  initialMode?: "client" | "guest";
  onClose: () => void;
};

export default function PhotoManagerModal({
  event,
  initialMode = "client",
  onClose,
}: PhotoManagerModalProps) {
  const [photos, setPhotos] = useState<EventPhoto[]>([]);
  const [galleryMode, setGalleryMode] = useState<"client" | "guest">(
    initialMode
  );
  const [guestShare, setGuestShare] = useState<{
    url: string;
    pin: string;
  } | null>(null);
  const [generatingGuestLink, setGeneratingGuestLink] = useState(false);
  const [folders, setFolders] = useState<EventFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderLimit, setNewFolderLimit] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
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
    const [{ data: eventLinkRow }, { data: folderRows }, { data, error }] =
      await Promise.all([
        supabase
          .from("events")
          .select("guest_token, guest_pin")
          .eq("id", event.id)
          .maybeSingle(),
        supabase
          .from("event_folders")
          .select("id, event_id, name, sort_order, selection_limit, created_at")
          .eq("event_id", event.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("event_photos")
          .select(
            "id, event_id, folder_id, is_guest_only, storage_path, file_name, mime_type, size_bytes, created_at"
          )
          .eq("event_id", event.id)
          .order("created_at", { ascending: false }),
      ]);

    if (eventLinkRow?.guest_token && eventLinkRow?.guest_pin) {
      setGuestShare({
        url: `${window.location.origin}/guest/${eventLinkRow.guest_token}`,
        pin: String(eventLinkRow.guest_pin),
      });
    }

    setFolders((folderRows ?? []) as EventFolder[]);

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

  async function resolveFolderMapForCandidates(
    candidates: UploadCandidate[]
  ): Promise<Map<string, string>> {
    const folderIdByLowerName = new Map<string, string>();
    for (const folder of folders) {
      folderIdByLowerName.set(folder.name.toLowerCase(), folder.id);
    }

    if (activeFolderId !== "all" && activeFolderId !== "general") {
      return folderIdByLowerName;
    }

    const uniqueNewNames: string[] = [];
    for (const candidate of candidates) {
      if (!candidate.folderName) continue;
      const lower = candidate.folderName.toLowerCase();
      if (
        !folderIdByLowerName.has(lower) &&
        !uniqueNewNames.some((n) => n.toLowerCase() === lower)
      ) {
        uniqueNewNames.push(candidate.folderName);
      }
    }

    if (uniqueNewNames.length === 0) {
      return folderIdByLowerName;
    }

    const { data: insertedFolders } = await supabase
      .from("event_folders")
      .insert(
        uniqueNewNames.map((name, idx) => ({
          event_id: event.id,
          name,
          sort_order: folders.length + idx,
          selection_limit: null,
        }))
      )
      .select("id, event_id, name, sort_order, selection_limit, created_at");

    if (insertedFolders && insertedFolders.length > 0) {
      const createdList = insertedFolders as EventFolder[];
      setFolders((prev) => [...prev, ...createdList]);
      for (const created of createdList) {
        folderIdByLowerName.set(created.name.toLowerCase(), created.id);
      }
    }

    return folderIdByLowerName;
  }

  async function uploadCandidates(candidates: UploadCandidate[]) {
    if (!candidates.length) return;
    setUploading(true);
    setUploadProgress({ done: 0, total: candidates.length });
    setMessage("");
    setMessageError(false);

    const folderIdByLowerName = await resolveFolderMapForCandidates(candidates);
    const fixedFolderId =
      activeFolderId !== "all" && activeFolderId !== "general"
        ? activeFolderId
        : null;

    let uploadedCount = 0;
    let completedCount = 0;
    const failures: string[] = [];
    let nextIndex = 0;

    async function processNextFile(): Promise<void> {
      while (nextIndex < candidates.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        const { file, folderName } = candidates[currentIndex];

        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          failures.push(`${file.name}: only JPG, PNG and WebP are supported`);
          completedCount += 1;
          setUploadProgress({ done: completedCount, total: candidates.length });
          continue;
        }
        if (file.size > 20 * 1024 * 1024) {
          failures.push(`${file.name}: file exceeds 20 MB`);
          completedCount += 1;
          setUploadProgress({ done: completedCount, total: candidates.length });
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
          setUploadProgress({ done: completedCount, total: candidates.length });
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

        const targetFolderId =
          fixedFolderId ??
          (folderName
            ? folderIdByLowerName.get(folderName.toLowerCase()) ?? null
            : null);

        const { error: recordError } = await supabase
          .from("event_photos")
          .insert({
            event_id: event.id,
            folder_id: targetFolderId,
            is_guest_only: galleryMode === "guest",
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
          setUploadProgress({ done: completedCount, total: candidates.length });
          continue;
        }

        uploadedCount += 1;
        completedCount += 1;
        setUploadProgress({ done: completedCount, total: candidates.length });
      }
    }

    const workerCount = Math.min(4, candidates.length);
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

  async function createFolder(nameToCreate: string, limitValue?: string) {
    const trimmed = nameToCreate.trim();
    if (!trimmed || creatingFolder) return;

    const parsedLimit =
      limitValue && limitValue.trim() ? Number(limitValue.trim()) : null;
    if (
      parsedLimit !== null &&
      (!Number.isInteger(parsedLimit) || parsedLimit <= 0)
    ) {
      setMessage("Section selection limit must be a positive whole number.");
      setMessageError(true);
      return;
    }

    setCreatingFolder(true);
    setMessage("");
    setMessageError(false);

    const { data, error } = await supabase
      .from("event_folders")
      .insert({
        event_id: event.id,
        name: trimmed,
        sort_order: folders.length,
        selection_limit: parsedLimit,
      })
      .select("id, event_id, name, sort_order, selection_limit, created_at")
      .single();

    setCreatingFolder(false);

    if (error || !data) {
      setMessage(
        "Could not create ceremony folder: " +
          (error?.message || "Unknown error")
      );
      setMessageError(true);
      return;
    }

    const created = data as EventFolder;
    setFolders((prev) => [...prev, created]);
    setActiveFolderId(created.id);
    setNewFolderName("");
    setNewFolderLimit("");
    setMessage(`Ceremony folder "${created.name}" created. Uploads now go here.`);
    setMessageError(false);
  }

  async function deleteFolder(folder: EventFolder) {
    const confirmed = window.confirm(
      `Remove ceremony folder "${folder.name}"? Photos inside will move to General (not deleted).`
    );
    if (!confirmed) return;

    const { error } = await supabase
      .from("event_folders")
      .delete()
      .eq("id", folder.id)
      .eq("event_id", event.id);

    if (error) {
      setMessage("Could not remove folder: " + error.message);
      setMessageError(true);
      return;
    }

    setFolders((prev) => prev.filter((item) => item.id !== folder.id));
    setPhotos((prev) =>
      prev.map((photo) =>
        photo.folder_id === folder.id ? { ...photo, folder_id: null } : photo
      )
    );
    if (activeFolderId === folder.id) {
      setActiveFolderId("all");
    }
    setMessage(`Removed folder "${folder.name}". Photos moved to General.`);
    setMessageError(false);
  }

  async function handleGenerateGuestLink(regenerate = false) {
    if (generatingGuestLink) return;
    setGeneratingGuestLink(true);
    setMessage("");
    setMessageError(false);

    try {
      const { data, error } = await supabase.functions.invoke(
        "generate-guest-link",
        {
          body: {
            event_id: event.id,
            ...(regenerate ? { regenerate: true } : {}),
            expires_in_days: 30,
          },
        }
      );

      if (error) throw error;
      if (!data?.success || !data?.token || !data?.pin) {
        throw new Error(
          data?.error || "Could not create guest gallery link."
        );
      }

      const url = `${window.location.origin}/guest/${data.token}`;
      setGuestShare({ url, pin: String(data.pin) });
      setMessage(
        data.reused
          ? `Guest gallery link & 6-digit code (${data.pin}) ready.`
          : `Guest gallery created with 6-digit code ${data.pin}.`
      );
      setMessageError(false);
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Unable to create guest gallery link."
      );
      setMessageError(true);
    } finally {
      setGeneratingGuestLink(false);
    }
  }

  const clientPhotos = photos.filter((p) => !p.is_guest_only);
  const guestOnlyPhotos = photos.filter((p) => Boolean(p.is_guest_only));
  const modePhotos = galleryMode === "guest" ? guestOnlyPhotos : clientPhotos;

  const folderNameById = new Map(folders.map((f) => [f.id, f.name]));
  const activeFolder = folders.find((f) => f.id === activeFolderId) ?? null;
  const displayedPhotos =
    activeFolderId === "all"
      ? modePhotos
      : activeFolderId === "general"
        ? modePhotos.filter((p) => !p.folder_id)
        : modePhotos.filter((p) => p.folder_id === activeFolderId);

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

        <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-[#E6E4DF] pb-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => setGalleryMode("client")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              galleryMode === "client"
                ? "bg-[#2A5C55] text-white"
                : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076] hover:text-[#1E2022]"
            }`}
          >
            Client Proofing Photos ({clientPhotos.length})
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => setGalleryMode("guest")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              galleryMode === "guest"
                ? "bg-[#2A5C55] text-white"
                : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076] hover:text-[#1E2022]"
            }`}
          >
            Guest Gallery Photos ({guestOnlyPhotos.length})
          </button>
        </div>

        {galleryMode === "guest" && (
          <div className="mt-4 rounded-xl border border-[#3D8B7D]/35 bg-[#3D8B7D]/8 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#2A5C55]">
                  Direct Guest Gallery (Local Upload)
                </p>
                <p className="mt-0.5 text-xs text-[#687076]">
                  Upload final photos or ceremony folders from your computer directly for guests—no client selection required.
                </p>
              </div>
              <button
                type="button"
                disabled={generatingGuestLink || guestOnlyPhotos.length === 0}
                onClick={() => void handleGenerateGuestLink(Boolean(guestShare))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
              >
                <Share2 size={14} />
                {generatingGuestLink
                  ? "Generating..."
                  : guestShare
                    ? "Regenerate Guest Link"
                    : "Create Guest Gallery Link"}
              </button>
            </div>

            {guestShare && (
              <div className="mt-3 space-y-2 border-t border-[#3D8B7D]/20 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    readOnly
                    aria-label="Guest gallery link"
                    value={guestShare.url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-[220px] flex-1 rounded-lg border border-[#E6E4DF] bg-white px-3 py-1.5 text-xs text-[#1E2022] outline-none"
                  />
                  <span className="rounded-lg border border-[#2A5C55]/25 bg-white px-3 py-1.5 font-mono text-xs font-bold tracking-widest text-[#2A5C55]">
                    PIN: {guestShare.pin}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        `Guest Gallery Link: ${guestShare.url}\n6-Digit Code: ${guestShare.pin}`
                      );
                      setMessage("Copied guest gallery link & 6-digit code.");
                      setMessageError(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#224A44]"
                  >
                    <Copy size={13} />
                    Copy link + PIN
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Hi! Browse and download ${event.title} photos here: ${guestShare.url}\n6-Digit Access Code: ${guestShare.pin}`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1ebe5d]"
                  >
                    <MessageCircle size={13} />
                    WhatsApp
                  </a>
                  <a
                    href={guestShare.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                  >
                    <ArrowUpRight size={13} />
                    Open Guest Gallery
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F6] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
                Ceremony / Album Folders
              </p>
              <p className="mt-0.5 text-xs text-[#687076]">
                Select a ceremony folder below before uploading to organize photos automatically.
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveFolderId("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeFolderId === "all"
                  ? "bg-[#2A5C55] text-white"
                  : "border border-[#E6E4DF] bg-white text-[#1E2022] hover:bg-[#FAF9F6]"
              }`}
            >
              All ({modePhotos.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFolderId("general")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeFolderId === "general"
                  ? "bg-[#2A5C55] text-white"
                  : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-[#FAF9F6]"
              }`}
            >
              General ({modePhotos.filter((p) => !p.folder_id).length})
            </button>

            {folders.map((folder) => {
              const count = modePhotos.filter((p) => p.folder_id === folder.id).length;
              const isActive = activeFolderId === folder.id;
              return (
                <div key={folder.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(folder.id)}
                    className={`rounded-l-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[#2A5C55] text-white"
                        : "border border-r-0 border-[#E6E4DF] bg-white text-[#1E2022] hover:bg-[#FAF9F6]"
                    }`}
                  >
                    {folder.name} ({count})
                    {folder.selection_limit
                      ? ` · max ${folder.selection_limit}`
                      : ""}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${folder.name} folder`}
                    onClick={() => void deleteFolder(folder)}
                    className={`rounded-r-lg px-2 py-1.5 text-xs transition ${
                      isActive
                        ? "bg-[#224A44] text-white/90 hover:text-white"
                        : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-red-50 hover:text-red-700"
                    }`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {CEREMONY_PRESETS.filter(
              (preset) =>
                !folders.some(
                  (f) => f.name.toLowerCase() === preset.toLowerCase()
                )
            ).map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={creatingFolder}
                onClick={() => void createFolder(preset)}
                className="inline-flex items-center gap-1 rounded-full border border-[#2A5C55]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#2A5C55] hover:bg-[#2A5C55]/8 disabled:opacity-50"
              >
                <FolderPlus size={12} />
                + {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void createFolder(newFolderName, newFolderLimit);
            }}
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Custom ceremony name (e.g. Ring Ceremony)"
              className="min-w-[210px] flex-1 rounded-lg border border-[#E6E4DF] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#2A5C55]"
            />
            <input
              type="number"
              min={1}
              value={newFolderLimit}
              onChange={(e) => setNewFolderLimit(e.target.value)}
              placeholder="Section limit (optional)"
              className="w-40 rounded-lg border border-[#E6E4DF] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#2A5C55]"
            />
            <button
              type="submit"
              disabled={creatingFolder || !newFolderName.trim()}
              className="rounded-lg bg-[#2A5C55] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
            >
              {creatingFolder ? "Adding..." : "Add folder"}
            </button>
          </form>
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
            if (!uploading) {
              void collectDroppedUploadItems(e.dataTransfer).then(
                (dropped) => {
                  if (dropped.length > 0) {
                    void uploadCandidates(dropped);
                  }
                }
              );
            }
          }}
          className={`mt-5 rounded-xl border-2 border-dashed p-5 transition ${
            dragActive
              ? "border-[#2A5C55] bg-[#2A5C55]/5"
              : "border-[#E6E4DF] bg-[#FAF9F6]"
          }`}
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-white text-[#2A5C55] ring-1 ring-[#E6E4DF]">
              <Upload size={20} />
            </span>
            <span className="text-sm font-semibold">
              {uploading && uploadProgress
                ? `Uploading ${uploadProgress.done} of ${uploadProgress.total} photos...`
                : activeFolder
                  ? `Drag & drop photos or folders into "${activeFolder.name}"`
                  : "Drag & drop photos or entire ceremony folders here"}
            </span>
            <span className="text-xs text-[#687076]">
              JPG, PNG or WebP · Auto-generates fast mobile thumbnails · Max 20
              MB/photo
              {!activeFolder &&
                " · Dropped/selected subfolders auto-create ceremony tabs"}
            </span>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <label
                htmlFor="event-photo-upload"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#224A44]"
              >
                <Upload size={14} />
                Browse photos
              </label>
              <label
                htmlFor="event-folder-upload"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2A5C55] bg-white px-3.5 py-2 text-xs font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/8"
              >
                <FolderUp size={14} />
                Upload entire folder
              </label>
            </div>
          </div>
          <input
            id="event-photo-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={uploading}
            className="sr-only"
            onChange={(e) => {
              void uploadCandidates(candidatesFromFileList(e.target.files));
              e.currentTarget.value = "";
            }}
          />
          <input
            id="event-folder-upload"
            type="file"
            multiple
            disabled={uploading}
            className="sr-only"
            {...({ webkitdirectory: "", directory: "" } as Record<
              string,
              string
            >)}
            onChange={(e) => {
              void uploadCandidates(candidatesFromFileList(e.target.files));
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
            <h3 className="font-semibold">
              {activeFolder ? `${activeFolder.name} photos` : activeFolderId === "general" ? "General photos" : "Uploaded photos"}
            </h3>
            <span className="text-xs tabular-nums text-[#687076]">
              {displayedPhotos.length} photo(s)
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
        ) : displayedPhotos.length === 0 ? (
          <div className="mt-3 rounded-xl border border-[#E6E4DF] p-10 text-center">
            <ImageIcon size={30} className="mx-auto text-[#687076]" />
            <p className="mt-3 text-sm font-medium text-[#1E2022]">
              {activeFolder
                ? `No photos in "${activeFolder.name}" yet`
                : "No photos uploaded yet"}
            </p>
            <p className="mt-1 text-xs text-[#687076]">
              Choose photos above to add them to {activeFolder ? activeFolder.name : "this event"}.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {displayedPhotos.slice(0, visibleCount).map((photo) => (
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
                    {photo.folder_id && folderNameById.get(photo.folder_id) && (
                      <span className="mb-1 inline-block rounded bg-[#2A5C55]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#2A5C55]">
                        {folderNameById.get(photo.folder_id)}
                      </span>
                    )}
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

            {displayedPhotos.length > visibleCount && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => void loadMorePhotos()}
                  className="rounded-lg border border-[#E6E4DF] bg-white px-4 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                >
                  Load more photos ({displayedPhotos.length - visibleCount} remaining)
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
