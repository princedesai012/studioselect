import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  CalendarDays,
  Camera,
  Images,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Users,
  X,
} from "lucide-react";
import { supabase } from "./lib/supabase";
import { getThumbnailStoragePath } from "./lib/imageThumbnails";
import { mapDatabaseEvent } from "./types/studio";
import type { DatabaseEvent, StudioEvent } from "./types/studio";

const AuthPanel = lazy(() => import("./features/auth/AuthPanel"));
const AuthConfirmPage = lazy(() => import("./features/auth/AuthConfirmPage"));
const ClientGallery = lazy(() => import("./features/gallery/ClientGallery"));
const GuestGallery = lazy(() => import("./features/gallery/GuestGallery"));
const DashboardOverview = lazy(
  () => import("./features/dashboard/DashboardOverview")
);
const EventsPage = lazy(() => import("./features/events/EventsPage"));
const EventFormModal = lazy(() => import("./features/events/EventFormModal"));
const PhotoManagerModal = lazy(
  () => import("./features/events/PhotoManagerModal")
);
const GalleryLinkModal = lazy(
  () => import("./features/events/GalleryLinkModal")
);
const SelectionViewerModal = lazy(
  () => import("./features/events/SelectionViewerModal")
);
const PhotoGalleriesPage = lazy(() =>
  import("./features/workspace/WorkspacePages").then((m) => ({
    default: m.PhotoGalleriesPage,
  }))
);
const GuestGalleriesPage = lazy(() =>
  import("./features/workspace/WorkspacePages").then((m) => ({
    default: m.GuestGalleriesPage,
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

type NavPage =
  | "Dashboard"
  | "Events"
  | "Photo galleries"
  | "Guest galleries"
  | "Clients"
  | "Settings";

const navItems: { label: NavPage; icon: typeof LayoutDashboard }[] = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Events", icon: CalendarDays },
  { label: "Photo galleries", icon: Images },
  { label: "Guest galleries", icon: Share2 },
  { label: "Clients", icon: Users },
  { label: "Settings", icon: Settings },
];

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
  const [refreshing, setRefreshing] = useState(false);
  const [activePage, setActivePage] = useState<NavPage>("Dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [formState, setFormState] = useState<{
    open: boolean;
    editingEvent: StudioEvent | null;
    prefillClient: string;
    prefillEmail: string | null;
  }>({
    open: false,
    editingEvent: null,
    prefillClient: "",
    prefillEmail: null,
  });

  const [photoEvent, setPhotoEvent] = useState<StudioEvent | null>(null);
  const [photoModalMode, setPhotoModalMode] = useState<"client" | "guest">(
    "client"
  );
  const [selectionEvent, setSelectionEvent] = useState<StudioEvent | null>(
    null
  );
  const [linkModalEvent, setLinkModalEvent] = useState<StudioEvent | null>(
    null
  );
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [generatingLinkEventId, setGeneratingLinkEventId] = useState<
    string | null
  >(null);

  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [galleryLink, setGalleryLink] = useState("");
  const [galleryLinkMessage, setGalleryLinkMessage] = useState("");
  const [galleryLinkError, setGalleryLinkError] = useState("");

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const fetchStudioEvents = useCallback(
    async (isSoftRefresh = false) => {
      if (isSoftRefresh) {
        setRefreshing(true);
      } else {
        setLoadingEvents(true);
      }

      const { data, error } = await supabase
        .from("events")
        .select(
          "id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, selection_submitted_at, created_at"
        )
        .eq("studio_id", studioId)
        .order("created_at", { ascending: false });

      if (error) {
        setNotice("Could not load events: " + error.message);
        setNoticeError(true);
        setLoadingEvents(false);
        setRefreshing(false);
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
      setRefreshing(false);

      if (isSoftRefresh) {
        setNotice("Data refreshed.");
        setNoticeError(false);
      }
    },
    [studioId]
  );

  // Load events and real selection counts for the studio.
  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (cancelled) return;
      await fetchStudioEvents(false);
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [fetchStudioEvents]);

  function openCreateForm(
    prefillClient = "",
    prefillEmail: string | null = null
  ) {
    setNotice("");
    setFormState({
      open: true,
      editingEvent: null,
      prefillClient,
      prefillEmail,
    });
  }

  function openEditForm(event: StudioEvent) {
    setNotice("");
    setFormState({
      open: true,
      editingEvent: event,
      prefillClient: "",
      prefillEmail: null,
    });
  }

  function openGalleryModal(event: StudioEvent) {
    setGalleryLink("");
    setGalleryLinkMessage("");
    setGalleryLinkError("");
    setLinkModalEvent(event);

    void supabase
      .from("events")
      .select("gallery_token")
      .eq("id", event.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.gallery_token) {
          setGalleryLink(`${window.location.origin}/gallery/${data.gallery_token}`);
          setGalleryLinkMessage("Existing private gallery link loaded.");
        }
      });
  }

  async function generateGalleryLink(
    event: StudioEvent,
    passwordValue = "",
    expiryDaysValue = "",
    regenerate = false
  ) {
    setGeneratingLinkEventId(event.id);
    setGalleryLink("");
    setGalleryLinkMessage("");
    setGalleryLinkError("");

    const parsedDays = Number(expiryDaysValue);
    const expiresInDays =
      Number.isInteger(parsedDays) && parsedDays > 0 ? parsedDays : null;

    try {
      const { data, error } = await supabase.functions.invoke(
        "generate-gallery-link",
        {
          body: {
            event_id: event.id,
            ...(regenerate ? { regenerate: true } : {}),
            ...(passwordValue.trim()
              ? { password: passwordValue.trim() }
              : {}),
            ...(expiresInDays ? { expires_in_days: expiresInDays } : {}),
          },
        }
      );

      if (error) throw error;

      if (!data?.success || !data?.token) {
        throw new Error(data?.error || "Could not generate gallery link.");
      }

      const link = `${window.location.origin}/gallery/${data.token}`;
      if (passwordValue.trim() && data.password_protected !== true) {
        setGalleryLinkError(
          "Link was generated, but your live Supabase Edge Function has not been updated for password protection yet. Run migration 20261201000001 and deploy the updated Edge Functions from supabase/functions/."
        );
      } else {
        setGalleryLink(link);
        setGalleryLinkMessage(
          passwordValue.trim()
            ? "Password-protected link ready to share."
            : "Private gallery link ready to share."
        );
      }

      setEvents((current) =>
        current.map((item) =>
          item.id === event.id
            ? { ...item, status: "In progress", dbStatus: "published" }
            : item
        )
      );
    } catch (error) {
      setGalleryLinkError(
        error instanceof Error
          ? error.message
          : "Unable to generate gallery link."
      );
    } finally {
      setGeneratingLinkEventId(null);
    }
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

    const { error } = await supabase
      .from("events")
      .delete()
      .eq("id", event.id)
      .eq("studio_id", studioId);

    setDeletingEventId(null);
    if (error) {
      setNotice("Could not delete event: " + error.message);
      setNoticeError(true);
      return;
    }

    setEvents((previous) => previous.filter((item) => item.id !== event.id));
    setNotice("Event and associated photos successfully deleted.");
  }

  const studioInitial = (studioName.trim()[0] || "S").toUpperCase();

  const pageFallback = (
    <div className="h-48 animate-pulse rounded-xl border border-[#E6E4DF] bg-white p-6" />
  );

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E2022]">
      <div className="flex min-h-screen">
        {/* SIDEBAR (DESKTOP) */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-[#1E2022] bg-[#1E2022] p-4 text-white md:flex">
          <div className="flex items-center gap-2.5 px-2 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
              <Camera size={18} />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-white">
                StudioSelect
              </h1>
              <p className="text-[11px] text-white/60">Client proofing</p>
            </div>
          </div>

          <p className="mb-2 mt-8 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">
            Workspace
          </p>

          <nav className="space-y-0.5">
            {navItems.map(({ label, icon: Icon }) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setActivePage(label);
                  setNotice("");
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  activePage === label
                    ? "bg-[#2A5C55] text-white"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={16} />
                  {label}
                </span>
                {label === "Events" && events.length > 0 && (
                  <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums text-white/85">
                    {events.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="mt-auto flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#2A5C55] text-xs font-bold text-white">
                {studioInitial}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {studioName || "My Studio"}
                </p>
                <p className="truncate text-[11px] text-white/55">
                  {userEmail || "Studio owner"}
                </p>
              </div>
            </div>
            <button
              type="button"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => void onSignOut()}
              className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
            >
              <LogOut size={15} />
            </button>
          </div>
        </aside>

        {/* MOBILE NAVIGATION DRAWER */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-black/50 md:hidden"
            onClick={() => setMobileNavOpen(false)}
          >
            <aside
              className="flex w-64 max-w-[85vw] flex-col bg-[#1E2022] p-4 text-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-1 py-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
                    <Camera size={17} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {studioName || "StudioSelect"}
                    </p>
                    <p className="text-[11px] text-white/60">
                      Studio workspace
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <nav className="mt-6 space-y-0.5">
                {navItems.map(({ label, icon: Icon }) => (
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
                        ? "bg-[#2A5C55] text-white"
                        : "text-white/75 hover:bg-white/10 hover:text-white"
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
          <header className="flex items-center justify-between gap-3 border-b border-[#E6E4DF] bg-white px-5 py-3.5 sm:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E4DF] text-[#1E2022] hover:bg-[#FAF9F6] md:hidden"
              >
                <Menu size={19} />
              </button>

              <div>
                <p className="text-xs text-[#687076]">Workspace /</p>
                <p className="text-sm font-semibold text-[#1E2022]">
                  {activePage}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void fetchStudioEvents(true)}
                title="Refresh data"
                aria-label="Refresh workspace data"
                className="flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:opacity-60"
              >
                <RefreshCw
                  size={15}
                  className={refreshing ? "animate-spin" : ""}
                />
                <span className="hidden sm:inline">
                  {refreshing ? "Refreshing..." : "Refresh"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="flex items-center gap-2 rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
              >
                <LogOut size={15} />
                <span className="hidden sm:inline">Sign out</span>
              </button>

              <button
                type="button"
                onClick={() => openCreateForm()}
                className="flex items-center gap-2 rounded-lg bg-[#2A5C55] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
              >
                <Plus size={16} />
                <span className="hidden sm:inline">Create event</span>
                <span className="sm:hidden">Create</span>
              </button>
            </div>
          </header>

          <div className="mx-auto max-w-7xl p-5 sm:p-8">
            {activePage === "Dashboard" ? (
              <Suspense fallback={pageFallback}>
                <DashboardOverview
                  events={events}
                  loadingEvents={loadingEvents}
                  onCreateEvent={() => openCreateForm()}
                  onViewAllEvents={() => setActivePage("Events")}
                  onManagePhotos={(event) => setPhotoEvent(event)}
                  onViewSelections={(event) => setSelectionEvent(event)}
                  onShareLink={(event) => openGalleryModal(event)}
                />
              </Suspense>
            ) : activePage === "Events" ? (
              <Suspense fallback={pageFallback}>
                <EventsPage
                  events={events}
                  loadingEvents={loadingEvents}
                  generatingLinkEventId={generatingLinkEventId}
                  deletingEventId={deletingEventId}
                  onCreateEvent={() => openCreateForm()}
                  onManagePhotos={(event) => setPhotoEvent(event)}
                  onViewSelections={(event) => setSelectionEvent(event)}
                  onShareLink={(event) => openGalleryModal(event)}
                  onEditEvent={(event) => openEditForm(event)}
                  onDeleteEvent={(event) => void deleteEvent(event)}
                />
              </Suspense>
            ) : activePage === "Photo galleries" ? (
              <Suspense fallback={pageFallback}>
                <PhotoGalleriesPage
                  events={events}
                  onManagePhotos={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) {
                      setPhotoModalMode("client");
                      setPhotoEvent(full);
                    }
                  }}
                  onViewSelections={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) setSelectionEvent(full);
                  }}
                  onShareLink={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) openGalleryModal(full);
                  }}
                  onCreateEvent={() => openCreateForm()}
                />
              </Suspense>
            ) : activePage === "Guest galleries" ? (
              <Suspense fallback={pageFallback}>
                <GuestGalleriesPage
                  studioId={studioId}
                  events={events}
                  onViewSelections={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) setSelectionEvent(full);
                  }}
                  onManageGuestPhotos={(summary) => {
                    const full = events.find((item) => item.id === summary.id);
                    if (full) {
                      setPhotoModalMode("guest");
                      setPhotoEvent(full);
                    }
                  }}
                  onEventCreated={(createdEvent) => {
                    setEvents((prev) => [createdEvent, ...prev]);
                    setPhotoModalMode("guest");
                    setPhotoEvent(createdEvent);
                  }}
                />
              </Suspense>
            ) : activePage === "Clients" ? (
              <Suspense fallback={pageFallback}>
                <ClientsPage
                  events={events}
                  onNewEventForClient={(clientName, email) =>
                    openCreateForm(clientName, email)
                  }
                />
              </Suspense>
            ) : (
              <Suspense fallback={pageFallback}>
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

      {notice && (
        <div
          role={noticeError ? "alert" : "status"}
          className={`animate-modal-in fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            noticeError
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-[#E6E4DF] bg-white text-[#1E2022]"
          }`}
        >
          <span className="flex-1">{notice}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
            className="rounded p-0.5 text-[#687076] hover:text-[#1E2022]"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {photoEvent && (
        <Suspense fallback={null}>
          <PhotoManagerModal
            event={photoEvent}
            initialMode={photoModalMode}
            onClose={() => {
              setPhotoEvent(null);
              void fetchStudioEvents(true);
            }}
          />
        </Suspense>
      )}

      {linkModalEvent && (
        <Suspense fallback={null}>
          <GalleryLinkModal
            event={linkModalEvent}
            busy={generatingLinkEventId === linkModalEvent.id}
            generatedLink={galleryLink}
            statusMessage={galleryLinkMessage}
            errorMessage={galleryLinkError}
            onClose={() => setLinkModalEvent(null)}
            onGenerate={generateGalleryLink}
          />
        </Suspense>
      )}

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

      {formState.open && (
        <Suspense fallback={null}>
          <EventFormModal
            studioId={studioId}
            editingEvent={formState.editingEvent}
            prefillClient={formState.prefillClient}
            prefillEmail={formState.prefillEmail}
            onClose={() =>
              setFormState({
                open: false,
                editingEvent: null,
                prefillClient: "",
                prefillEmail: null,
              })
            }
            onError={(msg) => {
              setNotice(msg);
              setNoticeError(true);
            }}
            onSaved={(savedEvent, isEdit) => {
              if (isEdit) {
                setEvents((previous) =>
                  previous.map((event) =>
                    event.id === savedEvent.id ? savedEvent : event
                  )
                );
                setNotice("Event successfully updated!");
              } else {
                setEvents((previous) => [savedEvent, ...previous]);
                setNotice("Event successfully saved!");
              }
              setNoticeError(false);
              setActivePage("Events");
              setFormState({
                open: false,
                editingEvent: null,
                prefillClient: "",
                prefillEmail: null,
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [studioReady, setStudioReady] = useState(false);
  const [studioId, setStudioId] = useState<string | null>(null);
  const [studioName, setStudioName] = useState("StudioSelect");
  const [errorMessage, setErrorMessage] = useState("");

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

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;

    async function setupStudio() {
      const { data: existingStudio, error: readError } = await supabase
        .from("studios")
        .select("id, name")
        .eq("owner_user_id", userId)
        .maybeSingle();

      if (cancelled) return;

      if (readError) {
        setErrorMessage("Could not load your studio: " + readError.message);
        return;
      }

      let currentStudioId = existingStudio?.id ?? null;
      let currentStudioName = existingStudio?.name ?? "StudioSelect";

      if (!currentStudioId) {
        const nextStudioName =
          typeof metadataStudioName === "string" && metadataStudioName.trim()
            ? metadataStudioName.trim()
            : userEmail.split("@")[0] || "My Studio";

        const { data: newStudio, error: insertError } = await supabase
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
          error instanceof Error ? error.message : "Unknown error";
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
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] p-6">
      <div className="flex h-10 w-10 animate-pulse items-center justify-center rounded-lg bg-[#2A5C55] text-white">
        <Camera size={20} />
      </div>
      <p className="mt-3 text-sm font-medium text-[#687076]">{label}</p>
    </main>
  );

  if (/^\/auth\/confirm\/?$/.test(window.location.pathname)) {
    return (
      <Suspense fallback={fullPageLoader("Verifying your email...")}>
        <AuthConfirmPage />
      </Suspense>
    );
  }

  const guestMatch = window.location.pathname.match(
    /^\/guest\/([^/]+)\/?$/
  );

  if (guestMatch) {
    return (
      <Suspense fallback={fullPageLoader("Loading guest photo gallery...")}>
        <GuestGallery token={decodeURIComponent(guestMatch[1])} />
      </Suspense>
    );
  }

  const galleryMatch = window.location.pathname.match(
    /^\/gallery\/([^/]+)\/?$/
  );

  if (galleryMatch) {
    return (
      <Suspense fallback={fullPageLoader("Loading photo gallery...")}>
        <ClientGallery token={decodeURIComponent(galleryMatch[1])} />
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
        <h1 className="text-xl font-bold text-[#1E2022]">
          Studio setup problem
        </h1>
        <p role="alert" className="mt-3 text-sm text-red-700">
          {errorMessage}
        </p>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="mt-5 rounded-lg bg-[#2A5C55] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#224A44]"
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
      userEmail={userEmail}
      onStudioNameUpdated={setStudioName}
    />
  );
}
