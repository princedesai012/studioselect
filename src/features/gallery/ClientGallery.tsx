import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Maximize2,
  RefreshCw,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";

type ClientGalleryProps = {
  token: string;
};

type GalleryFolder = {
  id: string;
  name: string;
  sort_order: number;
  selection_limit: number | null;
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
  folders?: GalleryFolder[];
  photos: {
    id: string;
    file_name: string;
    folder_id?: string | null;
    url: string;
  }[];
  selected_photo_ids: string[];
};

export default function ClientGallery({ token }: ClientGalleryProps) {
  const [gallery, setGallery] = useState<ClientGalleryData | null>(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<"all" | "selected">("all");
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(48);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [galleryPassword, setGalleryPassword] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchGallery = useCallback(
    async (passwordAttempt?: string, isSoftRefresh = false): Promise<void> => {
      if (isSoftRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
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
        setRefreshing(false);
        return;
      }

      if (data?.requires_password) {
        setRequiresPassword(true);
        if (passwordAttempt) {
          setError(data?.error || "Incorrect gallery password.");
        }
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!data?.event || !Array.isArray(data.photos)) {
        setError(data?.error || "Gallery link is invalid or unavailable.");
        setLoading(false);
        setRefreshing(false);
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

  const folders = gallery?.folders ?? [];
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));

  const selectedCountByFolder = new Map<string, number>();
  if (gallery) {
    for (const photo of gallery.photos) {
      if (photo.folder_id && selectedPhotoIds.includes(photo.id)) {
        selectedCountByFolder.set(
          photo.folder_id,
          (selectedCountByFolder.get(photo.folder_id) ?? 0) + 1
        );
      }
    }
  }

  const displayedPhotos = gallery
    ? gallery.photos.filter((photo) => {
        if (filterMode === "selected" && !selectedPhotoIds.includes(photo.id)) {
          return false;
        }
        if (activeFolderId === "general") {
          return !photo.folder_id;
        }
        if (activeFolderId !== "all") {
          return photo.folder_id === activeFolderId;
        }
        return true;
      })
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
      if (gallery) {
        const targetPhoto = gallery.photos.find((p) => p.id === photoId);
        if (targetPhoto?.folder_id) {
          const folder = folderById.get(targetPhoto.folder_id);
          if (folder?.selection_limit) {
            const folderCount = selectedCountByFolder.get(folder.id) ?? 0;
            if (folderCount >= folder.selection_limit) {
              setMessage(
                `${folder.name} allows a maximum of ${folder.selection_limit} selected photos.`
              );
              return current;
            }
          }
        }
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
      <main className="min-h-screen bg-[#FAF9F6] px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="animate-pulse rounded-xl border border-[#E6E4DF] bg-white p-6">
            <div className="h-3 w-32 rounded bg-[#E6E4DF]" />
            <div className="mt-3 h-7 w-64 rounded bg-[#E6E4DF]" />
            <div className="mt-5 h-2 w-full rounded-full bg-[#FAF9F6]" />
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

  if (requiresPassword && !gallery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-6">
        <section className="animate-modal-in w-full max-w-sm rounded-xl border border-[#E6E4DF] bg-white p-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
            <Lock size={18} />
          </div>
          <h1 className="mt-4 text-lg font-bold text-[#1E2022]">
            Private gallery
          </h1>
          <p className="mt-1 text-sm text-[#687076]">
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
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2 text-sm text-[#1E2022] outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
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
              Unlock gallery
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
          <h1 className="text-xl font-bold text-[#1E2022]">Gallery unavailable</h1>
          <p className="mt-3 text-sm text-[#687076]">{error}</p>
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

  const folderSections: {
    key: string;
    title: string;
    limit: number | null;
    selectedCount: number;
    items: typeof visiblePhotos;
  }[] = [];

  if (folders.length > 0 && activeFolderId === "all") {
    for (const folder of folders) {
      const items = visiblePhotos.filter((p) => p.folder_id === folder.id);
      if (items.length > 0) {
        folderSections.push({
          key: folder.id,
          title: folder.name,
          limit: folder.selection_limit,
          selectedCount: selectedCountByFolder.get(folder.id) ?? 0,
          items,
        });
      }
    }
    const generalItems = visiblePhotos.filter((p) => !p.folder_id);
    if (generalItems.length > 0) {
      folderSections.push({
        key: "general",
        title: "General",
        limit: null,
        selectedCount: generalItems.filter((p) =>
          selectedPhotoIds.includes(p.id)
        ).length,
        items: generalItems,
      });
    }
  }

  function renderPhotoCard(
    photo: (typeof visiblePhotos)[number],
    index: number
  ) {
    const selected = selectedPhotoIds.includes(photo.id);
    const folder = photo.folder_id ? folderById.get(photo.folder_id) : undefined;
    const folderAtLimit = Boolean(
      folder?.selection_limit &&
        (selectedCountByFolder.get(folder.id) ?? 0) >= folder.selection_limit
    );
    const disabled =
      isLocked || saving || (!selected && (isAtLimit || folderAtLimit));

    return (
      <div
        key={photo.id}
        className={`group relative overflow-hidden rounded-lg border bg-white transition ${
          selected
            ? "border-[#3D8B7D] ring-2 ring-[#3D8B7D]/40"
            : "border-[#E6E4DF] hover:border-[#687076]/50"
        }`}
      >
        <button
          type="button"
          onClick={() => setLightboxIndex(index)}
          aria-label={`Preview ${photo.file_name}`}
          className="relative block w-full overflow-hidden bg-[#FAF9F6]"
        >
          <img
            src={photo.url}
            alt={photo.file_name}
            loading="lazy"
            className="aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
          <span className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/30 to-transparent" />
        </button>

        <button
          type="button"
          onClick={() => setLightboxIndex(index)}
          aria-label={`Open ${photo.file_name} full screen`}
          className="absolute left-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#1E2022]/65 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100"
        >
          <Maximize2 size={14} />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => togglePhoto(photo.id)}
          aria-pressed={selected}
          className={`absolute right-2 top-2 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
            selected
              ? "bg-[#3D8B7D] text-white"
              : "bg-white/95 text-[#1E2022] ring-1 ring-[#E6E4DF] hover:bg-white"
          } disabled:cursor-default disabled:opacity-70`}
        >
          {selected && <Check size={12} />}
          {selected ? "Selected" : isLocked ? "Not selected" : "Select"}
        </button>

        <p className="truncate px-3 py-2 text-xs font-medium text-[#1E2022]">
          {photo.file_name}
        </p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-8 text-[#1E2022] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 rounded-xl border border-[#E6E4DF] bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
                <Camera size={13} />
                Album Selection
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E2022] sm:text-3xl">
                {gallery.event.event_name}
              </h1>
              {gallery.event.event_date && (
                <p className="mt-1 text-sm text-[#687076]">
                  {new Date(gallery.event.event_date).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={refreshing || saving}
                onClick={() =>
                  void fetchGallery(galleryPassword || undefined, true)
                }
                aria-label="Refresh gallery"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E4DF] bg-white px-2.5 py-1 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:opacity-60"
              >
                <RefreshCw
                  size={13}
                  className={refreshing ? "animate-spin" : ""}
                />
                {refreshing ? "Refreshing..." : "Refresh"}
              </button>

              {isLocked ? (
                <span className="rounded-md bg-[#3D8B7D]/15 px-3 py-1 text-xs font-semibold text-[#2A5C55] ring-1 ring-[#3D8B7D]/30">
                  Final selection submitted · Locked
                </span>
              ) : isAtLimit ? (
                <span className="rounded-md bg-[#C87D28]/12 px-3 py-1 text-xs font-semibold tabular-nums text-[#C87D28] ring-1 ring-[#C87D28]/30">
                  Album limit reached ({gallery.event.selection_limit})
                </span>
              ) : (
                <span className="rounded-md bg-[#FAF9F6] px-3 py-1 text-xs font-semibold tabular-nums text-[#687076] ring-1 ring-[#E6E4DF]">
                  {remainingCount} remaining
                </span>
              )}
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-[#687076]">
                {gallery.photos.length} photos in gallery
              </span>
              <span className="font-semibold tabular-nums text-[#1E2022]">
                {selectedPhotoIds.length} / {gallery.event.selection_limit}{" "}
                selected
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#E6E4DF]">
              <div
                className="h-full rounded-full bg-[#2A5C55] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <p className="mt-4 text-sm text-[#687076]">
            {isLocked
              ? "Your final selection has been submitted. You can preview your chosen photos below."
              : "Click Select on any photo to include it in your album, or click the image to view full screen."}
          </p>

          {gallery.photos.length > 0 && (
            <div className="mt-4 space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("all");
                    setVisibleCount(48);
                    setLightboxIndex(null);
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    filterMode === "all"
                      ? "bg-[#2A5C55] text-white"
                      : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-[#FAF9F6]"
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
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    filterMode === "selected"
                      ? "bg-[#3D8B7D] text-white"
                      : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-[#FAF9F6]"
                  }`}
                >
                  Selected only ({selectedPhotoIds.length})
                </button>
              </div>

              {folders.length > 0 && (
                <div className="flex flex-wrap gap-2">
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
                    const folderSelected = selectedCountByFolder.get(folder.id) ?? 0;
                    const isActive = activeFolderId === folder.id;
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
                          isActive
                            ? "bg-[#1E2022] text-white"
                            : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076] hover:bg-white"
                        }`}
                      >
                        {folder.name} ({folderSelected}
                        {folder.selection_limit
                          ? ` / ${folder.selection_limit}`
                          : ""}
                        )
                      </button>
                    );
                  })}
                  {gallery.photos.some((p) => !p.folder_id) && (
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
            className="mb-4 rounded-lg border border-[#C87D28]/30 bg-[#C87D28]/10 p-3.5 text-sm text-[#9A5E1A]"
          >
            {message}
          </div>
        )}

        {gallery.photos.length === 0 ? (
          <div className="rounded-xl border border-[#E6E4DF] bg-white p-10 text-center text-sm text-[#687076]">
            No photos have been uploaded yet.
          </div>
        ) : displayedPhotos.length === 0 ? (
          <div className="rounded-xl border border-[#E6E4DF] bg-white p-10 text-center text-sm text-[#687076]">
            No photos selected yet. Switch to &ldquo;All photos&rdquo; to start
            choosing.
          </div>
        ) : folderSections.length > 0 ? (
          <>
            <div className="space-y-8">
              {folderSections.map((section) => (
                <section key={section.key}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DF] pb-2">
                    <h2 className="text-base font-bold text-[#1E2022]">
                      {section.title}
                    </h2>
                    <span className="text-xs font-medium tabular-nums text-[#687076]">
                      {section.items.length} photo(s) · {section.selectedCount}
                      {section.limit ? ` / ${section.limit}` : ""} selected
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                    {section.items.map((photo) =>
                      renderPhotoCard(photo, displayedPhotos.indexOf(photo))
                    )}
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
              {visiblePhotos.map((photo, index) =>
                renderPhotoCard(photo, index)
              )}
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

        {!isLocked && (
          <div className="sticky bottom-4 mt-8 flex flex-col items-stretch justify-between gap-3 rounded-xl border border-[#E6E4DF] bg-white/95 p-4 shadow-md backdrop-blur sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold tabular-nums text-[#1E2022]">
                {selectedPhotoIds.length} of {gallery.event.selection_limit}{" "}
                photos selected
              </p>
              {isAtLimit && (
                <p className="mt-0.5 text-xs font-medium text-[#C87D28]">
                  Included album limit reached — unselect a photo to swap, or
                  submit your selection.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveSelection("save")}
                className="flex-1 rounded-lg border border-[#E6E4DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:opacity-50 sm:flex-none"
              >
                {saving ? "Saving..." : "Save draft"}
              </button>
              <button
                type="button"
                disabled={saving || selectedPhotoIds.length === 0}
                onClick={() => void saveSelection("submit")}
                className="flex-1 rounded-lg bg-[#2A5C55] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#224A44] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
              >
                {saving ? "Please wait..." : "Submit Final Selection"}
              </button>
            </div>
          </div>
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                    selectedPhotoIds.includes(lightboxPhoto.id)
                      ? "bg-[#3D8B7D] text-white"
                      : "bg-white text-[#1E2022] hover:bg-[#FAF9F6]"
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
