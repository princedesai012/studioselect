
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import AuthPanel from "./features/auth/AuthPanel";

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
  ArrowUpRight,
  Clock3,
  CheckCircle2,
  LogOut,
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
  title: string;
  date: string;
  selected: number;
  limit: number;
  status: EventStatus;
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
  created_at: string;
};

const statusStyles: Record<EventStatus, string> = {
  "In progress": "bg-blue-50 text-blue-700",
  "Awaiting selection": "bg-amber-50 text-amber-700",
  Completed: "bg-emerald-50 text-emerald-700",
};

function mapDatabaseEvent(row: DatabaseEvent): StudioEvent {
  let status: EventStatus = "Awaiting selection";
  let selected = 0;

  if (row.status === "published") {
    status = "In progress";
  }

  if (row.status === "submitted") {
    status = "Completed";
    selected = row.selection_limit;
  }

  if (row.status === "archived") {
    status = "Completed";
  }

  return {
    id: row.id,
    client: row.client_name,
    title: row.event_name,
    date: row.event_date ?? "",
    selected,
    limit: row.selection_limit,
    status,
  };
}

// --------------------------------------------------
// DASHBOARD
// --------------------------------------------------

function StudioDashboard({
  onSignOut,
  studioId,
}: {
  onSignOut: () => Promise<void>;
  studioId: string;
}) {
  const [events, setEvents] = useState<StudioEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [savingEvent, setSavingEvent] = useState(false);

  const [activePage, setActivePage] = useState("Dashboard");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [client, setClient] = useState("");
  const [eventTitle, setEventTitle] = useState("Wedding");
  const [date, setDate] = useState("");
  const [limit, setLimit] = useState("100");

  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);

  // Load real events from Supabase.
  useEffect(() => {
    let cancelled = false;

    async function loadEvents() {
      setLoadingEvents(true);

      const { data, error } = await supabase
        .from("events")
        .select(
          "id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, created_at"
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

      setEvents(rows.map(mapDatabaseEvent));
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

  // Create a real event in Supabase.
  async function createEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const safeLimit = Number(limit);

    if (
      !client.trim() ||
      !eventTitle.trim() ||
      !date ||
      !Number.isInteger(safeLimit) ||
      safeLimit < 1 ||
      safeLimit > 10000
    ) {
      setNotice(
        "Please enter valid event details and a limit from 1 to 10,000."
      );
      setNoticeError(true);
      return;
    }

    setSavingEvent(true);
    setNotice("");
    setNoticeError(false);

    const { data, error } = await supabase
      .from("events")
      .insert({
        studio_id: studioId,
        client_name: client.trim(),
        client_email: null,
        event_name: eventTitle.trim(),
        event_date: date,
        selection_limit: safeLimit,
        status: "draft",
      })
      .select(
        "id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, created_at"
      )
      .single();

    setSavingEvent(false);

    if (error) {
      setNotice("Could not create event: " + error.message);
      setNoticeError(true);
      return;
    }

    if (!data) {
      setNotice("Event was not returned by the database.");
      setNoticeError(true);
      return;
    }

    const newEvent = mapDatabaseEvent(data as DatabaseEvent);

    setEvents((previous) => [newEvent, ...previous]);

    setSearch("");
    setActivePage("Events");
    setClient("");
    setEventTitle("Wedding");
    setDate("");
    setLimit("100");
    setShowForm(false);

    setNotice("Event successfully saved to Supabase!");
    setNoticeError(false);
  }

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-zinc-900">
      <div className="flex min-h-screen">

        {/* SIDEBAR */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white p-5 md:flex">

          <div className="flex items-center gap-3 px-2 py-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <Camera size={22} />
            </div>

            <div>
              <h1 className="text-lg font-bold tracking-tight">
                StudioSelect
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

          <div className="mt-auto rounded-2xl bg-zinc-50 p-4">
            <p className="text-sm font-semibold">
              Your workspace
            </p>
            <p className="mt-1 text-xs leading-5 text-zinc-500">
              Your events are securely stored in your studio database.
            </p>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <main className="min-w-0 flex-1">

          <header className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-5 py-4 sm:px-8">

            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-white md:hidden">
                <Camera size={19} />
              </div>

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
                onClick={() => {
                  setNotice("");
                  setShowForm(true);
                }}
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
                className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                  noticeError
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
                    onClick={() => {
                      setNotice("");
                      setShowForm(true);
                    }}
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

                    <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(130px,1fr)] gap-4 border-b border-zinc-100 bg-zinc-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 md:grid">
                      <span>Client / event</span>
                      <span>Event date</span>
                      <span>Selection</span>
                      <span>Status</span>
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
                              className="grid gap-4 border-b border-zinc-100 p-5 last:border-b-0 md:grid-cols-[minmax(0,1.5fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(130px,1fr)] md:items-center"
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

                {/* NEXT FEATURE */}
                <div className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-white p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">
                        Next: client photo selection
                      </h3>
                      <p className="mt-1 text-sm text-zinc-500">
                        Private galleries and client photo selection
                        will be added in the next development steps.
                      </p>
                    </div>

                    <ArrowUpRight
                      size={21}
                      className="shrink-0 text-zinc-400"
                    />
                  </div>
                </div>

              </>
            ) : (

              <div className="rounded-2xl border border-zinc-200 bg-white p-8 sm:p-12">

                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100">
                  {activePage === "Photo galleries" ? (
                    <Images />
                  ) : activePage === "Clients" ? (
                    <Users />
                  ) : (
                    <Settings />
                  )}
                </div>

                <h2 className="mt-5 text-xl font-bold">
                  {activePage}
                </h2>

                <p className="mt-2 max-w-lg text-sm leading-6 text-zinc-500">
                  This section is planned for a later development step.
                  For now, you can manage your events from the Dashboard
                  and Events sections.
                </p>

                <button
                  onClick={() => setActivePage("Dashboard")}
                  className="mt-5 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Back to dashboard
                </button>

              </div>

            )}

          </div>
        </main>
      </div>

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
                  Create a new event
                </h2>

                <p className="mt-1 text-sm text-zinc-500">
                  Set up an event for photo selection.
                </p>
              </div>

              <button
                aria-label="Close form"
                disabled={savingEvent}
                onClick={() => setShowForm(false)}
                className="rounded-lg p-2 hover:bg-zinc-100"
              >
                <X size={19} />
              </button>

            </div>

            <form onSubmit={createEvent} className="mt-6 space-y-4">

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
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingEvent}
                  className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingEvent ? "Saving..." : "Create event"}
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

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [studioReady, setStudioReady] = useState(false);
  const [studioId, setStudioId] = useState<string | null>(null);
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
      setStudioReady(false);
      setStudioId(null);
      return;
    }

    let cancelled = false;

    async function setupStudio() {
      const user = session!.user;

      const { data: existingStudio, error: readError } =
        await supabase
          .from("studios")
          .select("id")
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

      // Create a studio only if one does not exist.
      if (!currentStudioId) {
        const metadataName = user.user_metadata?.studio_name;

        const studioName =
          typeof metadataName === "string" && metadataName.trim()
            ? metadataName.trim()
            : user.email?.split("@")[0] || "My Studio";

        const { data: newStudio, error: insertError } =
          await supabase
            .from("studios")
            .insert({
              name: studioName,
              owner_user_id: user.id,
            })
            .select("id")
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
      }

      if (cancelled) return;

      setStudioId(currentStudioId);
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
    />
  );
}
