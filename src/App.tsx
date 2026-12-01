
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import AuthPanel from "./features/auth/AuthPanel";
import SelectionViewerModal from "./features/events/SelectionViewerModal";
import {
  ClientsPage,
  PhotoGalleriesPage,
  SettingsPage,
} from "./features/workspace/WorkspacePages";
import {
  createImageThumbnail,
  getThumbnailStoragePath,
} from "./lib/imageThumbnails";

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
  Lock,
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

const statusStyles: Record<EventStatus, string> = {
  "In progress": "bg-blue-50 text-blue-700",
  "Awaiting selection": "bg-amber-50 text-amber-700",
  Completed: "bg-emerald-50 text-emerald-700",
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
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<StudioEvent | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [photoEvent, setPhotoEvent] = useState<StudioEvent | null>(null);
  const [selectionEvent, setSelectionEvent] = useState<StudioEvent | null>(null);
  const [eventPhotos, setEventPhotos] = useState<EventPhoto[]>([]);
  const [visiblePhotoCount, setVisiblePhotoCount] = useState(48);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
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

    return events.filter((event) =>
      `${event.client} ${event.title} ${event.status}`
        .toLowerCase()
        .includes(term)
    );
  }, [events, search]);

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

    const rows = data ?? [];
    if (rows.length === 0) {
      setEventPhotos([]);
      setLoadingPhotos(false);
      return;
    }

    const originalPaths = rows.map((photo) => photo.storage_path);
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
        setPhotoMessage("Photos loaded, but previews could not be generated: " + signedError.message);
        setPhotoMessageError(true);
      }

      for (const file of signedFiles ?? []) {
        if (file.path) {
          signedUrlByPath.set(file.path, file.signedUrl);
        }
      }
    }

    setEventPhotos(rows.map((photo) => ({
      ...photo,
      signedUrl: signedUrlByPath.get(photo.storage_path) ?? null,
    })) as EventPhoto[]);
    setLoadingPhotos(false);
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
    const files = Array.from(fileList);
    setUploadingPhotos(true);
    setPhotoMessage("");
    setPhotoMessageError(false);

    let uploadedCount = 0;
    const failures: string[] = [];

    for (const file of files) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        failures.push(`${file.name}: only JPG, PNG and WebP are supported`);
        continue;
      }
      if (file.size > 20 * 1024 * 1024) {
        failures.push(`${file.name}: file exceeds 20 MB`);
        continue;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${photoEvent.id}/${crypto.randomUUID()}-${safeName}`;
      const thumbPath = getThumbnailStoragePath(storagePath);

      const { error: uploadError } = await supabase.storage
        .from("event-photos")
        .upload(storagePath, file, { contentType: file.type, upsert: false });

      if (uploadError) {
        failures.push(
          `${file.name}: STORAGE UPLOAD FAILED - ${uploadError.message}`
        );
        continue;
      }

      const thumbBlob = await createImageThumbnail(file);
      if (thumbBlob) {
        await supabase.storage
          .from("event-photos")
          .upload(thumbPath, thumbBlob, {
            contentType: thumbBlob.type || "image/webp",
            upsert: false,
          });
      }

      const { error: recordError } = await supabase.from("event_photos").insert({
        event_id: photoEvent.id,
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
        continue;
      }
      uploadedCount += 1;
    }

    await loadEventPhotos(photoEvent);
    setUploadingPhotos(false);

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
    <div className="min-h-screen bg-[#f7f7f8] text-zinc-900">
      <div className="flex min-h-screen">

        {/* SIDEBAR (DESKTOP) */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white p-5 md:flex">

          <div className="flex items-center gap-3 px-2 py-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <Camera size={22} />
            </div>

            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight">
                {studioName || "StudioSelect"}
              </h1>
              <p className="text-xs text-zinc-500">
                Studio workspace
              </p>
            </div>
          </div>

          <p className="mb-3 mt-10 px-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Workspace
          </p>

          <nav className="space-y-1">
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
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${activePage === label
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:bg-zinc-100"
                  }`}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-2xl bg-zinc-50 p-4">
            <p className="text-sm font-semibold">
              Your workspace
            </p>
            <p className="mt-1 text-xs leading-5 text-zinc-500">
              Your events are securely stored in your studio database.
            </p>
          </div>
        </aside>

        {/* MOBILE NAVIGATION DRAWER */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-black/40 md:hidden"
            onClick={() => setMobileNavOpen(false)}
          >
            <aside
              className="flex w-72 max-w-[85vw] flex-col bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-1 py-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white">
                    <Camera size={19} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold">
                      {studioName || "StudioSelect"}
                    </p>
                    <p className="text-xs text-zinc-500">Studio workspace</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-lg p-2 hover:bg-zinc-100"
                >
                  <X size={18} />
                </button>
              </div>

              <nav className="mt-6 space-y-1">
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
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                      activePage === label
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    <Icon size={18} />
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
                className="flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700"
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

                    <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                      {activePage === "Dashboard"
                        ? "Your studio at a glance"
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
                    icon={<CalendarDays size={20} />}
                  />

                  <StatCard
                    title="Active events"
                    value={activeEvents}
                    detail="Not yet completed"
                    icon={<Clock3 size={20} />}
                  />

                  <StatCard
                    title="Awaiting selections"
                    value={pendingEvents}
                    detail="Selection limit not reached"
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

                    <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 sm:w-72">
                      <Search size={17} className="text-zinc-400" />

                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search clients or events..."
                        className="w-full bg-transparent text-sm outline-none"
                      />
                    </label>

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
                      <div className="p-10 text-center text-sm text-zinc-500">
                        Loading your events...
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

                                <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
                                  <div
                                    className="h-full rounded-full bg-zinc-800"
                                    style={{
                                      width: `${progress}%`,
                                    }}
                                  />
                                </div>
                              </div>

                              <div>
                                <span
                                  className={`inline-flex rounded-full px-3 py-1.5 text-xs font-medium ${statusStyles[event.status]}`}
                                >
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
            ) : activePage === "Clients" ? (
              <ClientsPage
                events={events}
                onNewEventForClient={(clientName, email) =>
                  openCreateForm(clientName, email)
                }
              />
            ) : (
              <SettingsPage
                studioId={studioId}
                studioName={studioName}
                userEmail={userEmail}
                onStudioNameUpdated={onStudioNameUpdated}
                onSignOut={onSignOut}
              />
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

            <div className="mt-5 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-5">
              <label htmlFor="event-photo-upload" className="flex cursor-pointer flex-col items-center gap-2 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-zinc-700 shadow-sm">
                  <Upload size={22} />
                </span>
                <span className="text-sm font-semibold">{uploadingPhotos ? "Uploading photos..." : "Choose photos to upload"}</span>
                <span className="text-xs text-zinc-500">JPG, PNG or WebP · Maximum 20 MB per photo</span>
              </label>
              <input id="event-photo-upload" type="file" accept="image/jpeg,image/png,image/webp" multiple
                disabled={uploadingPhotos} className="sr-only"
                onChange={(e) => {
                  void uploadEventPhotos(e.target.files);
                  e.currentTarget.value = "";
                }} />
              {uploadingPhotos && <p className="mt-3 text-center text-xs text-zinc-500">Please keep this window open until uploads finish.</p>}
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
                      onClick={() => setVisiblePhotoCount((count) => count + 48)}
                      className="rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold hover:bg-zinc-50"
                    >
                      Load more photos ({eventPhotos.length - visiblePhotoCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="mt-6 flex justify-end">
              <button type="button" disabled={uploadingPhotos} onClick={() => setPhotoEvent(null)}
                className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Close</button>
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
                  className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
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
                  className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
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

function StatCard({
  title,
  value,
  detail,
  icon,
}: {
  title: string;
  value: number;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5">

      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-zinc-500">
          {title}
        </p>

        <div className="rounded-xl bg-zinc-100 p-2.5 text-zinc-700">
          {icon}
        </div>
      </div>

      <p className="mt-4 text-3xl font-bold tracking-tight">
        {value}
      </p>

      <p className="mt-1 text-xs text-zinc-500">
        {detail}
      </p>

    </div>
  );
}

// --------------------------------------------------
// MAIN APP / AUTHENTICATION
// --------------------------------------------------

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

function ClientGallery({ token }: ClientGalleryProps) {
  const [gallery, setGallery] = useState<ClientGalleryData | null>(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<"all" | "selected">("all");
  const [visibleCount, setVisibleCount] = useState(48);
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

  const isLocked = gallery?.event.status === "submitted" || Boolean(gallery?.event.selection_submitted_at);
  const isAtLimit = selectedPhotoIds.length >= (gallery?.event.selection_limit ?? 0);

  function togglePhoto(photoId: string) {
    if (isLocked || saving) return;
    setMessage("");
    setSelectedPhotoIds((current) => {
      if (current.includes(photoId)) return current.filter((id) => id !== photoId);
      if (gallery && current.length >= gallery.event.selection_limit) {
        setMessage(`You can select a maximum of ${gallery.event.selection_limit} photos.`);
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
      if (!data?.success) throw new Error(data?.error || "Unable to save your selection.");

      setMessage(data.message || (action === "submit" ? "Final selection submitted." : "Selection saved."));

      if (action === "submit") {
        setGallery((current) => current ? {
          ...current,
          event: { ...current.event, status: "submitted", selection_submitted_at: new Date().toISOString() },
        } : current);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save your selection.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center">Loading photo gallery...</main>;
  }

  if (requiresPassword && !gallery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <section className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-white">
            <Lock size={20} />
          </div>
          <h1 className="mt-4 text-xl font-bold">Password protected gallery</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Enter the password shared by your photography studio to view and select photos.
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
              className="w-full rounded-xl border border-zinc-300 px-3 py-2.5 text-sm outline-none focus:border-zinc-600"
            />
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700"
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
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold">Gallery unavailable</h1>
          <p className="mt-3 text-zinc-600">{error}</p>
        </div>
      </main>
    );
  }

  if (!gallery) return null;

  const displayedPhotos =
    filterMode === "selected"
      ? gallery.photos.filter((photo) => selectedPhotoIds.includes(photo.id))
      : gallery.photos;

  const visiblePhotos = displayedPhotos.slice(0, visibleCount);

  return (
    <main className="min-h-screen bg-zinc-50 px-5 py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-zinc-900">{gallery.event.event_name}</h1>
          {gallery.event.event_date && (
            <p className="mt-2 text-zinc-500">{new Date(gallery.event.event_date).toLocaleDateString()}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-600">
            <span>{gallery.photos.length} photos available</span>
            <span className="font-semibold text-zinc-900">{selectedPhotoIds.length} / {gallery.event.selection_limit} selected</span>
            {isLocked && <span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800">Final selection submitted · Locked</span>}
          </div>
          <p className="mt-2 text-sm text-zinc-500">
            {isLocked ? "Your final selection has been submitted. You can view your selected photos below." : "Choose your favourite photos. You can save changes and return to this link until you submit your final selection."}
          </p>

          {gallery.photos.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setFilterMode("all");
                  setVisibleCount(48);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  filterMode === "all"
                    ? "bg-zinc-900 text-white"
                    : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                All photos ({gallery.photos.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterMode("selected");
                  setVisibleCount(48);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  filterMode === "selected"
                    ? "bg-emerald-600 text-white"
                    : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                Selected only ({selectedPhotoIds.length})
              </button>
            </div>
          )}
        </header>

        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {message && <div role="status" className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">{message}</div>}

        {gallery.photos.length === 0 ? (
          <div className="rounded-2xl border bg-white p-10 text-center">No photos have been uploaded yet.</div>
        ) : displayedPhotos.length === 0 ? (
          <div className="rounded-2xl border bg-white p-10 text-center text-sm text-zinc-500">
            No photos selected yet. Switch to &ldquo;All photos&rdquo; to start choosing.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {visiblePhotos.map((photo) => {
                const selected = selectedPhotoIds.includes(photo.id);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    disabled={isLocked || saving || (!selected && isAtLimit)}
                    onClick={() => togglePhoto(photo.id)}
                    aria-pressed={selected}
                    className={`group relative overflow-hidden rounded-xl bg-white text-left shadow-sm ring-2 transition ${selected ? "ring-emerald-500" : "ring-transparent hover:ring-zinc-300"} disabled:cursor-default`}
                  >
                    <img src={photo.url} alt={photo.file_name} loading="lazy" className="aspect-square w-full object-cover" />
                    <span className={`absolute right-2 top-2 rounded-full px-3 py-1 text-xs font-bold ${selected ? "bg-emerald-600 text-white" : "bg-white/95 text-zinc-700"}`}>
                      {selected ? "Selected ✓" : isLocked ? "Not selected" : "Select photo"}
                    </span>
                    <p className="truncate px-3 py-2 text-sm text-zinc-600">{photo.file_name}</p>
                  </button>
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
                  Load more photos ({displayedPhotos.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </>
        )}

        {!isLocked && (
          <div className="sticky bottom-4 mt-8 flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-zinc-200 bg-white/95 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center">
            <p className="text-sm font-semibold text-zinc-700">{selectedPhotoIds.length} of {gallery.event.selection_limit} photos selected</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={saving} onClick={() => void saveSelection("save")} className="rounded-xl border border-zinc-300 px-4 py-3 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50">
                {saving ? "Saving..." : "Save Selection"}
              </button>
              <button type="button" disabled={saving || selectedPhotoIds.length === 0} onClick={() => void saveSelection("submit")} className="rounded-xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? "Please wait..." : "Submit Final Selection"}
              </button>
            </div>
          </div>
        )}

        <p className="mt-10 text-center text-sm text-zinc-400">Powered by StudioSelect</p>
      </div>
    </main>
  );
}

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

      setSession(nextSession);
      setStudioReady(false);
      setStudioId(null);
      setErrorMessage("");
      setCheckingAuth(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;

  // Find or create the authenticated user's studio.
  useEffect(() => {
    if (!userId || !session) {
      return;
    }

    let cancelled = false;

    async function setupStudio() {
      const user = session!.user;

      const { data: existingStudio, error: readError } =
        await supabase
          .from("studios")
          .select("id, name")
          .eq("owner_user_id", user.id)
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
        const metadataName = user.user_metadata?.studio_name;

        const nextStudioName =
          typeof metadataName === "string" && metadataName.trim()
            ? metadataName.trim()
            : user.email?.split("@")[0] || "My Studio";

        const { data: newStudio, error: insertError } =
          await supabase
            .from("studios")
            .insert({
              name: nextStudioName,
              owner_user_id: user.id,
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
  }, [userId, session]);

  async function handleSignOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setErrorMessage("Sign out failed: " + error.message);
    }
  }
  // Public client gallery route — does not require studio login.
  const galleryMatch = window.location.pathname.match(
    /^\/gallery\/([^/]+)\/?$/
  );

  if (galleryMatch) {
    return (
      <ClientGallery
        token={decodeURIComponent(galleryMatch[1])}
      />
    );
  }
  if (checkingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        Checking your login session...
      </main>
    );
  }

  if (!session) {
    return <AuthPanel />;
  }

  if (errorMessage) {
    return (
      <main className="mx-auto max-w-lg p-10">
        <h1 className="text-xl font-bold">
          Studio setup problem
        </h1>

        <p role="alert" className="mt-3 text-sm text-red-700">
          {errorMessage}
        </p>

        <button
          onClick={() => void handleSignOut()}
          className="mt-5 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Sign out
        </button>
      </main>
    );
  }

  if (!studioReady || !studioId) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        Setting up your studio...
      </main>
    );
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
