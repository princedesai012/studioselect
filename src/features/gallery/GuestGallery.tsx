import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderDown,
  Lock,
  Maximize2,
  RefreshCw,
  ScanFace,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import { buildExportFilename } from "../../lib/exportSelections";
import { extractPrimaryFaceFromFile } from "../../lib/faceRecognition";
import { downloadZipFile } from "../../lib/zipBuilder";
import type { ZipEntry } from "../../lib/zipBuilder";

type GuestGalleryProps = {
  token: string;
};

type GuestFolder = {
  id: string;
  name: string;
  sort_order: number;
};

type GuestPhoto = {
  id: string;
  file_name: string;
  folder_id?: string | null;
  size_bytes: number;
  thumb_url: string;
  download_url: string;
};

type GuestGalleryData = {
  event: {
    id: string;
    event_name: string;
    event_date: string | null;
  };
  folders?: GuestFolder[];
  photos: GuestPhoto[];
};

export default function GuestGallery({ token }: GuestGalleryProps) {
  const [gallery, setGallery] = useState<GuestGalleryData | null>(null);
  const [visibleCount, setVisibleCount] = useState(48);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [requiresPin, setRequiresPin] = useState(false);
  const [unlockedPin, setUnlockedPin] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingPhotoId, setDownloadingPhotoId] = useState<string | null>(
    null
  );
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [searchingFace, setSearchingFace] = useState(false);
  const [matchedPhotoIds, setMatchedPhotoIds] = useState<string[] | null>(null);
  const [showMatchedOnly, setShowMatchedOnly] = useState(false);
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchGuestGallery = useCallback(
    async (pinAttempt?: string, isSoftRefresh = false): Promise<void> => {
      if (isSoftRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      const { data, error: functionError } = await supabase.functions.invoke(
        "guest-gallery",
        {
          body: {
            token,
            ...(pinAttempt ? { pin: pinAttempt } : {}),
          },
        }
      );

      if (functionError) {
        setError(functionError.message || "Unable to load this guest gallery.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (data?.requires_pin) {
        setRequiresPin(true);
        if (pinAttempt) {
          setError(data?.error || "Incorrect 6-digit code.");
        }
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!data?.event || !Array.isArray(data.photos)) {
        setError(data?.error || "Guest gallery link is invalid or expired.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setRequiresPin(false);
      if (pinAttempt) {
        setUnlockedPin(pinAttempt);
      }
      setGallery(data as GuestGalleryData);
      setLoading(false);
      setRefreshing(false);
      if (isSoftRefresh) {
        setMessage("Gallery refreshed.");
      }
    },
    [token]
  );

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        await fetchGuestGallery();
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong while loading the gallery."
          );
          setLoading(false);
        }
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [fetchGuestGallery]);

  const folders = gallery?.folders ?? [];
  const photos = gallery?.photos ?? [];
  const displayedPhotos = photos.filter((photo) => {
    if (showMatchedOnly && matchedPhotoIds !== null) {
      if (!matchedPhotoIds.includes(photo.id)) return false;
    }
    if (activeFolderId === "general") {
      return !photo.folder_id;
    }
    if (activeFolderId !== "all") {
      return photo.folder_id === activeFolderId;
    }
    return true;
  });

  useEffect(() => {
    if (lightboxIndex === null) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowLeft") {
        setLightboxIndex((idx) => (idx !== null && idx > 0 ? idx - 1 : idx));
      } else if (e.key === "ArrowRight") {
        setLightboxIndex((idx) =>
          idx !== null && idx < displayedPhotos.length - 1 ? idx + 1 : idx
        );
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, displayedPhotos.length]);

  async function handleDownloadSingle(photo: GuestPhoto) {
    if (!photo.download_url || downloadingPhotoId) return;
    setDownloadingPhotoId(photo.id);
    setError("");
    try {
      const response = await fetch(photo.download_url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = photo.file_name;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch {
      setError(`Could not download ${photo.file_name}. Please try again.`);
    } finally {
      setDownloadingPhotoId(null);
    }
  }

  async function handleSelfieSearch(file: File | null) {
    if (!file || searchingFace) return;
    setSearchingFace(true);
    setError("");
    setMessage("Analyzing your selfie to find matching photos...");

    try {
      const embedding = await extractPrimaryFaceFromFile(file);
      if (!embedding) {
        setError(
          "No clear face detected in that photo. Please try a well-lit front-facing selfie."
        );
        setMessage("");
        return;
      }

      const { data, error: fnError } = await supabase.functions.invoke(
        "guest-face-search",
        {
          body: {
            token,
            ...(unlockedPin ? { pin: unlockedPin } : {}),
            embedding,
          },
        }
      );

      if (fnError) throw fnError;
      if (!data?.success || !Array.isArray(data.photo_ids)) {
        throw new Error(data?.error || "Could not search faces.");
      }

      const ids = data.photo_ids as string[];
      const indexedFaces = Number(data.indexed_faces ?? -1);
      setMatchedPhotoIds(ids);
      setShowMatchedOnly(true);
      setVisibleCount(48);
      setLightboxIndex(null);
      setMessage(
        ids.length > 0
          ? `Found ${ids.length} photo(s) matching your face!`
          : indexedFaces === 0
            ? "No faces have been scanned for this event yet. Ask the studio to click Scan Faces."
            : "No matching photos found for this selfie. Try another clear front-facing photo."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Face search failed. Please try again."
      );
      setMessage("");
    } finally {
      setSearchingFace(false);
    }
  }

  async function handleDownloadAllZip() {
    if (!gallery || displayedPhotos.length === 0 || downloadingZip) return;

    setDownloadingZip(true);
    setZipProgress({ done: 0, total: displayedPhotos.length });
    setError("");
    setMessage("");

    try {
      const allPhotos = displayedPhotos;
      const entries: ZipEntry[] = [];
      let completed = 0;
      let nextIndex = 0;

      async function worker(): Promise<void> {
        while (nextIndex < allPhotos.length) {
          const idx = nextIndex;
          nextIndex += 1;
          const photo = allPhotos[idx];
          try {
            if (!photo.download_url) throw new Error("Missing URL");
            const res = await fetch(photo.download_url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buffer = await res.arrayBuffer();
            entries.push({
              name: photo.file_name,
              data: new Uint8Array(buffer),
            });
          } catch {
            // Skip failed files; reported below if empty
          } finally {
            completed += 1;
            setZipProgress({ done: completed, total: allPhotos.length });
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(4, allPhotos.length) }, () => worker())
      );

      if (entries.length === 0) {
        throw new Error("Could not download photos for ZIP.");
      }

      const zipFilename = buildExportFilename(
        gallery.event.event_name,
        "photos"
      ).replace(/-selections\.csv$/, "-gallery.zip");
      downloadZipFile(zipFilename, entries);
      setMessage(`Downloaded ${entries.length} photo(s) as ${zipFilename}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create ZIP download."
      );
    } finally {
      setDownloadingZip(false);
      setZipProgress(null);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#FAF9F6] px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="animate-pulse rounded-xl border border-[#E6E4DF] bg-white p-6">
            <div className="h-3 w-32 rounded bg-[#E6E4DF]" />
            <div className="mt-3 h-7 w-64 rounded bg-[#E6E4DF]" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-lg border border-[#E6E4DF] bg-[#E6E4DF]/60"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (requiresPin && !gallery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-6">
        <section className="animate-modal-in w-full max-w-sm rounded-xl border border-[#E6E4DF] bg-white p-6 text-[#1E2022]">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
            <Lock size={18} />
          </div>
          <h1 className="mt-4 text-lg font-bold">Enter 6-digit access code</h1>
          <p className="mt-1 text-sm text-[#687076]">
            Enter the 6-digit code shared with you to view and download the
            event photos.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = pinInput.replace(/\D/g, "").slice(0, 6);
              if (clean.length !== 6) {
                setError("Please enter the 6-digit numeric code.");
                return;
              }
              void fetchGuestGallery(clean);
            }}
            className="mt-5 space-y-3"
          >
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              value={pinInput}
              onChange={(e) =>
                setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2.5 text-center font-mono text-xl font-bold tracking-[0.35em] text-[#1E2022] outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
            />
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-[#2A5C55] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#224A44]"
            >
              Unlock photos
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (error && !gallery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-6">
        <div className="max-w-md rounded-xl border border-[#E6E4DF] bg-white p-8 text-center">
          <h1 className="text-xl font-bold text-[#1E2022]">
            Gallery unavailable
          </h1>
          <p className="mt-3 text-sm text-[#687076]">{error}</p>
        </div>
      </main>
    );
  }

  if (!gallery) return null;

  const visiblePhotos = displayedPhotos.slice(0, visibleCount);
  const lightboxPhoto =
    lightboxIndex !== null ? displayedPhotos[lightboxIndex] ?? null : null;

  const folderSections: { key: string; title: string; items: GuestPhoto[] }[] =
    [];
  if (folders.length > 0 && activeFolderId === "all") {
    for (const folder of folders) {
      const items = visiblePhotos.filter((p) => p.folder_id === folder.id);
      if (items.length > 0) {
        folderSections.push({ key: folder.id, title: folder.name, items });
      }
    }
    const generalItems = visiblePhotos.filter((p) => !p.folder_id);
    if (generalItems.length > 0) {
      folderSections.push({
        key: "general",
        title: "General",
        items: generalItems,
      });
    }
  }

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-8 text-[#1E2022] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 rounded-xl border border-[#E6E4DF] bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
                <Camera size={13} />
                Guest Photo Gallery
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E2022] sm:text-3xl">
                {gallery.event.event_name}
              </h1>
              {gallery.event.event_date && (
                <p className="mt-1 text-sm text-[#687076]">
                  {new Date(gallery.event.event_date).toLocaleDateString(
                    undefined,
                    {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    }
                  )}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={refreshing || downloadingZip}
                onClick={() =>
                  void fetchGuestGallery(unlockedPin || undefined, true)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:opacity-60"
              >
                <RefreshCw
                  size={14}
                  className={refreshing ? "animate-spin" : ""}
                />
                {refreshing ? "Refreshing..." : "Refresh"}
              </button>

              {photos.length > 0 && (
                <>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2A5C55]/35 bg-[#2A5C55]/8 px-3.5 py-2 text-xs font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/15">
                    <ScanFace size={15} />
                    {searchingFace ? "Searching..." : "Find My Photos"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      disabled={searchingFace}
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handleSelfieSearch(file);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    disabled={downloadingZip || displayedPhotos.length === 0}
                    onClick={() => void handleDownloadAllZip()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#224A44] disabled:opacity-60"
                  >
                    <FolderDown size={15} />
                    {downloadingZip && zipProgress
                      ? `Preparing ZIP (${zipProgress.done}/${zipProgress.total})...`
                      : `Download All (${displayedPhotos.length})`}
                  </button>
                </>
              )}
            </div>
          </div>

          <p className="mt-4 text-sm text-[#687076]">
            Browse and download photos from this event, or tap{" "}
            <span className="font-semibold text-[#1E2022]">Find My Photos</span>{" "}
            with a selfie to filter photos of yourself.
          </p>

          {folders.length > 0 && photos.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveFolderId("all");
                  setVisibleCount(48);
                  setLightboxIndex(null);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  activeFolderId === "all"
                    ? "bg-[#1E2022] text-white"
                    : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076] hover:bg-white"
                }`}
              >
                All Ceremonies
              </button>
              {folders.map((folder) => {
                const count = photos.filter((p) => p.folder_id === folder.id).length;
                if (count === 0) return null;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => {
                      setActiveFolderId(folder.id);
                      setVisibleCount(48);
                      setLightboxIndex(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      activeFolderId === folder.id
                        ? "bg-[#1E2022] text-white"
                        : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076] hover:bg-white"
                    }`}
                  >
                    {folder.name} ({count})
                  </button>
                );
              })}
              {photos.some((p) => !p.folder_id) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveFolderId("general");
                    setVisibleCount(48);
                    setLightboxIndex(null);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    activeFolderId === "general"
                      ? "bg-[#1E2022] text-white"
                      : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076] hover:bg-white"
                  }`}
                >
                  General
                </button>
              )}
            </div>
          )}

          {matchedPhotoIds !== null && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowMatchedOnly(false);
                  setVisibleCount(48);
                  setLightboxIndex(null);
                }}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  !showMatchedOnly
                    ? "bg-[#2A5C55] text-white"
                    : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-[#FAF9F6]"
                }`}
              >
                All photos ({photos.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMatchedOnly(true);
                  setVisibleCount(48);
                  setLightboxIndex(null);
                }}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  showMatchedOnly
                    ? "bg-[#3D8B7D] text-white"
                    : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-[#FAF9F6]"
                }`}
              >
                My Matched Photos ({matchedPhotoIds.length})
              </button>
            </div>
          )}
        </header>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}
        {message && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-[#3D8B7D]/30 bg-[#3D8B7D]/10 p-3.5 text-sm text-[#2A5C55]"
          >
            {message}
          </div>
        )}

        {displayedPhotos.length === 0 ? (
          <div className="rounded-xl border border-[#E6E4DF] bg-white p-10 text-center text-sm text-[#687076]">
            {showMatchedOnly
              ? "No photos matched your selfie yet."
              : "No photos are available in this gallery yet."}
          </div>
        ) : folderSections.length > 0 ? (
          <>
            <div className="space-y-8">
              {folderSections.map((section) => (
                <section key={section.key}>
                  <div className="mb-3 flex items-center justify-between border-b border-[#E6E4DF] pb-2">
                    <h2 className="text-base font-bold text-[#1E2022]">
                      {section.title}
                    </h2>
                    <span className="text-xs font-medium tabular-nums text-[#687076]">
                      {section.items.length} photo(s)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                    {section.items.map((photo) => {
                      const globalIndex = displayedPhotos.indexOf(photo);
                      return (
                        <div
                          key={photo.id}
                          className="group relative overflow-hidden rounded-lg border border-[#E6E4DF] bg-white transition hover:border-[#687076]/50"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxIndex(globalIndex)}
                            aria-label={`Preview ${photo.file_name}`}
                            className="relative block w-full overflow-hidden bg-[#FAF9F6]"
                          >
                            <img
                              src={photo.thumb_url}
                              alt={photo.file_name}
                              loading="lazy"
                              className="aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => setLightboxIndex(globalIndex)}
                            aria-label={`Open ${photo.file_name} full screen`}
                            className="absolute left-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#1E2022]/65 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100"
                          >
                            <Maximize2 size={14} />
                          </button>

                          <div className="flex items-center justify-between gap-2 px-3 py-2">
                            <p
                              className="min-w-0 truncate text-xs font-medium text-[#1E2022]"
                              title={photo.file_name}
                            >
                              {photo.file_name}
                            </p>
                            <button
                              type="button"
                              disabled={downloadingPhotoId === photo.id}
                              onClick={() => void handleDownloadSingle(photo)}
                              aria-label={`Download ${photo.file_name}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-2 py-1 text-[11px] font-semibold text-[#1E2022] hover:bg-[#E6E4DF]/60 disabled:opacity-50"
                            >
                              <Download size={12} />
                              {downloadingPhotoId === photo.id ? "..." : "Save"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {displayedPhotos.length > visibleCount && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + 48)}
                  className="rounded-lg border border-[#E6E4DF] bg-white px-5 py-2.5 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                >
                  Load more photos ({displayedPhotos.length - visibleCount}{" "}
                  remaining)
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {visiblePhotos.map((photo, index) => (
                <div
                  key={photo.id}
                  className="group relative overflow-hidden rounded-lg border border-[#E6E4DF] bg-white transition hover:border-[#687076]/50"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    aria-label={`Preview ${photo.file_name}`}
                    className="relative block w-full overflow-hidden bg-[#FAF9F6]"
                  >
                    <img
                      src={photo.thumb_url}
                      alt={photo.file_name}
                      loading="lazy"
                      className="aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    aria-label={`Open ${photo.file_name} full screen`}
                    className="absolute left-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#1E2022]/65 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100"
                  >
                    <Maximize2 size={14} />
                  </button>

                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <p
                      className="min-w-0 truncate text-xs font-medium text-[#1E2022]"
                      title={photo.file_name}
                    >
                      {photo.file_name}
                    </p>
                    <button
                      type="button"
                      disabled={downloadingPhotoId === photo.id}
                      onClick={() => void handleDownloadSingle(photo)}
                      title={`Download ${photo.file_name}`}
                      aria-label={`Download ${photo.file_name}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-2 py-1 text-[11px] font-semibold text-[#2A5C55] hover:bg-[#2A5C55] hover:text-white disabled:opacity-50"
                    >
                      <Download size={12} />
                      {downloadingPhotoId === photo.id ? "..." : "Save"}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {displayedPhotos.length > visibleCount && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + 48)}
                  className="rounded-lg border border-[#E6E4DF] bg-white px-5 py-2.5 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                >
                  Load more photos ({displayedPhotos.length - visibleCount}{" "}
                  remaining)
                </button>
              </div>
            )}
          </>
        )}

        <p className="mt-10 text-center text-xs text-[#687076]">
          Powered by StudioSelect
        </p>
      </div>

      {/* FULL-SCREEN LIGHTBOX */}
      {lightboxPhoto && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxPhoto.file_name}
          className="fixed inset-0 z-50 flex flex-col bg-[#1E2022]/95 text-white backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {lightboxPhoto.file_name}
              </p>
              <p className="text-xs tabular-nums text-white/60">
                {lightboxIndex + 1} of {displayedPhotos.length}
                <span className="hidden sm:inline">
                  {" "}
                  · ← → to navigate · Esc to close
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={downloadingPhotoId === lightboxPhoto.id}
                onClick={() => void handleDownloadSingle(lightboxPhoto)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2A5C55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
              >
                <Download size={14} />
                {downloadingPhotoId === lightboxPhoto.id
                  ? "Downloading..."
                  : "Download"}
              </button>

              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setLightboxIndex(null)}
                className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
            <button
              type="button"
              aria-label="Previous photo"
              disabled={lightboxIndex <= 0}
              onClick={() =>
                setLightboxIndex((idx) =>
                  idx !== null && idx > 0 ? idx - 1 : idx
                )
              }
              className="absolute left-3 z-10 rounded-full bg-black/60 p-2.5 text-white hover:bg-black/80 disabled:opacity-25"
            >
              <ChevronLeft size={24} />
            </button>

            <img
              src={lightboxPhoto.download_url || lightboxPhoto.thumb_url}
              alt={lightboxPhoto.file_name}
              className="max-h-[82vh] max-w-full rounded-lg object-contain"
            />

            <button
              type="button"
              aria-label="Next photo"
              disabled={lightboxIndex >= displayedPhotos.length - 1}
              onClick={() =>
                setLightboxIndex((idx) =>
                  idx !== null && idx < displayedPhotos.length - 1 ? idx + 1 : idx
                )
              }
              className="absolute right-3 z-10 rounded-full bg-black/60 p-2.5 text-white hover:bg-black/80 disabled:opacity-25"
            >
              <ChevronRight size={24} />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
