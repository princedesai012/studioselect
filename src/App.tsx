
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import {
  createImageThumbnail,
  getThumbnailStoragePath,
} from "./lib/imageThumbnails";

const AuthPanel = lazy(() => import("./features/auth/AuthPanel"));
const ClientGallery = lazy(() => import("./features/gallery/ClientGallery"));
const SelectionViewerModal = lazy(
  () => import("./features/events/SelectionViewerModal")
);
const PhotoGalleriesPage = lazy(() =>
  import("./features/workspace/WorkspacePages").then((m) => ({
    default: m.PhotoGalleriesPage,
  }))
);
const ClientsPage = lazy(() =>
  import("./features/workspace/WorkspacePages").then((m) => ({
    default: m.ClientsPage,
  }))
);
const SettingsPage = lazy(() =>
  import("./features/workspace/WorkspacePages").then((m) => ({
    default: m.SettingsPage,
  }))
);

import {
  Camera,
  CalendarDays,
  Images,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Users,
  X,
  Pencil,
  Trash2,
  Upload,
  Image as ImageIcon,
  Clock3,
  CheckCircle2,
  LogOut,
  Link,
  Copy,
  ArrowUpRight,
  ListChecks,
  MessageCircle,
  Menu,
} from "lucide-react";

// Database status values are mapped to dashboard labels.
type EventStatus =
  | "In progress"
  | "Awaiting selection"
  | "Completed";

type DatabaseEventStatus =
  | "draft"
  | "published"
  | "submitted"
  | "archived";

type StudioEvent = {
  id: string;
  client: string;
  clientEmail: string | null;
  title: string;
  date: string;
  selected: number;
  limit: number;
  status: EventStatus;
  dbStatus: DatabaseEventStatus;
  selectionSubmittedAt: string | null;
};

type DatabaseEvent = {
  id: string;
  studio_id: string;
  client_name: string;
  client_email: string | null;
  event_name: string;
  event_date: string | null;
  selection_limit: number;
  status: DatabaseEventStatus;
  selection_submitted_at: string | null;
  created_at: string;
};

type EventPhoto = {
  id: string;
  event_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  signedUrl: string | null;
};

const statusStyles: Record<EventStatus, { pill: string; dot: string }> = {
  "In progress": {
    pill: "bg-sky-50 text-sky-800 ring-1 ring-sky-200/80",
    dot: "bg-sky-500",
  },
  "Awaiting selection": {
    pill: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
    dot: "bg-amber-500",
  },
  Completed: {
    pill: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80",
    dot: "bg-emerald-500",
  },
};

function mapDatabaseEvent(
  row: DatabaseEvent,
  selectedCount = 0
): StudioEvent {
  let status: EventStatus = "Awaiting selection";

  if (row.status === "published") {
    status = "In progress";
  }

  if (row.status === "submitted" || row.status === "archived") {
    status = "Completed";
  }

  return {
    id: row.id,
    client: row.client_name,
    clientEmail: row.client_email ?? null,
    title: row.event_name,
    date: row.event_date ?? "",
    selected: selectedCount,
    limit: row.selection_limit,
    status,
    dbStatus: row.status,
    selectionSubmittedAt: row.selection_submitted_at ?? null,
  };
}

// --------------------------------------------------
// DASHBOARD
// --------------------------------------------------

