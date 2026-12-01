import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Maximize2,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";

type ClientGalleryProps = {
  token: string;
};

type ClientGalleryData = {
  event: {
    id: string;
    event_name: string;
    event_date: string | null;
    selection_limit: number;
    status: "published" | "submitted";
    selection_submitted_at: string | null;
  };
  photos: {
    id: string;
    file_name: string;
    url: string;
  }[];
  selected_photo_ids: string[];
};

export default function ClientGallery({ token }: ClientGalleryProps) {
  const [gallery, setGallery] = useState<ClientGalleryData | null>(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<"all" | "selected">("all");
  const [visibleCount, setVisibleCount] = useState(48);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [galleryPassword, setGalleryPassword] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchGallery = useCallback(
    async (passwordAttempt?: string): Promise<void> => {
      setLoading(true);
      setError("");

      const { data, error: functionError } = await supabase.functions.invoke(
        "client-gallery",
        {
          body: {
            token,
            ...(passwordAttempt ? { password: passwordAttempt } : {}),
          },
        }
      );

      if (functionError) {
        setError(functionError.message || "Unable to load this gallery.");
        setLoading(false);
        return;
      }

      if (data?.requires_password) {
        setRequiresPassword(true);
        if (passwordAttempt) {
          setError(data?.error || "Incorrect gallery password.");
        }
        setLoading(false);
        return;
      }

      if (!data?.event || !Array.isArray(data.photos)) {
        setError(data?.error || "Gallery link is invalid or unavailable.");
        setLoading(false);
        return;
      }

      const galleryData = data as ClientGalleryData;
      setRequiresPassword(false);
      if (passwordAttempt) {
        setGalleryPassword(passwordAttempt);
      }
      setGallery(galleryData);
      setSelectedPhotoIds(
        Array.isArray(galleryData.selected_photo_ids)
          ? galleryData.selected_photo_ids
          : []
      );
      setLoading(false);
    },
    [token]
  );

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        await fetchGallery();
      } catch (loadError: unknown) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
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
  }, [fetchGallery]);

  const isLocked =
    gallery?.event.status === "submitted" ||
    Boolean(gallery?.event.selection_submitted_at);
  const isAtLimit =
    selectedPhotoIds.length >= (gallery?.event.selection_limit ?? 0);

  const displayedPhotos = gallery
    ? filterMode === "selected"
      ? gallery.photos.filter((photo) => selectedPhotoIds.includes(photo.id))
      : gallery.photos
    : [];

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

  function togglePhoto(photoId: string) {
    if (isLocked || saving) return;
    setMessage("");
    setSelectedPhotoIds((current) => {
      if (current.includes(photoId)) {
        return current.filter((id) => id !== photoId);
      }
      if (gallery && current.length >= gallery.event.selection_limit) {
        setMessage(
          `You can select a maximum of ${gallery.event.selection_limit} photos.`
        );
        return current;
      }
      return [...current, photoId];
    });
  }

  async function saveSelection(action: "save" | "submit") {
    if (!gallery || saving || isLocked) return;

    if (action === "submit") {
      const confirmed = window.confirm(
        "Submit your final photo selection? You will not be able to change it afterward."
      );
      if (!confirmed) return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const { data, error: functionError } = await supabase.functions.invoke(
        "manage-client-selection",
        {
          body: {
            token,
            photo_ids: selectedPhotoIds,
            action,
            ...(galleryPassword ? { password: galleryPassword } : {}),
          },
        }
      );

      if (functionError) throw functionError;
      if (!data?.success) {
        throw new Error(data?.error || "Unable to save your selection.");
      }

      setMessage(
        data.message ||
          (action === "submit"
            ? "Final selection submitted."
            : "Selection saved.")
      );

      if (action === "submit") {
        setGallery((current) =>
          current
            ? {
                ...current,
                event: {
                  ...current.event,
                  status: "submitted",
                  selection_submitted_at: new Date().toISOString(),
                },
              }
            : current
        );
      }
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save your selection."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#faf8ff] px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="animate-pulse rounded-2xl border border-purple-100 bg-white p-6 shadow-sm">
            <div className="h-3 w-32 rounded bg-purple-100" />
            <div className="mt-3 h-8 w-64 rounded bg-purple-100" />
            <div className="mt-5 h-2 w-full rounded-full bg-purple-50" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-xl border border-purple-100/60 bg-purple-100/50"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (requiresPassword && !gallery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf8ff] p-6">
        <section className="animate-modal-in w-full max-w-sm rounded-2xl border border-purple-100 bg-white p-7 shadow-xl shadow-violet-950/5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm shadow-violet-600/25">
            <Lock size={20} />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-slate-900">
            Private gallery
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter the password shared by your photography studio to view and
            select photos.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!passwordInput.trim()) return;
              void fetchGallery(passwordInput.trim());
            }}
            className="mt-5 space-y-3"
          >
            <input
              type="password"
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter gallery password"
              className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
            />
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700"
            >
              Unlock gallery
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (error && !gallery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold">Gallery unavailable</h1>
          <p className="mt-3 text-sm text-zinc-600">{error}</p>
        </div>
      </main>
    );
  }

  if (!gallery) return null;

  const visiblePhotos = displayedPhotos.slice(0, visibleCount);
  const progressPercent = Math.min(
    100,
    Math.round((selectedPhotoIds.length / gallery.event.selection_limit) * 100)
  );
  const remainingCount = Math.max(
    0,
    gallery.event.selection_limit - selectedPhotoIds.length
  );
  const lightboxPhoto =
    lightboxIndex !== null ? displayedPhotos[lightboxIndex] ?? null : null;

  return (
    <main className="min-h-screen bg-[#faf8ff] px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 rounded-2xl border border-purple-100 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-violet-600">
                <Camera size={13} />
                Client Album Proofing
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                {gallery.event.event_name}
              </h1>
              {gallery.event.event_date && (
                <p className="mt-1 text-sm text-slate-500">
                  {new Date(gallery.event.event_date).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              )}
            </div>

            {isLocked ? (
              <span className="rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                Final selection submitted · Locked
              </span>
            ) : (
              <span className="rounded-full bg-violet-50 px-3.5 py-1.5 text-xs font-semibold tabular-nums text-violet-700 ring-1 ring-violet-200/70">
                {remainingCount} remaining
              </span>
            )}
          </div>

          <div className="mt-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-slate-500">
                {gallery.photos.length} photos in gallery
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {selectedPhotoIds.length} / {gallery.event.selection_limit}{" "}
                selected
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-purple-50">
              <div
                className="h-full rounded-full bg-violet-600 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-500">
            {isLocked
              ? "Your final selection has been submitted. You can preview your chosen photos below."
              : "Tap Select on any photo to include it in your album, or tap the image to view full screen."}
          </p>

          {gallery.photos.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setFilterMode("all");
                  setVisibleCount(48);
                  setLightboxIndex(null);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  filterMode === "all"
                    ? "bg-violet-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-purple-50/50"
                }`}
              >
                All photos ({gallery.photos.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterMode("selected");
                  setVisibleCount(48);
                  setLightboxIndex(null);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  filterMode === "selected"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Selected only ({selectedPhotoIds.length})
              </button>
            </div>
          )}
        </header>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}
        {message && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-800"
          >
            {message}
          </div>
        )}

        {gallery.photos.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
            No photos have been uploaded yet.
          </div>
        ) : displayedPhotos.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
            No photos selected yet. Switch to &ldquo;All photos&rdquo; to start
            choosing.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {visiblePhotos.map((photo, index) => {
                const selected = selectedPhotoIds.includes(photo.id);
                const disabled = isLocked || saving || (!selected && isAtLimit);
                return (
                  <div
                    key={photo.id}
                    className={`group relative overflow-hidden rounded-xl bg-white shadow-sm ring-2 transition ${
                      selected
                        ? "ring-emerald-500"
                        : "ring-transparent hover:ring-zinc-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(index)}
                      aria-label={`Preview ${photo.file_name}`}
                      className="block w-full overflow-hidden bg-zinc-100"
                    >
                      <img
                        src={photo.url}
                        alt={photo.file_name}
                        loading="lazy"
                        className="aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => setLightboxIndex(index)}
                      aria-label={`Open ${photo.file_name} full screen`}
                      className="absolute left-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100"
                    >
                      <Maximize2 size={14} />
                    </button>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => togglePhoto(photo.id)}
                      aria-pressed={selected}
                      className={`absolute right-2 top-2 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold shadow-sm transition ${
                        selected
                          ? "bg-emerald-600 text-white"
                          : "bg-white/95 text-zinc-800 hover:bg-white"
                      } disabled:cursor-default disabled:opacity-70`}
                    >
                      {selected && <Check size={12} />}
                      {selected
                        ? "Selected"
                        : isLocked
                          ? "Not selected"
                          : "Select"}
                    </button>

                    <p className="truncate px-3 py-2 text-xs font-medium text-zinc-600">
                      {photo.file_name}
                    </p>
                  </div>
                );
              })}
            </div>

            {displayedPhotos.length > visibleCount && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + 48)}
                  className="rounded-xl border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-100"
                >
                  Load more photos ({displayedPhotos.length - visibleCount}{" "}
                  remaining)
                </button>
              </div>
            )}
          </>
        )}

        {!isLocked && (
          <div className="sticky bottom-4 mt-8 flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-zinc-200 bg-white/95 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center">
            <p className="text-sm font-semibold text-zinc-700">
              {selectedPhotoIds.length} of {gallery.event.selection_limit}{" "}
              photos selected
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveSelection("save")}
                className="flex-1 rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 sm:flex-none"
              >
                {saving ? "Saving..." : "Save draft"}
              </button>
              <button
                type="button"
                disabled={saving || selectedPhotoIds.length === 0}
                onClick={() => void saveSelection("submit")}
                className="flex-1 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-violet-600/25 hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
              >
                {saving ? "Please wait..." : "Submit Final Selection"}
              </button>
            </div>
          </div>
        )}

        <p className="mt-10 text-center text-xs text-zinc-400">
          Powered by StudioSelect
        </p>
      </div>

      {/* FULL-SCREEN LIGHTBOX */}
      {lightboxPhoto && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxPhoto.file_name}
          className="fixed inset-0 z-50 flex flex-col bg-stone-950/95 text-white backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {lightboxPhoto.file_name}
              </p>
              <p className="text-xs tabular-nums text-stone-400">
                {lightboxIndex + 1} of {displayedPhotos.length}
                <span className="hidden sm:inline"> · ← → to navigate · Esc to close</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!isLocked && (
                <button
                  type="button"
                  disabled={
                    saving ||
                    (!selectedPhotoIds.includes(lightboxPhoto.id) && isAtLimit)
                  }
                  onClick={() => togglePhoto(lightboxPhoto.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                    selectedPhotoIds.includes(lightboxPhoto.id)
                      ? "bg-emerald-600 text-white"
                      : "bg-white text-zinc-900 hover:bg-zinc-200"
                  } disabled:opacity-50`}
                >
                  {selectedPhotoIds.includes(lightboxPhoto.id) && (
                    <Check size={14} />
                  )}
                  {selectedPhotoIds.includes(lightboxPhoto.id)
                    ? "Selected"
                    : "Select photo"}
                </button>
              )}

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
                setLightboxIndex((idx) => (idx !== null && idx > 0 ? idx - 1 : idx))
              }
              className="absolute left-3 z-10 rounded-full bg-black/60 p-2.5 text-white hover:bg-black/80 disabled:opacity-25"
            >
              <ChevronLeft size={24} />
            </button>

            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.file_name}
              className="max-h-[82vh] max-w-full rounded-lg object-contain"
            />

            <button
              type="button"
              aria-label="Next photo"
              disabled={lightboxIndex >= displayedPhotos.length - 1}
              onClick={() =>
                setLightboxIndex((idx) =>
                  idx !== null && idx < displayedPhotos.length - 1
                    ? idx + 1
                    : idx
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
