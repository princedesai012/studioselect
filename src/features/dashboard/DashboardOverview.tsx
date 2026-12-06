import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Images,
  Link,
  ListChecks,
  Plus,
} from "lucide-react";
import type { StudioEvent } from "../../types/studio";
import { statusStyles } from "../../types/studio";

type DashboardOverviewProps = {
  events: StudioEvent[];
  loadingEvents: boolean;
  onCreateEvent: () => void;
  onViewAllEvents: () => void;
  onManagePhotos: (event: StudioEvent) => void;
  onViewSelections: (event: StudioEvent) => void;
  onShareLink: (event: StudioEvent) => void;
};

const statToneStyles = {
  teal: "bg-[#2A5C55]/10 text-[#2A5C55] ring-[#2A5C55]/20",
  sage: "bg-[#3D8B7D]/12 text-[#3D8B7D] ring-[#3D8B7D]/25",
  amber: "bg-[#C87D28]/12 text-[#C87D28] ring-[#C87D28]/25",
};

function StatCard({
  title,
  value,
  detail,
  icon,
  tone = "teal",
}: {
  title: string;
  value: string | number;
  detail: string;
  icon: React.ReactNode;
  tone?: "teal" | "sage" | "amber";
}) {
  return (
    <div className="rounded-xl border border-[#E6E4DF] bg-white p-5">
      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-[#687076]">{title}</p>
        <div className={`rounded-lg p-2 ring-1 ${statToneStyles[tone]}`}>
          {icon}
        </div>
      </div>
      <p className="mt-3 text-3xl font-bold tabular-nums tracking-tight text-[#1E2022]">
        {value}
      </p>
      <p className="mt-1 text-xs text-[#687076]">{detail}</p>
    </div>
  );
}

export default function DashboardOverview({
  events,
  loadingEvents,
  onCreateEvent,
  onViewAllEvents,
  onManagePhotos,
  onViewSelections,
  onShareLink,
}: DashboardOverviewProps) {
  const readyForEditing = events.filter((e) => e.status === "Completed");
  const awaitingClient = events.filter((e) => e.status === "Awaiting selection");
  const inProgress = events.filter((e) => e.status === "In progress");
  const totalSelectedPhotos = events.reduce((sum, e) => sum + e.selected, 0);
  const recentEvents = events.slice(0, 5);

  return (
    <div className="space-y-8">
      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
            Daily Operations
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#1E2022] sm:text-3xl">
            Studio overview
          </h2>
          <p className="mt-1 text-sm text-[#687076]">
            See which weddings are ready for editing and which clients need a
            reminder.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateEvent}
          className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
        >
          <Plus size={16} />
          New event
        </button>
      </div>

      {/* KPI CARDS */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total events"
          value={events.length}
          detail="All studio projects"
          tone="teal"
          icon={<CalendarDays size={18} />}
        />
        <StatCard
          title="Ready for editing"
          value={readyForEditing.length}
          detail="Final client selection submitted"
          tone="sage"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          title="In progress"
          value={inProgress.length}
          detail="Galleries currently shared"
          tone="teal"
          icon={<Clock3 size={18} />}
        />
        <StatCard
          title="Awaiting link / start"
          value={awaitingClient.length}
          detail={`${totalSelectedPhotos} total photos picked`}
          tone="amber"
          icon={<Images size={18} />}
        />
      </div>

      {/* ACTION QUEUES */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* READY TO EXPORT */}
        <section className="rounded-xl border border-[#E6E4DF] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#1E2022]">
                Ready for album editing
              </h3>
              <p className="mt-0.5 text-xs text-[#687076]">
                Clients have locked their final selections—export CSVs for your
                editors.
              </p>
            </div>
            <span className="rounded-md bg-[#3D8B7D]/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#2A5C55]">
              {readyForEditing.length}
            </span>
          </div>

          {loadingEvents ? (
            <div className="mt-4 space-y-2.5">
              <div className="h-12 animate-pulse rounded-lg bg-[#FAF9F6]" />
              <div className="h-12 animate-pulse rounded-lg bg-[#FAF9F6]" />
            </div>
          ) : readyForEditing.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-[#E6E4DF] bg-[#FAF9F6] p-4 text-xs text-[#687076]">
              No submitted selections yet. Once a client submits their gallery,
              it will appear here for export.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#E6E4DF]">
              {readyForEditing.slice(0, 4).map((event) => (
                <div
                  key={event.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1E2022]">
                      {event.client}
                    </p>
                    <p className="text-xs tabular-nums text-[#687076]">
                      {event.title} · {event.selected} / {event.limit} selected
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewSelections(event)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#2A5C55] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#224A44]"
                  >
                    <ListChecks size={13} />
                    Export
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* NEEDS SETUP / SHARING */}
        <section className="rounded-xl border border-[#E6E4DF] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#1E2022]">
                Needs photos or gallery link
              </h3>
              <p className="mt-0.5 text-xs text-[#687076]">
                Draft events waiting for photo uploads or a shared client link.
              </p>
            </div>
            <span className="rounded-md bg-[#C87D28]/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#9A5E1A]">
              {awaitingClient.length}
            </span>
          </div>

          {loadingEvents ? (
            <div className="mt-4 space-y-2.5">
              <div className="h-12 animate-pulse rounded-lg bg-[#FAF9F6]" />
              <div className="h-12 animate-pulse rounded-lg bg-[#FAF9F6]" />
            </div>
          ) : awaitingClient.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-[#E6E4DF] bg-[#FAF9F6] p-4 text-xs text-[#687076]">
              All events have been shared with clients.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#E6E4DF]">
              {awaitingClient.slice(0, 4).map((event) => (
                <div
                  key={event.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1E2022]">
                      {event.client}
                    </p>
                    <p className="text-xs text-[#687076]">
                      {event.title} · {event.date || "Date not set"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onManagePhotos(event)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E6E4DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
                    >
                      <Images size={13} />
                      Photos
                    </button>
                    <button
                      type="button"
                      onClick={() => onShareLink(event)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#2A5C55]/30 bg-[#2A5C55]/10 px-2.5 py-1.5 text-xs font-semibold text-[#2A5C55] hover:bg-[#2A5C55]/15"
                    >
                      <Link size={13} />
                      Share
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RECENT EVENTS SNAPSHOT */}
      <section className="rounded-xl border border-[#E6E4DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#E6E4DF] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#1E2022]">
              Recent events
            </h3>
            <p className="text-xs text-[#687076]">
              Latest 5 projects across your studio
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllEvents}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2A5C55] hover:underline"
          >
            View all events
            <ArrowRight size={14} />
          </button>
        </div>

        {loadingEvents ? (
          <div className="p-5 text-sm text-[#687076]">Loading...</div>
        ) : recentEvents.length === 0 ? (
          <div className="p-6 sm:p-8">
            <p className="text-sm font-semibold text-[#1E2022]">
              Get started in 3 steps
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] p-4">
                <p className="text-xs font-semibold text-[#2A5C55]">Step 1</p>
                <p className="mt-1 text-sm font-semibold text-[#1E2022]">
                  Create an event
                </p>
                <p className="mt-1 text-xs text-[#687076]">
                  Add client name, event date, and album photo limit.
                </p>
              </div>
              <div className="rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] p-4">
                <p className="text-xs font-semibold text-[#2A5C55]">Step 2</p>
                <p className="mt-1 text-sm font-semibold text-[#1E2022]">
                  Upload photos
                </p>
                <p className="mt-1 text-xs text-[#687076]">
                  Drag &amp; drop JPEGs; fast thumbnails are auto-created.
                </p>
              </div>
              <div className="rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] p-4">
                <p className="text-xs font-semibold text-[#2A5C55]">Step 3</p>
                <p className="mt-1 text-sm font-semibold text-[#1E2022]">
                  Share via WhatsApp
                </p>
                <p className="mt-1 text-xs text-[#687076]">
                  Client selects photos with no login; you export CSV.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCreateEvent}
              className="mt-5 rounded-lg bg-[#2A5C55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#224A44]"
            >
              Create your first event
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E6E4DF]">
            {recentEvents.map((event) => (
              <button
                key={event.id}
                type="button"
                onClick={() =>
                  event.status === "Completed"
                    ? onViewSelections(event)
                    : onManagePhotos(event)
                }
                className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-[#FAF9F6]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#1E2022]">
                    {event.client}
                  </p>
                  <p className="text-xs text-[#687076]">
                    {event.title} · {event.date || "No date"}
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <span className="text-xs font-medium tabular-nums text-[#687076]">
                    {event.selected} / {event.limit}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyles[event.status].pill}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${statusStyles[event.status].dot}`}
                    />
                    {event.status}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