function StudioDashboard({
  onSignOut,
  studioId,
  studioName,
  userEmail,
  onStudioNameUpdated,
}: {
  onSignOut: () => Promise<void>;
  studioId: string;
  studioName: string;
  userEmail: string;
  onStudioNameUpdated: (nextName: string) => void;
}) {
  const [events, setEvents] = useState<StudioEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [savingEvent, setSavingEvent] = useState(false);

  const [activePage, setActivePage] = useState("Dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | EventStatus>("All");
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<StudioEvent | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [photoEvent, setPhotoEvent] = useState<StudioEvent | null>(null);
  const [selectionEvent, setSelectionEvent] = useState<StudioEvent | null>(null);
  const [eventPhotos, setEventPhotos] = useState<EventPhoto[]>([]);
  const [visiblePhotoCount, setVisiblePhotoCount] = useState(48);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [photoMessage, setPhotoMessage] = useState("");
  const [photoMessageError, setPhotoMessageError] = useState(false);

  const [client, setClient] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [eventTitle, setEventTitle] = useState("Wedding");
  const [date, setDate] = useState("");
  const [limit, setLimit] = useState("100");

  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [generatingLinkEventId, setGeneratingLinkEventId] = useState<string | null>(null);
  const [linkModalEvent, setLinkModalEvent] = useState<StudioEvent | null>(null);
  const [linkPassword, setLinkPassword] = useState("");
  const [linkExpiryDays, setLinkExpiryDays] = useState("14");
  const [galleryLink, setGalleryLink] = useState("");
  const [galleryLinkEvent, setGalleryLinkEvent] = useState<StudioEvent | null>(null);
  const [galleryLinkMessage, setGalleryLinkMessage] = useState("");

  // Load real events and selection counts from Supabase.
  useEffect(() => {
    let cancelled = false;

    async function loadEvents() {
      setLoadingEvents(true);

      const { data, error } = await supabase
        .from("events")
        .select(
          "id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, selection_submitted_at, created_at"
        )
        .eq("studio_id", studioId)
        .order("created_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        setNotice("Could not load events: " + error.message);
        setNoticeError(true);
        setLoadingEvents(false);
        return;
      }

      const rows = (data ?? []) as DatabaseEvent[];
      const selectionCountByEvent = new Map<string, number>();

      if (rows.length > 0) {
        const { data: selectionRows } = await supabase
          .from("selections")
          .select("event_id")
          .in(
            "event_id",
            rows.map((row) => row.id)
          );

        if (cancelled) return;

        for (const row of selectionRows ?? []) {
          const id = row.event_id as string;
          selectionCountByEvent.set(
            id,
            (selectionCountByEvent.get(id) ?? 0) + 1
          );
        }
      }

      setEvents(
        rows.map((row) =>
          mapDatabaseEvent(row, selectionCountByEvent.get(row.id) ?? 0)
        )
      );
      setLoadingEvents(false);
    }

    void loadEvents();

    return () => {
      cancelled = true;
    };
  }, [studioId]);

  const filteredEvents = useMemo(() => {
    const term = search.trim().toLowerCase();

    return events.filter((event) => {
      const matchesStatus =
        statusFilter === "All" || event.status === statusFilter;
      const matchesSearch = `${event.client} ${event.title} ${event.status}`
        .toLowerCase()
        .includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [events, search, statusFilter]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (uploadingPhotos || savingEvent || generatingLinkEventId) return;

      if (photoEvent) {
        setPhotoEvent(null);
      } else if (selectionEvent) {
        setSelectionEvent(null);
      } else if (linkModalEvent) {
        setLinkModalEvent(null);
      } else if (showForm) {
        setShowForm(false);
        setEditingEvent(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    photoEvent,
    selectionEvent,
    linkModalEvent,
    showForm,
    uploadingPhotos,
    savingEvent,
    generatingLinkEventId,
  ]);

  const activeEvents = events.filter(
    (event) => event.status !== "Completed"
  ).length;

  const pendingEvents = events.filter(
    (event) => event.selected < event.limit
  ).length;

  // Save a new event or update an existing event in Supabase.
  async function saveEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const safeLimit = Number(limit);

    if (!client.trim() || !eventTitle.trim() || !date ||
      !Number.isInteger(safeLimit) || safeLimit < 1 || safeLimit > 10000) {
      setNotice("Please enter valid event details and a limit from 1 to 10,000.");
      setNoticeError(true);
      return;
    }

    setSavingEvent(true);
    setNotice("");
    setNoticeError(false);

    const values = {
      client_name: client.trim(),
      client_email: clientEmail.trim() || null,
      event_name: eventTitle.trim(),
      event_date: date,
      selection_limit: safeLimit,
    };

    const result = editingEvent
      ? await supabase.from("events").update(values)
        .eq("id", editingEvent.id).eq("studio_id", studioId)
        .select("id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, selection_submitted_at, created_at").single()
      : await supabase.from("events").insert({
        ...values, studio_id: studioId, status: "draft",
      })
        .select("id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, selection_submitted_at, created_at").single();

    setSavingEvent(false);

    if (result.error) {
      setNotice(`Could not ${editingEvent ? "update" : "create"} event: ` + result.error.message);
      setNoticeError(true);
      return;
    }
    if (!result.data) {
      setNotice("The database did not return the saved event.");
      setNoticeError(true);
      return;
    }

    const savedEvent = mapDatabaseEvent(
      result.data as DatabaseEvent,
      editingEvent ? editingEvent.selected : 0
    );
    if (editingEvent) {
      setEvents(previous => previous.map(event => event.id === savedEvent.id ? savedEvent : event));
      setNotice("Event successfully updated!");
    } else {
      setEvents(previous => [savedEvent, ...previous]);
      setNotice("Event successfully saved to Supabase!");
    }

    setNoticeError(false);
    setSearch("");
    setActivePage("Events");
    closeEventForm();
  }

  function openCreateForm(
    prefillClient = "",
    prefillEmail: string | null = null
  ) {
    setEditingEvent(null);
    setClient(prefillClient);
    setClientEmail(prefillEmail ?? "");
    setEventTitle("Wedding");
    setDate("");
    setLimit("100");
    setNotice("");
    setShowForm(true);
  }

  function openEditForm(event: StudioEvent) {
    setEditingEvent(event);
    setClient(event.client);
    setClientEmail(event.clientEmail ?? "");
    setEventTitle(event.title);
    setDate(event.date);
    setLimit(String(event.limit));
    setNotice("");
    setShowForm(true);
  }

  function closeEventForm() {
    setShowForm(false);
    setEditingEvent(null);
    setClient("");
    setClientEmail("");
    setEventTitle("Wedding");
    setDate("");
    setLimit("100");
  }

  async function signPhotoBatch(rowsToSign: EventPhoto[]): Promise<EventPhoto[]> {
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
        setPhotoMessage(
          "Photos loaded, but previews could not be generated: " +
            signedError.message
        );
        setPhotoMessageError(true);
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
  }

  async function loadEventPhotos(event: StudioEvent) {
    setLoadingPhotos(true);
    setPhotoMessage("");
    const { data, error } = await supabase
      .from("event_photos")
      .select("id, event_id, storage_path, file_name, mime_type, size_bytes, created_at")
      .eq("event_id", event.id)
      .order("created_at", { ascending: false });

    if (error) {
      setPhotoMessage("Could not load photos: " + error.message);
      setPhotoMessageError(true);
      setEventPhotos([]);
      setLoadingPhotos(false);
      return;
    }

    const rows = (data ?? []).map((photo) => ({
      ...photo,
      signedUrl: null,
    })) as EventPhoto[];

    if (rows.length === 0) {
      setEventPhotos([]);
      setLoadingPhotos(false);
      return;
    }

    const initialBatch = await signPhotoBatch(rows.slice(0, 48));
    setEventPhotos([...initialBatch, ...rows.slice(48)]);
    setLoadingPhotos(false);
  }

  async function loadMoreEventPhotos() {
    const nextLimit = visiblePhotoCount + 48;
    const unsignedSlice = eventPhotos
      .slice(visiblePhotoCount, nextLimit)
      .filter((photo) => !photo.signedUrl);

    setVisiblePhotoCount(nextLimit);

    if (unsignedSlice.length === 0) return;

    const signed = await signPhotoBatch(unsignedSlice);
    const signedById = new Map(signed.map((p) => [p.id, p.signedUrl]));
    setEventPhotos((current) =>
      current.map((photo) =>
        signedById.has(photo.id)
          ? { ...photo, signedUrl: signedById.get(photo.id) ?? null }
          : photo
      )
    );
  }

  function openPhotoManager(event: StudioEvent) {
    setPhotoEvent(event);
    setEventPhotos([]);
    setVisiblePhotoCount(48);
    setPhotoMessage("");
    setPhotoMessageError(false);
    void loadEventPhotos(event);
  }
  function openGalleryLinkModal(event: StudioEvent) {
    setLinkModalEvent(event);
    setLinkPassword("");
    setLinkExpiryDays("14");
  }

  async function generateGalleryLink(
    event: StudioEvent,
    passwordValue = "",
    expiryDaysValue = ""
  ) {
    setGeneratingLinkEventId(event.id);
    setGalleryLink("");
    setGalleryLinkEvent(null);
    setGalleryLinkMessage("");

    const parsedDays = Number(expiryDaysValue);
    const expiresInDays =
      Number.isInteger(parsedDays) && parsedDays > 0 ? parsedDays : null;

    try {
      const { data, error } = await supabase.functions.invoke(
        "generate-gallery-link",
        {
          body: {
            event_id: event.id,
            ...(passwordValue.trim() ? { password: passwordValue.trim() } : {}),
            ...(expiresInDays ? { expires_in_days: expiresInDays } : {}),
          },
        }
      );

      if (error) {
        throw error;
      }

      if (!data?.success || !data?.token) {
        throw new Error(data?.error || "Could not generate gallery link.");
      }

      const link = `${window.location.origin}/gallery/${data.token}`;

      setGalleryLink(link);
      setGalleryLinkEvent(event);
      setGalleryLinkMessage(
        passwordValue.trim()
          ? "Password-protected gallery link generated successfully."
          : "Gallery link generated successfully."
      );
      setLinkModalEvent(null);

      // Update the event status in the dashboard.
      setEvents((currentEvents) =>
        currentEvents.map((item) =>
          item.id === event.id
            ? { ...item, status: "In progress", dbStatus: "published" }
            : item
        )
      );
    } catch (error) {
      console.error("Gallery link error:", error);
      setGalleryLinkMessage(
        error instanceof Error
          ? error.message
          : "Unable to generate gallery link."
      );
    } finally {
      setGeneratingLinkEventId(null);
    }
  }

  async function uploadEventPhotos(fileList: FileList | null) {
    if (!photoEvent || !fileList?.length) return;
    const targetEvent = photoEvent;
    const files = Array.from(fileList);
    setUploadingPhotos(true);
    setUploadProgress({ done: 0, total: files.length });
    setPhotoMessage("");
    setPhotoMessageError(false);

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
        const storagePath = `${targetEvent.id}/${crypto.randomUUID()}-${safeName}`;
        const thumbPath = getThumbnailStoragePath(storagePath);

        const [, thumbBlob] = await Promise.all([
          Promise.resolve(),
          createImageThumbnail(file),
        ]);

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

        const { error: recordError } = await supabase.from("event_photos").insert({
          event_id: targetEvent.id,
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
    await Promise.all(Array.from({ length: workerCount }, () => processNextFile()));

    await loadEventPhotos(targetEvent);
    setUploadingPhotos(false);
    setUploadProgress(null);

    if (failures.length) {
      setPhotoMessage(`${uploadedCount} photo(s) uploaded. Some files could not be uploaded: ${failures.join("; ")}`);
      setPhotoMessageError(true);
    } else {
      setPhotoMessage(`${uploadedCount} photo(s) uploaded successfully.`);
      setPhotoMessageError(false);
    }
  }

  async function deleteEventPhoto(photo: EventPhoto) {
    const confirmed = window.confirm(`Delete ${photo.file_name}? This cannot be undone.`);
    if (!confirmed) return;

    setDeletingPhotoId(photo.id);
    setPhotoMessage("");
    const { error: storageError } = await supabase.storage
      .from("event-photos")
      .remove([photo.storage_path, getThumbnailStoragePath(photo.storage_path)]);

    if (storageError) {
      setPhotoMessage("Could not delete photo file: " + storageError.message);
      setPhotoMessageError(true);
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
      setPhotoMessage("Photo file was removed, but its database record could not be deleted: " + recordError.message);
      setPhotoMessageError(true);
      if (photoEvent) await loadEventPhotos(photoEvent);
      return;
    }

    setEventPhotos((previous) => previous.filter((item) => item.id !== photo.id));
    setPhotoMessage("Photo deleted successfully.");
    setPhotoMessageError(false);
  }

  async function deleteEvent(event: StudioEvent) {
    const confirmed = window.confirm(
      `Delete the event for ${event.client} (${event.title})? This will also remove its uploaded photos and cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingEventId(event.id);
    setNotice("");
    setNoticeError(false);

    const { data: eventPhotoRows } = await supabase
      .from("event_photos")
      .select("storage_path")
      .eq("event_id", event.id);

    const pathsToRemove = (eventPhotoRows ?? []).flatMap((row) => {
      const storagePath = row.storage_path as string;
      return [storagePath, getThumbnailStoragePath(storagePath)];
    });

    if (pathsToRemove.length > 0) {
      await supabase.storage.from("event-photos").remove(pathsToRemove);
    }

    const { error } = await supabase.from("events").delete()
      .eq("id", event.id).eq("studio_id", studioId);

    setDeletingEventId(null);
    if (error) {
      setNotice("Could not delete event: " + error.message);
      setNoticeError(true);
      return;
    }

    setEvents(previous => previous.filter(item => item.id !== event.id));
    setNotice("Event and associated photos successfully deleted.");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="flex min-h-screen">

        {/* SIDEBAR (DESKTOP) */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-800 bg-slate-900 p-4 text-white md:flex">

          <div className="flex items-center gap-2.5 px-2 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600 text-white">
              <Camera size={18} />
            </div>

            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-white">
                {studioName || "StudioSelect"}
              </h1>
              <p className="text-[11px] text-slate-400">
                Studio workspace
              </p>
            </div>
          </div>

          <p className="mb-2 mt-8 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>

          <nav className="space-y-0.5">
            {[
              { label: "Dashboard", icon: LayoutDashboard },
              { label: "Events", icon: CalendarDays },
              { label: "Photo galleries", icon: Images },
              { label: "Clients", icon: Users },
              { label: "Settings", icon: Settings },
            ].map(({ label, icon: Icon }) => (
              <button
                key={label}
                onClick={() => {
                  setActivePage(label);
                  setNotice("");
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${activePage === label
                  ? "bg-violet-600 text-white"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-xs font-semibold text-slate-200">
              Client Proofing
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              Private galleries with fast thumbnails &amp; CSV exports.
            </p>
          </div>
        </aside>

        {/* MOBILE NAVIGATION DRAWER */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-black/50 md:hidden"
            onClick={() => setMobileNavOpen(false)}
          >
            <aside
              className="flex w-64 max-w-[85vw] flex-col bg-slate-900 p-4 text-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-1 py-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-white">
                    <Camera size={17} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {studioName || "StudioSelect"}
                    </p>
                    <p className="text-[11px] text-slate-400">Studio workspace</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <nav className="mt-6 space-y-0.5">
                {[
                  { label: "Dashboard", icon: LayoutDashboard },
                  { label: "Events", icon: CalendarDays },
                  { label: "Photo galleries", icon: Images },
                  { label: "Clients", icon: Users },
                  { label: "Settings", icon: Settings },
                ].map(({ label, icon: Icon }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setActivePage(label);
                      setNotice("");
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                      activePage === label
                        ? "bg-violet-600 text-white"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                ))}
              </nav>
            </aside>
          </div>
        )}

        {/* MAIN CONTENT */}
        <main className="min-w-0 flex-1">

          <header className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-5 py-4 sm:px-8">

            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 md:hidden"
              >
                <Menu size={19} />
              </button>

              <div>
                <p className="text-xs text-zinc-500">
                  Workspace /
                </p>
                <h2 className="text-lg font-semibold">
                  {activePage}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2">

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="flex items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2.5 text-sm font-semibold hover:bg-zinc-50"
              >
                <LogOut size={16} />
                <span className="hidden sm:inline">Sign out</span>
              </button>

              <button
                onClick={() => openCreateForm()}
                className="flex items-center gap-2 rounded-lg bg-violet-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-violet-800"
              >
                <Plus size={17} />
                <span className="hidden sm:inline">
                  Create event
                </span>
                <span className="sm:hidden">Create</span>
              </button>

            </div>
          </header>

          <div className="mx-auto max-w-7xl p-5 sm:p-8">

            {/* NOTIFICATIONS */}
            {notice && (
              <div
                role={noticeError ? "alert" : "status"}
                className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${noticeError
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-green-200 bg-green-50 text-green-800"
                  }`}
              >
                <span>{notice}</span>

                <button
                  aria-label="Dismiss notification"
                  onClick={() => setNotice("")}
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* GENERATED CLIENT GALLERY LINK */}
            {galleryLink && (
              <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-emerald-800">
                      Client gallery link is ready
                    </p>
                    <p className="mt-1 text-sm text-emerald-700">
                      {galleryLinkMessage || "Share this private link with your client."}
                    </p>
                    <input
                      aria-label="Generated client gallery link"
                      readOnly
                      value={galleryLink}
                      onFocus={(event) => event.currentTarget.select()}
                      className="mt-3 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm text-zinc-700"
                    />
                  </div>

                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(galleryLink).then(
                          () => setGalleryLinkMessage("Gallery link copied to clipboard."),
                          () => setGalleryLinkMessage("Copy failed. Select and copy the link manually.")
                        );
                      }}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      <Copy size={15} />
                      Copy link
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        galleryLinkEvent
                          ? `Hi ${galleryLinkEvent.client}, please select up to ${galleryLinkEvent.limit} photos for your ${galleryLinkEvent.title} album here: ${galleryLink}`
                          : `Please select your album photos here: ${galleryLink}`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1ebe5d]"
                    >
                      <MessageCircle size={15} />
                      WhatsApp
                    </a>
                    <a
                      href={galleryLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <ArrowUpRight size={15} />
                      Open
                    </a>
                  </div>
                </div>
              </div>
            )}

            {galleryLinkMessage && !galleryLink && (
              <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {galleryLinkMessage}
              </div>
            )}

            {/* DASHBOARD AND EVENTS */}
            {activePage === "Dashboard" ||
              activePage === "Events" ? (
              <>

                <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">

                  <div>
                    <p className="text-sm text-zinc-500">
                      Your photography workspace
                    </p>

                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                      {activePage === "Dashboard"
                        ? "Studio overview"
                        : "All events"}
                    </h2>

                    <p className="mt-2 text-sm text-zinc-500">
                      Manage events and keep photo selections organized.
                    </p>
                  </div>

                  <button
                    onClick={() => openCreateForm()}
                    className="flex w-fit items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50"
                  >
                    <Plus size={17} />
                    New event
                  </button>

                </div>

                {/* STATISTICS */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">

                  <StatCard
                    title="Total events"
                    value={events.length}
                    detail="Across your workspace"
                    tone="indigo"
                    icon={<CalendarDays size={20} />}
                  />

                  <StatCard
                    title="Active events"
                    value={activeEvents}
                    detail="Not yet completed"
                    tone="sky"
                    icon={<Clock3 size={20} />}
                  />

                  <StatCard
                    title="Awaiting selections"
                    value={pendingEvents}
                    detail="Selection limit not reached"
                    tone="amber"
                    icon={<CheckCircle2 size={20} />}
                  />

                </div>

                {/* EVENT LIST */}
                <section className="mt-9">

                  <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">

                    <div>
                      <h3 className="text-lg font-semibold">
                        Recent events
                      </h3>
                      <p className="mt-1 text-sm text-zinc-500">
                        Track photo-selection progress.
                      </p>
                    </div>

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            "All",
                            "Awaiting selection",
                            "In progress",
                            "Completed",
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => setStatusFilter(tab)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              statusFilter === tab
                                ? "bg-slate-900 text-white"
                                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {tab}
                          </button>
                        ))}
                      </div>

                      <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 sm:w-64">
                        <Search size={17} className="text-zinc-400" />

                        <input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Search clients or events..."
                          className="w-full bg-transparent text-sm outline-none"
                        />
                      </label>
                    </div>

                  </div>

                  <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">

                    <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(130px,1fr)_minmax(120px,auto)] gap-4 border-b border-zinc-100 bg-zinc-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 md:grid">
                      <span>Client / event</span>
                      <span>Event date</span>
                      <span>Selection</span>
                      <span>Status</span>
                      <span>Actions</span>
                    </div>

                    {loadingEvents ? (
                      <div className="divide-y divide-stone-100">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <div key={i} className="flex animate-pulse items-center justify-between gap-4 p-5">
                            <div className="flex items-center gap-3">
                              <div className="h-11 w-11 rounded-xl bg-stone-200/70" />
                              <div>
                                <div className="h-4 w-36 rounded bg-stone-200/70" />
                                <div className="mt-2 h-3 w-24 rounded bg-stone-100" />
                              </div>
                            </div>
                            <div className="hidden h-4 w-24 rounded bg-stone-100 md:block" />
                            <div className="hidden h-4 w-28 rounded bg-stone-100 md:block" />
                            <div className="h-7 w-28 rounded-full bg-stone-100" />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        {filteredEvents.map((event) => {

                          const progress = Math.min(
                            100,
                            Math.round(
                              (event.selected / event.limit) * 100
                            )
                          );

                          return (
                            <div
                              key={event.id}
                              className="grid gap-4 border-b border-zinc-100 p-5 last:border-b-0 md:grid-cols-[minmax(0,1.5fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(130px,1fr)_minmax(120px,auto)] md:items-center"
                            >

                              <div className="flex items-center gap-3">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-100">
                                  <Images
                                    size={20}
                                    className="text-zinc-600"
                                  />
                                </div>

                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold">
                                    {event.client}
                                  </p>

                                  <p className="mt-1 text-xs text-zinc-500">
                                    {event.title}
                                  </p>
                                </div>
                              </div>

                              <div>
                                <p className="text-xs text-zinc-400 md:hidden">
                                  Event date
                                </p>
                                <p className="text-sm text-zinc-600">
                                  {event.date || "Not specified"}
                                </p>
                              </div>

                              <div>
                                <div className="mb-2 flex justify-between text-xs">
                                  <span className="text-zinc-500">
                                    {event.selected} of {event.limit}
                                  </span>
                                  <span className="font-medium">
                                    {progress}%
                                  </span>
                                </div>

                                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full bg-violet-700"
                                    style={{
                                      width: `${progress}%`,
                                    }}
                                  />
                                </div>
                              </div>

                              <div>
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[event.status].pill}`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${statusStyles[event.status].dot}`}
                                  />
                                  {event.status}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => openPhotoManager(event)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold hover:bg-zinc-50">
                                  <Images size={14} /> Photos
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectionEvent(event)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold hover:bg-zinc-50"
                                >
                                  <ListChecks size={14} /> Selections ({event.selected})
                                </button>
                                <button
                                  type="button"
                                  disabled={generatingLinkEventId === event.id}
                                  onClick={() => openGalleryLinkModal(event)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 px-3 py-2 text-sm font-medium text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                                >
                                  <Link size={14} />
                                  {generatingLinkEventId === event.id
                                    ? "Generating..."
                                    : "Gallery Link"}
                                </button>
                                <button type="button" onClick={() => openEditForm(event)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold hover:bg-zinc-50">
                                  <Pencil size={14} /> Edit
                                </button>
                                <button type="button" disabled={deletingEventId === event.id}
                                  onClick={() => void deleteEvent(event)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                                  <Trash2 size={14} />
                                  {deletingEventId === event.id ? "Deleting..." : "Delete"}
                                </button>
                              </div>

                            </div>
                          );
                        })}

                        {filteredEvents.length === 0 && (
                          <div className="p-10 text-center">

                            <Images
                              size={28}
                              className="mx-auto text-zinc-400"
                            />

                            <p className="mt-3 text-sm font-semibold">
                              {search
                                ? "No events found"
                                : "No events yet"}
                            </p>

                            <p className="mt-1 text-sm text-zinc-500">
                              {search
                                ? "Try another search."
                                : "Create your first photography event."}
                            </p>

                            {!search && (
                              <button
                                onClick={() => setShowForm(true)}
                                className="mt-4 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
                              >
                                Create your first event
                              </button>
                            )}

                          </div>
                        )}
                      </>
                    )}

                  </div>
                </section>

              </>
            ) : activePage === "Photo galleries" ? (
              <Suspense
                fallback={
                  <div className="h-48 animate-pulse rounded-2xl bg-white p-6" />
                }
              >
                <PhotoGalleriesPage
                  events={events}
                  onManagePhotos={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) openPhotoManager(full);
                  }}
                  onViewSelections={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) setSelectionEvent(full);
                  }}
                  onShareLink={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) openGalleryLinkModal(full);
                  }}
                  onCreateEvent={() => openCreateForm()}
                />
              </Suspense>
            ) : activePage === "Clients" ? (
              <Suspense
                fallback={
                  <div className="h-48 animate-pulse rounded-2xl bg-white p-6" />
                }
              >
                <ClientsPage
                  events={events}
                  onNewEventForClient={(clientName, email) =>
                    openCreateForm(clientName, email)
                  }
                />
              </Suspense>
            ) : (
              <Suspense
                fallback={
                  <div className="h-48 animate-pulse rounded-2xl bg-white p-6" />
                }
              >
                <SettingsPage
                  studioId={studioId}
                  studioName={studioName}
                  userEmail={userEmail}
                  onStudioNameUpdated={onStudioNameUpdated}
                  onSignOut={onSignOut}
                />
              </Suspense>
            )}

          </div>
        </main>
      </div>

      {/* EVENT PHOTO MANAGER */}
      {photoEvent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="photo-manager-title"
            className="my-auto max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="photo-manager-title" className="text-xl font-bold">Manage event photos</h2>
                <p className="mt-1 text-sm text-zinc-500">{photoEvent.client} · {photoEvent.title}</p>
              </div>
              <button type="button" aria-label="Close photo manager" disabled={uploadingPhotos}
                onClick={() => setPhotoEvent(null)} className="rounded-lg p-2 hover:bg-zinc-100 disabled:opacity-50">
                <X size={19} />
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!uploadingPhotos) setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (!uploadingPhotos && e.dataTransfer.files?.length) {
                  void uploadEventPhotos(e.dataTransfer.files);
                }
              }}
              className={`mt-5 rounded-xl border-2 border-dashed p-5 transition ${
                dragActive
                  ? "border-zinc-900 bg-zinc-100"
                  : "border-zinc-300 bg-zinc-50"
              }`}
            >
              <label htmlFor="event-photo-upload" className="flex cursor-pointer flex-col items-center gap-2 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-zinc-700 shadow-sm">
                  <Upload size={22} />
                </span>
                <span className="text-sm font-semibold">
                  {uploadingPhotos && uploadProgress
                    ? `Uploading ${uploadProgress.done} of ${uploadProgress.total} photos...`
                    : "Drag & drop photos here, or click to browse"}
                </span>
                <span className="text-xs text-zinc-500">JPG, PNG or WebP · Auto-generates fast mobile thumbnails · Max 20 MB/photo</span>
              </label>
              <input id="event-photo-upload" type="file" accept="image/jpeg,image/png,image/webp" multiple
                disabled={uploadingPhotos} className="sr-only"
                onChange={(e) => {
                  void uploadEventPhotos(e.target.files);
                  e.currentTarget.value = "";
                }} />
              {uploadingPhotos && uploadProgress && (
                <div className="mt-4">
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className="h-full rounded-full bg-zinc-900 transition-all"
                      style={{
                        width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-center text-xs text-zinc-500">
                    Please keep this window open until uploads finish.
                  </p>
                </div>
              )}
            </div>

            {photoMessage && (
              <p role={photoMessageError ? "alert" : "status"}
                className={`mt-4 rounded-lg px-3 py-2 text-sm ${photoMessageError ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>
                {photoMessage}
              </p>
            )}

            <div className="mt-6 flex items-center justify-between">
              <h3 className="font-semibold">Uploaded photos</h3>
              <span className="text-xs text-zinc-500">{eventPhotos.length} photo(s)</span>
            </div>

            {loadingPhotos ? (
              <div className="p-10 text-center text-sm text-zinc-500">Loading photos...</div>
            ) : eventPhotos.length === 0 ? (
              <div className="mt-3 rounded-xl border border-zinc-100 p-10 text-center">
                <ImageIcon size={30} className="mx-auto text-zinc-300" />
                <p className="mt-3 text-sm font-medium text-zinc-600">No photos uploaded yet</p>
                <p className="mt-1 text-xs text-zinc-400">Choose photos above to add them to this event.</p>
              </div>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {eventPhotos.slice(0, visiblePhotoCount).map((photo) => (
                    <div key={photo.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
                      {photo.signedUrl ? (
                        <img src={photo.signedUrl} alt={photo.file_name} loading="lazy" className="aspect-square w-full object-cover" />
                      ) : (
                        <div className="flex aspect-square items-center justify-center bg-zinc-100 text-zinc-400"><ImageIcon size={28} /></div>
                      )}
                      <div className="p-2">
                        <p className="truncate text-xs font-medium" title={photo.file_name}>{photo.file_name}</p>
                        <p className="mt-1 text-[11px] text-zinc-400">{(photo.size_bytes / (1024 * 1024)).toFixed(2)} MB</p>
                        <button type="button" disabled={deletingPhotoId === photo.id}
                          onClick={() => void deleteEventPhoto(photo)}
                          className="mt-2 w-full rounded-lg border border-red-200 px-2 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                          {deletingPhotoId === photo.id ? "Deleting..." : "Delete photo"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {eventPhotos.length > visiblePhotoCount && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => void loadMoreEventPhotos()}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Load more photos ({eventPhotos.length - visiblePhotoCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="mt-6 flex justify-end">
              <button type="button" disabled={uploadingPhotos} onClick={() => setPhotoEvent(null)}
                className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50">Close</button>
            </div>
          </section>
        </div>
      )}

      {/* GENERATE GALLERY LINK MODAL */}
      {linkModalEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !generatingLinkEventId) {
              setLinkModalEvent(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="gallery-link-modal-title"
            className="my-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="gallery-link-modal-title" className="text-xl font-bold">
                  Share private gallery
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  {linkModalEvent.client} · {linkModalEvent.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close gallery link modal"
                disabled={Boolean(generatingLinkEventId)}
                onClick={() => setLinkModalEvent(null)}
                className="rounded-lg p-2 hover:bg-zinc-100"
              >
                <X size={19} />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void generateGalleryLink(
                  linkModalEvent,
                  linkPassword,
                  linkExpiryDays
                );
              }}
              className="mt-5 space-y-4"
            >
              <div>
                <label
                  htmlFor="gallery-password"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Optional gallery password
                </label>
                <input
                  id="gallery-password"
                  type="text"
                  maxLength={40}
                  value={linkPassword}
                  onChange={(e) => setLinkPassword(e.target.value)}
                  placeholder="Leave blank for no password"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="gallery-expiry"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Link expiry
                </label>
                <select
                  id="gallery-expiry"
                  value={linkExpiryDays}
                  onChange={(e) => setLinkExpiryDays(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-zinc-500"
                >
                  <option value="7">7 days</option>
                  <option value="14">14 days</option>
                  <option value="30">30 days</option>
                  <option value="">No expiry</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={Boolean(generatingLinkEventId)}
                  onClick={() => setLinkModalEvent(null)}
                  className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(generatingLinkEventId)}
                  className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {generatingLinkEventId ? "Generating..." : "Generate link"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* CLIENT SELECTIONS VIEWER */}
      {selectionEvent && (
        <Suspense fallback={null}>
          <SelectionViewerModal
            event={selectionEvent}
            studioId={studioId}
            onClose={() => setSelectionEvent(null)}
            onReopened={(reopenedId) => {
              setEvents((previous) =>
                previous.map((item) =>
                  item.id === reopenedId
                    ? {
                        ...item,
                        status: "In progress",
                        dbStatus: "published",
                        selectionSubmittedAt: null,
                      }
                    : item
                )
              );
              setSelectionEvent((current) =>
                current && current.id === reopenedId
                  ? {
                      ...current,
                      status: "In progress",
                      dbStatus: "published",
                      selectionSubmittedAt: null,
                    }
                  : current
              );
            }}
          />
        </Suspense>
      )}

      {/* CREATE EVENT MODAL */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingEvent) {
              setShowForm(false);
            }
          }}
        >

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-event-title"
            className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >

            <div className="flex items-start justify-between gap-3">

              <div>
                <h2
                  id="create-event-title"
                  className="text-xl font-bold"
                >
                  {editingEvent ? "Edit event" : "Create a new event"}
                </h2>

                <p className="mt-1 text-sm text-zinc-500">
                  Set up an event for photo selection.
                </p>
              </div>

              <button
                aria-label="Close form"
                disabled={savingEvent}
                onClick={closeEventForm}
                className="rounded-lg p-2 hover:bg-zinc-100"
              >
                <X size={19} />
              </button>

            </div>

            <form onSubmit={saveEvent} className="mt-6 space-y-4">

              <div>
                <label
                  htmlFor="client"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Client name
                </label>

                <input
                  id="client"
                  required
                  maxLength={120}
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                  placeholder="e.g. Rahul & Priya"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-3 text-sm outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="clientEmail"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Client email (optional)
                </label>

                <input
                  id="clientEmail"
                  type="email"
                  maxLength={254}
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-3 text-sm outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="eventTitle"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Event type
                </label>

                <select
                  id="eventTitle"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-3 text-sm outline-none focus:border-zinc-500"
                >
                  <option>Wedding</option>
                  <option>Engagement</option>
                  <option>Pre-wedding</option>
                  <option>Birthday</option>
                  <option>Other event</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="date"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Event date
                </label>

                <input
                  id="date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-3 text-sm outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="limit"
                  className="mb-1.5 block text-sm font-medium"
                >
                  Album selection limit
                </label>

                <input
                  id="limit"
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  required
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-3 text-sm outline-none focus:border-zinc-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">

                <button
                  type="button"
                  disabled={savingEvent}
                  onClick={closeEventForm}
                  className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingEvent}
                  className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingEvent ? "Saving..." : editingEvent ? "Save changes" : "Create event"}
                </button>

              </div>

            </form>

          </section>
        </div>
      )}

    </div>
  );
}

// --------------------------------------------------
// STATISTICS CARD
// --------------------------------------------------

const statToneStyles = {
  indigo: "bg-violet-50 text-violet-600 ring-violet-100",
  sky: "bg-fuchsia-50 text-fuchsia-600 ring-fuchsia-100",
  amber: "bg-amber-50 text-amber-600 ring-amber-100",
};

function StatCard({
  title,
  value,
  detail,
  icon,
  tone = "indigo",
}: {
  title: string;
  value: number;
  detail: string;
  icon: React.ReactNode;
  tone?: "indigo" | "sky" | "amber";
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-indigo-200">

      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-slate-500">
          {title}
        </p>

        <div className={`rounded-xl p-2.5 ring-1 ${statToneStyles[tone]}`}>
          {icon}
        </div>
      </div>

      <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight text-slate-900">
        {value}
      </p>

      <p className="mt-1 text-xs text-slate-500">
        {detail}
      </p>

    </div>
  );
}

// --------------------------------------------------
// MAIN APP / AUTHENTICATION
// --------------------------------------------------

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [studioReady, setStudioReady] = useState(false);
  const [studioId, setStudioId] = useState<string | null>(null);
  const [studioName, setStudioName] = useState("StudioSelect");
  const [errorMessage, setErrorMessage] = useState("");

  // Check and restore authentication session.
  useEffect(() => {
    let active = true;

    async function checkSession() {
      const { data, error } = await supabase.auth.getSession();

      if (!active) return;

      if (error) {
        setErrorMessage("Could not check your login session.");
      }

      setSession(data.session);
      setCheckingAuth(false);
    }

    void checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;

      setSession((prevSession) => {
        const prevUserId = prevSession?.user.id ?? null;
        const nextUserId = nextSession?.user.id ?? null;

        if (prevUserId !== nextUserId) {
          setStudioReady(false);
          setStudioId(null);
          setStudioName("StudioSelect");
          setErrorMessage("");
        }

        return nextSession;
      });
      setCheckingAuth(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;
  const userEmail = session?.user.email ?? "";
  const metadataStudioName = session?.user.user_metadata?.studio_name;

  // Find or create the authenticated user's studio (only when userId changes, not on token refresh).
  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;

    async function setupStudio() {
      const { data: existingStudio, error: readError } =
        await supabase
          .from("studios")
          .select("id, name")
          .eq("owner_user_id", userId)
          .maybeSingle();

      if (cancelled) return;

      if (readError) {
        setErrorMessage(
          "Could not load your studio: " + readError.message
        );
        return;
      }

      let currentStudioId = existingStudio?.id ?? null;
      let currentStudioName = existingStudio?.name ?? "StudioSelect";

      // Create a studio only if one does not exist.
      if (!currentStudioId) {
        const nextStudioName =
          typeof metadataStudioName === "string" && metadataStudioName.trim()
            ? metadataStudioName.trim()
            : userEmail.split("@")[0] || "My Studio";

        const { data: newStudio, error: insertError } =
          await supabase
            .from("studios")
            .insert({
              name: nextStudioName,
              owner_user_id: userId,
            })
            .select("id, name")
            .single();

        if (cancelled) return;

        if (insertError || !newStudio) {
          setErrorMessage(
            "Could not create your studio: " +
            (insertError?.message || "No studio record returned.")
          );
          return;
        }

        currentStudioId = newStudio.id;
        currentStudioName = newStudio.name;
      }

      if (cancelled) return;

      setStudioId(currentStudioId);
      setStudioName(currentStudioName);
      setStudioReady(true);
    }

    void setupStudio().catch((error: unknown) => {
      if (!cancelled) {
        const message =
          error instanceof Error
            ? error.message
            : "Unknown error";

        setErrorMessage("Studio setup failed: " + message);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [userId, userEmail, metadataStudioName]);

  async function handleSignOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setErrorMessage("Sign out failed: " + error.message);
    }
  }
  const fullPageLoader = (label: string) => (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6">
      <div className="flex h-10 w-10 animate-pulse items-center justify-center rounded-lg bg-violet-700 text-white">
        <Camera size={20} />
      </div>
      <p className="mt-3 text-sm font-medium text-slate-600">{label}</p>
    </main>
  );

  // Public client gallery route — does not require studio login.
  const galleryMatch = window.location.pathname.match(
    /^\/gallery\/([^/]+)\/?$/
  );

  if (galleryMatch) {
    return (
      <Suspense fallback={fullPageLoader("Loading photo gallery...")}>
        <ClientGallery
          token={decodeURIComponent(galleryMatch[1])}
        />
      </Suspense>
    );
  }
  if (checkingAuth) {
    return fullPageLoader("Checking your login session...");
  }

  if (!session) {
    return (
      <Suspense fallback={fullPageLoader("Loading StudioSelect...")}>
        <AuthPanel />
      </Suspense>
    );
  }

  if (errorMessage) {
    return (
      <main className="mx-auto max-w-lg p-10">
        <h1 className="text-xl font-bold text-slate-900">
          Studio setup problem
        </h1>

        <p role="alert" className="mt-3 text-sm text-red-700">
          {errorMessage}
        </p>

        <button
          onClick={() => void handleSignOut()}
          className="mt-5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Sign out
        </button>
      </main>
    );
  }

  if (!studioReady || !studioId) {
    return fullPageLoader("Setting up your studio workspace...");
  }

  return (
    <StudioDashboard
      onSignOut={handleSignOut}
      studioId={studioId}
      studioName={studioName}
      userEmail={session.user.email ?? ""}
      onStudioNameUpdated={setStudioName}
    />
  );
}
