import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowUpRight,
  Copy,
  FolderUp,
  Images,
  Link,
  ListChecks,
  Mail,
  MessageCircle,
  Plus,
  Share2,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import { mapDatabaseEvent } from "../../types/studio";
import type { DatabaseEvent, StudioEvent } from "../../types/studio";

export type WorkspaceEventSummary = {
  id: string;
  client: string;
  clientEmail: string | null;
  title: string;
  date: string;
  selected: number;
  limit: number;
  status: "In progress" | "Awaiting selection" | "Completed";
};

export function PhotoGalleriesPage({
  events,
  onManagePhotos,
  onViewSelections,
  onShareLink,
  onCreateEvent,
}: {
  events: WorkspaceEventSummary[];
  onManagePhotos: (event: WorkspaceEventSummary) => void;
  onViewSelections: (event: WorkspaceEventSummary) => void;
  onShareLink: (event: WorkspaceEventSummary) => void;
  onCreateEvent: () => void;
}) {
  return (
    <section>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Photo galleries</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Upload photos, review client selections, and share private gallery links.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateEvent}
          className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
        >
          <Plus size={16} />
          New event gallery
        </button>
      </div>

      {events.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center">
          <Images size={30} className="mx-auto text-zinc-300" />
          <p className="mt-3 text-sm font-semibold">No galleries yet</p>
          <p className="mt-1 text-sm text-zinc-500">
            Create an event to start uploading photos and sharing client links.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <article
              key={event.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold">
                      {event.client}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {event.title} · {event.date || "No date"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700">
                    {event.status}
                  </span>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-xs text-zinc-500">
                    <span>Selected photos</span>
                    <span className="font-semibold text-zinc-800">
                      {event.selected} / {event.limit}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#E6E4DF]">
                    <div
                      className="h-full rounded-full bg-[#2A5C55]"
                      style={{
                        width: `${Math.min(100, Math.round((event.selected / event.limit) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onManagePhotos(event)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50"
                >
                  <Images size={13} />
                  Photos
                </button>
                <button
                  type="button"
                  onClick={() => onViewSelections(event)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50"
                >
                  <ListChecks size={13} />
                  Selections ({event.selected})
                </button>
                <button
                  type="button"
                  onClick={() => onShareLink(event)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                >
                  <Link size={13} />
                  Share
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function ClientsPage({
  events,
  onNewEventForClient,
}: {
  events: WorkspaceEventSummary[];
  onNewEventForClient: (clientName: string, clientEmail: string | null) => void;
}) {
  const clientMap = new Map<
    string,
    {
      name: string;
      email: string | null;
      eventCount: number;
      totalSelected: number;
      totalLimit: number;
      latestDate: string;
    }
  >();

  for (const event of events) {
    const key = event.client.trim().toLowerCase();
    const existing = clientMap.get(key);
    if (!existing) {
      clientMap.set(key, {
        name: event.client,
        email: event.clientEmail,
        eventCount: 1,
        totalSelected: event.selected,
        totalLimit: event.limit,
        latestDate: event.date,
      });
    } else {
      existing.eventCount += 1;
      existing.totalSelected += event.selected;
      existing.totalLimit += event.limit;
      if (!existing.email && event.clientEmail) {
        existing.email = event.clientEmail;
      }
      if (event.date > existing.latestDate) {
        existing.latestDate = event.date;
      }
    }
  }

  const clients = Array.from(clientMap.values());

  return (
    <section>
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight">Clients</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Directory of clients across your studio events.
        </p>
      </div>

      {clients.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center">
          <Users size={30} className="mx-auto text-zinc-300" />
          <p className="mt-3 text-sm font-semibold">No clients yet</p>
          <p className="mt-1 text-sm text-zinc-500">
            Clients appear here automatically as you create events.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(120px,1fr)_minmax(120px,1fr)_auto] gap-4 border-b border-zinc-100 bg-zinc-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 sm:grid">
            <span>Client</span>
            <span>Events</span>
            <span>Selections</span>
            <span>Action</span>
          </div>

          {clients.map((client) => (
            <div
              key={client.name.toLowerCase()}
              className="grid gap-3 border-b border-zinc-100 p-5 last:border-b-0 sm:grid-cols-[minmax(0,1.5fr)_minmax(120px,1fr)_minmax(120px,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{client.name}</p>
                {client.email ? (
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-zinc-500">
                    <Mail size={12} />
                    {client.email}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-zinc-400">No email saved</p>
                )}
              </div>

              <p className="text-sm text-zinc-600">
                {client.eventCount} {client.eventCount === 1 ? "event" : "events"}
              </p>

              <p className="text-sm text-zinc-600">
                {client.totalSelected} / {client.totalLimit}
              </p>

              <button
                type="button"
                onClick={() => onNewEventForClient(client.name, client.email)}
                className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50"
              >
                <Plus size={13} />
                New event
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function SettingsPage({
  studioId,
  studioName,
  userEmail,
  onStudioNameUpdated,
  onSignOut,
}: {
  studioId: string;
  studioName: string;
  userEmail: string;
  onStudioNameUpdated: (nextName: string) => void;
  onSignOut: () => Promise<void>;
}) {
  const [nameInput, setNameInput] = useState(studioName);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  async function handleSaveStudio(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setMessage("Studio name cannot be empty.");
      setIsError(true);
      return;
    }

    setSaving(true);
    setMessage("");
    setIsError(false);

    const { error } = await supabase
      .from("studios")
      .update({ name: trimmed })
      .eq("id", studioId);

    setSaving(false);

    if (error) {
      setMessage("Could not update studio name: " + error.message);
      setIsError(true);
      return;
    }

    onStudioNameUpdated(trimmed);
    setMessage("Studio settings saved.");
    setIsError(false);
  }

  return (
    <section className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Studio settings</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Manage your studio profile and workspace account.
        </p>
      </div>

      <form
        onSubmit={handleSaveStudio}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6"
      >
        <div>
          <label
            htmlFor="settings-studio-name"
            className="mb-1.5 block text-sm font-medium"
          >
            Studio name
          </label>
          <input
            id="settings-studio-name"
            required
            maxLength={120}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-zinc-500"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-zinc-600">
            Account email
          </label>
          <input
            readOnly
            value={userEmail || "Not available"}
            className="w-full rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-500"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-zinc-600">
            Studio ID
          </label>
          <input
            readOnly
            value={studioId}
            className="w-full rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2.5 font-mono text-xs text-zinc-500"
          />
        </div>

        {message && (
          <p
            role={isError ? "alert" : "status"}
            className={`rounded-lg px-3 py-2 text-sm ${
              isError ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"
            }`}
          >
            {message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            Sign out
          </button>
        </div>
      </form>
    </section>
  );
}


export function GuestGalleriesPage({
  studioId,
  events,
  onViewSelections,
  onManageGuestPhotos,
  onEventCreated,
}: {
  studioId: string;
  events: WorkspaceEventSummary[];
  onViewSelections: (event: WorkspaceEventSummary) => void;
  onManageGuestPhotos: (event: WorkspaceEventSummary) => void;
  onEventCreated: (event: StudioEvent) => void;
}) {
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [expiryDays, setExpiryDays] = useState("30");
  const [generatedByEvent, setGeneratedByEvent] = useState<
    Record<string, { url: string; pin: string; count: number }>
  >({});
  const [guestOnlyCountByEvent, setGuestOnlyCountByEvent] = useState<
    Record<string, number>
  >({});
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"new" | "existing">("new");
  const [existingEventId, setExistingEventId] = useState("");
  const [clientName, setClientName] = useState("");
  const [eventTitle, setEventTitle] = useState("Wedding");
  const [eventDate, setEventDate] = useState("");
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadGuestMeta() {
      if (events.length === 0) return;
      const eventIds = events.map((e) => e.id);
      const [{ data: linkRows }, { data: guestPhotoRows }] = await Promise.all([
        supabase
          .from("events")
          .select("id, guest_token, guest_pin")
          .in("id", eventIds),
        supabase
          .from("event_photos")
          .select("event_id")
          .in("event_id", eventIds)
          .eq("is_guest_only", true),
      ]);

      if (cancelled) return;

      const counts: Record<string, number> = {};
      for (const row of guestPhotoRows ?? []) {
        const eid = row.event_id as string;
        counts[eid] = (counts[eid] ?? 0) + 1;
      }
      setGuestOnlyCountByEvent(counts);

      const preloaded: Record<
        string,
        { url: string; pin: string; count: number }
      > = {};
      for (const row of linkRows ?? []) {
        if (row.guest_token && row.guest_pin) {
          const eid = row.id as string;
          const ev = events.find((e) => e.id === eid);
          preloaded[eid] = {
            url: `${window.location.origin}/guest/${row.guest_token}`,
            pin: String(row.guest_pin),
            count: (ev?.selected ?? 0) + (counts[eid] ?? 0),
          };
        }
      }
      if (Object.keys(preloaded).length > 0) {
        setGeneratedByEvent((prev) => ({ ...preloaded, ...prev }));
      }
    }
    void loadGuestMeta();
    return () => {
      cancelled = true;
    };
  }, [events]);

  const readyEvents = events.filter(
    (event) =>
      event.selected > 0 ||
      (guestOnlyCountByEvent[event.id] ?? 0) > 0 ||
      Boolean(generatedByEvent[event.id])
  );
  const waitingEvents = events.filter(
    (event) =>
      event.selected === 0 &&
      (guestOnlyCountByEvent[event.id] ?? 0) === 0 &&
      !generatedByEvent[event.id]
  );

  async function handleCreateGuestGallery(e: FormEvent) {
    e.preventDefault();
    setFeedback("");
    setIsError(false);

    if (createMode === "existing") {
      const target = events.find((ev) => ev.id === existingEventId);
      if (!target) {
        setFeedback("Please select an event.");
        setIsError(true);
        return;
      }
      setCreateOpen(false);
      onManageGuestPhotos(target);
      return;
    }

    if (!clientName.trim() || !eventTitle.trim()) {
      setFeedback("Client name and event title are required.");
      setIsError(true);
      return;
    }

    setCreatingEvent(true);
    const { data, error } = await supabase
      .from("events")
      .insert({
        studio_id: studioId,
        client_name: clientName.trim(),
        event_name: eventTitle.trim(),
        event_date: eventDate || null,
        selection_limit: 100,
        status: "published",
      })
      .select(
        "id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, selection_submitted_at, created_at"
      )
      .single();

    setCreatingEvent(false);

    if (error || !data) {
      setFeedback(
        "Could not create guest gallery event: " +
          (error?.message || "Unknown error")
      );
      setIsError(true);
      return;
    }

    setClientName("");
    setEventTitle("Wedding");
    setEventDate("");
    setCreateOpen(false);
    onEventCreated(mapDatabaseEvent(data as DatabaseEvent, 0));
  }

  async function handleGenerate(
    event: WorkspaceEventSummary,
    regenerate = false
  ) {
    setBusyEventId(event.id);
    setFeedback("");
    setIsError(false);

    const parsedDays = Number(expiryDays);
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
      const totalCount =
        event.selected + (guestOnlyCountByEvent[event.id] ?? 0);
      setGeneratedByEvent((prev) => ({
        ...prev,
        [event.id]: {
          url,
          pin: String(data.pin),
          count: Number(data.selected_count ?? totalCount),
        },
      }));
      setFeedback(
        data.reused
          ? `Loaded existing guest link & 6-digit code (${data.pin}) for ${event.client}.`
          : `Guest link & 6-digit code (${data.pin}) ready for ${event.client}.`
      );
      setIsError(false);
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : "Could not generate guest link. Ensure guest-gallery Edge Functions are deployed."
      );
      setIsError(true);
    } finally {
      setBusyEventId(null);
    }
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
            Guest Delivery
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2022] sm:text-3xl">
            Guest galleries
          </h2>
          <p className="mt-1 text-sm text-[#687076]">
            Create a private link with a 6-digit access code for selected
            photos so guests can view and download their images.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#687076]">
            <span>Default expiry:</span>
            <select
              value={expiryDays}
              onChange={(e) => setExpiryDays(e.target.value)}
              className="rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-xs font-semibold text-[#1E2022] outline-none focus:border-[#2A5C55]"
            >
              <option value="14">14 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="">No expiry</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => {
              setCreateMode(events.length > 0 ? "new" : "new");
              if (!existingEventId && events[0]) {
                setExistingEventId(events[0].id);
              }
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
          >
            <Plus size={16} />
            Create Guest Gallery
          </button>
        </div>
      </div>

      {createOpen && (
        <form
          onSubmit={(e) => void handleCreateGuestGallery(e)}
          className="rounded-xl border border-[#2A5C55]/25 bg-white p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1E2022]">
                Create Guest Gallery (Upload Pre-Selected Photos)
              </h3>
              <p className="mt-0.5 text-xs text-[#687076]">
                Create a new guest delivery event or pick an existing event, then upload your pre-selected photos or ceremony folders from your computer.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              aria-label="Close create guest gallery"
              className="rounded-lg p-1 text-[#687076] hover:bg-[#FAF9F6]"
            >
              <X size={16} />
            </button>
          </div>

          {events.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCreateMode("new")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  createMode === "new"
                    ? "bg-[#2A5C55] text-white"
                    : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076]"
                }`}
              >
                New event
              </button>
              <button
                type="button"
                onClick={() => setCreateMode("existing")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  createMode === "existing"
                    ? "bg-[#2A5C55] text-white"
                    : "border border-[#E6E4DF] bg-[#FAF9F6] text-[#687076]"
                }`}
              >
                Use existing event
              </button>
            </div>
          )}

          {createMode === "existing" && events.length > 0 ? (
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]">
                Choose event
              </label>
              <select
                value={existingEventId || events[0]?.id || ""}
                onChange={(e) => setExistingEventId(e.target.value)}
                className="w-full rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] px-3 py-2 text-sm text-[#1E2022] outline-none focus:border-[#2A5C55]"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.client} · {ev.title}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#687076]">
                  Client / Couple Name
                </label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Aarav & Meera"
                  className="w-full rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] px-3 py-2 text-sm outline-none focus:border-[#2A5C55]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#687076]">
                  Event Title
                </label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="e.g. Wedding"
                  className="w-full rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] px-3 py-2 text-sm outline-none focus:border-[#2A5C55]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#687076]">
                  Event Date
                </label>
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] px-3 py-2 text-sm outline-none focus:border-[#2A5C55]"
                />
              </div>
            </div>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#E6E4DF] bg-white px-4 py-2 text-xs font-semibold text-[#687076] hover:bg-[#FAF9F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingEvent}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
            >
              <FolderUp size={14} />
              {creatingEvent
                ? "Creating..."
                : "Continue to Upload Pre-Selected Photos"}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <p
          role={isError ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            isError
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-[#3D8B7D]/30 bg-[#3D8B7D]/10 text-[#2A5C55]"
          }`}
        >
          {feedback}
        </p>
      )}

      {readyEvents.length === 0 ? (
        <div className="rounded-xl border border-[#E6E4DF] bg-white p-10 text-center">
          <Share2 size={30} className="mx-auto text-[#687076]" />
          <p className="mt-3 text-sm font-semibold text-[#1E2022]">
            No selected photos ready for guests yet
          </p>
          <p className="mt-1 text-sm text-[#687076]">
            Once a client selects photos in their gallery, you can generate a
            6-digit code protected guest link here.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {readyEvents.map((event) => {
            const generated = generatedByEvent[event.id];
            const isBusy = busyEventId === event.id;

            return (
              <article
                key={event.id}
                className="flex flex-col justify-between rounded-xl border border-[#E6E4DF] bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-[#1E2022]">
                      {event.client}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#687076]">
                      {event.title} · {event.date || "No date"} ·{" "}
                      <span className="font-semibold text-[#2A5C55]">
                        {event.selected + (guestOnlyCountByEvent[event.id] ?? 0)}{" "}
                        guest photos
                      </span>
                    </p>
                  </div>

                  <span className="rounded-md bg-[#FAF9F6] px-2.5 py-1 text-xs font-semibold text-[#687076] ring-1 ring-[#E6E4DF]">
                    {event.status}
                  </span>
                </div>

                {generated && (
                  <div className="mt-4 rounded-lg border border-[#3D8B7D]/35 bg-[#3D8B7D]/8 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[#2A5C55]">
                        Guest Link ({generated.count} photos)
                      </span>
                      <span className="rounded-md border border-[#2A5C55]/25 bg-white px-2.5 py-0.5 font-mono text-sm font-bold tracking-[0.2em] text-[#2A5C55]">
                        {generated.pin}
                      </span>
                    </div>

                    <input
                      readOnly
                      aria-label={`Guest link for ${event.client}`}
                      value={generated.url}
                      onFocus={(e) => e.currentTarget.select()}
                      className="mt-2.5 w-full rounded-lg border border-[#E6E4DF] bg-white px-2.5 py-1.5 text-xs text-[#1E2022]"
                    />

                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const text = `Here are the selected ${event.title} photos for ${event.client}.\nLink: ${generated.url}\nAccess Code: ${generated.pin}`;
                          void navigator.clipboard.writeText(text).then(() => {
                            setFeedback(
                              `Copied link & 6-digit code for ${event.client}!`
                            );
                            setIsError(false);
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#224A44]"
                      >
                        <Copy size={12} />
                        Copy Link + Code
                      </button>

                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Here are the selected ${event.title} photos for ${event.client}!\nGallery Link: ${generated.url}\n6-Digit Access Code: ${generated.pin}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle size={12} />
                        WhatsApp
                      </a>

                      <a
                        href={generated.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                      >
                        <ArrowUpRight size={12} />
                        Open
                      </a>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleGenerate(event, Boolean(generated))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
                  >
                    <Share2 size={13} />
                    {isBusy
                      ? "Generating..."
                      : generated
                        ? "Regenerate Link + Code"
                        : "Share Guest Link"}
                  </button>

                  <button
                    type="button"
                    onClick={() => onManageGuestPhotos(event)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A5C55]/35 bg-[#2A5C55]/8 px-3 py-2 text-xs font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/15"
                  >
                    <FolderUp size={13} />
                    Upload photos
                  </button>

                  {event.selected > 0 && (
                    <button
                      type="button"
                      onClick={() => onViewSelections(event)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                    >
                      <ListChecks size={13} />
                      View selected
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {waitingEvents.length > 0 && (
        <p className="text-xs text-[#687076]">
          {waitingEvents.length} other event(s) currently have 0 selected photos
          and will appear here once the client picks photos.
        </p>
      )}
    </section>
  );
}
