import { useState } from "react";
import type { FormEvent } from "react";
import {
  Images,
  Link,
  ListChecks,
  Mail,
  Plus,
  Users,
} from "lucide-react";
import { supabase } from "../../lib/supabase";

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
          className="inline-flex w-fit items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-violet-600/25 hover:bg-violet-700"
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
                  <div className="h-1.5 overflow-hidden rounded-full bg-purple-100">
                    <div
                      className="h-full rounded-full bg-violet-600"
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
            className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-violet-600/25 hover:bg-violet-700 disabled:opacity-50"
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
