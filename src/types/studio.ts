export type EventStatus = "In progress" | "Awaiting selection" | "Completed";

export type DatabaseEventStatus =
  | "draft"
  | "published"
  | "submitted"
  | "archived";

export type StudioEvent = {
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

export type DatabaseEvent = {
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

export type EventFolder = {
  id: string;
  event_id: string;
  name: string;
  sort_order: number;
  selection_limit: number | null;
  created_at: string;
};

export type EventPhoto = {
  id: string;
  event_id: string;
  folder_id: string | null;
  is_guest_only?: boolean;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  signedUrl: string | null;
};

export const CEREMONY_PRESETS = [
  "Haldi",
  "Mehendi",
  "Sangeet",
  "Wedding",
  "Reception",
] as const;

export const statusStyles: Record<EventStatus, { pill: string; dot: string }> = {
  "In progress": {
    pill: "bg-[#2A5C55]/10 text-[#2A5C55] ring-1 ring-[#2A5C55]/25",
    dot: "bg-[#2A5C55]",
  },
  "Awaiting selection": {
    pill: "bg-[#C87D28]/12 text-[#9A5E1A] ring-1 ring-[#C87D28]/30",
    dot: "bg-[#C87D28]",
  },
  Completed: {
    pill: "bg-[#3D8B7D]/15 text-[#2A5C55] ring-1 ring-[#3D8B7D]/30",
    dot: "bg-[#3D8B7D]",
  },
};

export function mapDatabaseEvent(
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
