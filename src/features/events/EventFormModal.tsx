import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { mapDatabaseEvent } from "../../types/studio";
import type { DatabaseEvent, StudioEvent } from "../../types/studio";

type EventFormModalProps = {
  studioId: string;
  editingEvent: StudioEvent | null;
  prefillClient?: string;
  prefillEmail?: string | null;
  onClose: () => void;
  onSaved: (savedEvent: StudioEvent, isEdit: boolean) => void;
  onError: (message: string) => void;
};

export default function EventFormModal({
  studioId,
  editingEvent,
  prefillClient = "",
  prefillEmail = null,
  onClose,
  onSaved,
  onError,
}: EventFormModalProps) {
  const [client, setClient] = useState(editingEvent?.client ?? prefillClient);
  const [clientEmail, setClientEmail] = useState(
    editingEvent?.clientEmail ?? prefillEmail ?? ""
  );
  const [eventTitle, setEventTitle] = useState(
    editingEvent?.title ?? "Wedding"
  );
  const [date, setDate] = useState(editingEvent?.date ?? "");
  const [limit, setLimit] = useState(
    editingEvent ? String(editingEvent.limit) : "100"
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [saving, onClose]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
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
      onError(
        "Please enter valid event details and a limit from 1 to 10,000."
      );
      return;
    }

    setSaving(true);

    const values = {
      client_name: client.trim(),
      client_email: clientEmail.trim() || null,
      event_name: eventTitle.trim(),
      event_date: date,
      selection_limit: safeLimit,
    };

    const selectFields =
      "id, studio_id, client_name, client_email, event_name, event_date, selection_limit, status, selection_submitted_at, created_at";

    const result = editingEvent
      ? await supabase
          .from("events")
          .update(values)
          .eq("id", editingEvent.id)
          .eq("studio_id", studioId)
          .select(selectFields)
          .single()
      : await supabase
          .from("events")
          .insert({
            ...values,
            studio_id: studioId,
            status: "draft",
          })
          .select(selectFields)
          .single();

    setSaving(false);

    if (result.error) {
      onError(
        `Could not ${editingEvent ? "update" : "create"} event: ` +
          result.error.message
      );
      return;
    }

    if (!result.data) {
      onError("The database did not return the saved event.");
      return;
    }

    const savedEvent = mapDatabaseEvent(
      result.data as DatabaseEvent,
      editingEvent ? editingEvent.selected : 0
    );
    onSaved(savedEvent, Boolean(editingEvent));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-event-title"
        className="animate-modal-in my-auto w-full max-w-lg rounded-xl border border-[#E6E4DF] bg-white p-6 text-[#1E2022] shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="create-event-title" className="text-xl font-bold">
              {editingEvent ? "Edit event" : "Create a new event"}
            </h2>
            <p className="mt-1 text-sm text-[#687076]">
              Set up an event for photo selection.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close form"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-2 text-[#687076] hover:bg-[#FAF9F6]"
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="client"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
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
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
            />
          </div>

          <div>
            <label
              htmlFor="clientEmail"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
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
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
            />
          </div>

          <div>
            <label
              htmlFor="eventTitle"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
            >
              Event type
            </label>
            <select
              id="eventTitle"
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              className="w-full rounded-lg border border-[#E6E4DF] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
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
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
            >
              Event date
            </label>
            <input
              id="date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
            />
          </div>

          <div>
            <label
              htmlFor="limit"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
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
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-[#E6E4DF] px-4 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : editingEvent
                  ? "Save changes"
                  : "Create event"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
