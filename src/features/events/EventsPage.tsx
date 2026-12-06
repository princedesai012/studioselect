import { useMemo, useState } from "react";
import {
  Images,
  Link,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { EventStatus, StudioEvent } from "../../types/studio";
import { statusStyles } from "../../types/studio";

type SortOption = "newest" | "date" | "progress" | "client";

type EventsPageProps = {
  events: StudioEvent[];
  loadingEvents: boolean;
  generatingLinkEventId: string | null;
  deletingEventId: string | null;
  onCreateEvent: () => void;
  onManagePhotos: (event: StudioEvent) => void;
  onViewSelections: (event: StudioEvent) => void;
  onShareLink: (event: StudioEvent) => void;
  onEditEvent: (event: StudioEvent) => void;
  onDeleteEvent: (event: StudioEvent) => void;
};

export default function EventsPage({
  events,
  loadingEvents,
  generatingLinkEventId,
  deletingEventId,
  onCreateEvent,
  onManagePhotos,
  onViewSelections,
  onShareLink,
  onEditEvent,
  onDeleteEvent,
}: EventsPageProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | EventStatus>("All");
  const [sortBy, setSortBy] = useState<SortOption>("newest");

  const filteredEvents = useMemo(() => {
    const term = search.trim().toLowerCase();

    const filtered = events.filter((event) => {
      const matchesStatus =
        statusFilter === "All" || event.status === statusFilter;
      const matchesSearch = `${event.client} ${event.title} ${event.status}`
        .toLowerCase()
        .includes(term);
      return matchesStatus && matchesSearch;
    });

    if (sortBy === "newest") return filtered;

    return [...filtered].sort((a, b) => {
      if (sortBy === "client") {
        return a.client.localeCompare(b.client);
      }
      if (sortBy === "date") {
        return (b.date || "").localeCompare(a.date || "");
      }
      const progressA = a.limit > 0 ? a.selected / a.limit : 0;
      const progressB = b.limit > 0 ? b.selected / b.limit : 0;
      return progressB - progressA;
    });
  }, [events, search, statusFilter, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
            Event Management
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2022] sm:text-3xl">
            All events
          </h2>
          <p className="mt-1 text-sm text-[#687076]">
            Search, filter, upload photos, and manage client gallery links.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateEvent}
          className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
        >
          <Plus size={16} />
          Create event
        </button>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E6E4DF] bg-white p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-1.5">
          {(
            ["All", "Awaiting selection", "In progress", "Completed"] as const
          ).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === tab
                  ? "bg-[#2A5C55] text-white"
                  : "border border-[#E6E4DF] bg-white text-[#687076] hover:bg-[#FAF9F6]"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="flex items-center gap-2 rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] px-3 py-2 sm:w-64">
            <Search size={16} className="text-[#687076]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clients or events..."
              className="w-full bg-transparent text-sm text-[#1E2022] outline-none"
            />
          </label>

          <select
            aria-label="Sort events"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-xs font-semibold text-[#1E2022] outline-none focus:border-[#2A5C55]"
          >
            <option value="newest">Sort: Newest first</option>
            <option value="date">Sort: Event date</option>
            <option value="progress">Sort: Selection progress</option>
            <option value="client">Sort: Client name (A–Z)</option>
          </select>
        </div>
      </div>

      {/* EVENTS TABLE */}
      <div className="overflow-hidden rounded-xl border border-[#E6E4DF] bg-white">
        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(130px,1fr)_minmax(120px,auto)] gap-4 border-b border-[#E6E4DF] bg-[#FAF9F6] px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#687076] md:grid">
          <span>Client / event</span>
          <span>Event date</span>
          <span>Selection</span>
          <span>Status</span>
          <span>Actions</span>
        </div>

        {loadingEvents ? (
          <div className="divide-y divide-[#E6E4DF]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="flex animate-pulse items-center justify-between gap-4 p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-[#E6E4DF]/70" />
                  <div>
                    <div className="h-4 w-36 rounded bg-[#E6E4DF]/70" />
                    <div className="mt-2 h-3 w-24 rounded bg-[#FAF9F6]" />
                  </div>
                </div>
                <div className="h-6 w-24 rounded-full bg-[#FAF9F6]" />
              </div>
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="p-10 text-center">
            <Images size={28} className="mx-auto text-[#687076]" />
            <p className="mt-3 text-sm font-semibold text-[#1E2022]">
              {search || statusFilter !== "All"
                ? "No matching events"
                : "No events yet"}
            </p>
            <p className="mt-1 text-sm text-[#687076]">
              {search || statusFilter !== "All"
                ? "Try clearing your search or status filter."
                : "Create your first photography event."}
            </p>
            {!search && statusFilter === "All" && (
              <button
                type="button"
                onClick={onCreateEvent}
                className="mt-4 rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
              >
                Create your first event
              </button>
            )}
          </div>
        ) : (
          filteredEvents.map((event) => {
            const progress = Math.min(
              100,
              Math.round((event.selected / event.limit) * 100)
            );

            return (
              <div
                key={event.id}
                className="grid gap-4 border-b border-[#E6E4DF] p-5 last:border-b-0 hover:bg-[#FAF9F6]/50 md:grid-cols-[minmax(0,1.5fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(130px,1fr)_minmax(120px,auto)] md:items-center"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FAF9F6] ring-1 ring-[#E6E4DF]">
                    <Images size={18} className="text-[#687076]" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1E2022]">
                      {event.client}
                    </p>
                    <p className="mt-0.5 text-xs text-[#687076]">
                      {event.title}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-xs text-[#687076] md:hidden">Event date</p>
                  <p className="text-sm text-[#687076]">
                    {event.date || "Not specified"}
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="tabular-nums text-[#687076]">
                      {event.selected} of {event.limit}
                    </span>
                    <span className="font-semibold tabular-nums text-[#1E2022]">
                      {progress}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#E6E4DF]">
                    <div
                      className="h-full rounded-full bg-[#2A5C55]"
                      style={{ width: `${progress}%` }}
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

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onManagePhotos(event)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                  >
                    <Images size={13} /> Photos
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewSelections(event)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                  >
                    <ListChecks size={13} /> Selections ({event.selected})
                  </button>
                  <button
                    type="button"
                    disabled={generatingLinkEventId === event.id}
                    onClick={() => onShareLink(event)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A5C55]/35 bg-[#2A5C55]/8 px-2.5 py-1.5 text-xs font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/15 disabled:opacity-50"
                  >
                    <Link size={13} />
                    {generatingLinkEventId === event.id ? "..." : "Share"}
                  </button>
                  <button
                    type="button"
                    title="Edit event"
                    aria-label={`Edit ${event.client}`}
                    onClick={() => onEditEvent(event)}
                    className="inline-flex items-center justify-center rounded-lg border border-[#E6E4DF] bg-white p-1.5 text-[#687076] hover:bg-[#FAF9F6] hover:text-[#1E2022]"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    title="Delete event"
                    aria-label={`Delete ${event.client}`}
                    disabled={deletingEventId === event.id}
                    onClick={() => onDeleteEvent(event)}
                    className="inline-flex items-center justify-center rounded-lg border border-[#E6E4DF] bg-white p-1.5 text-[#687076] hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
