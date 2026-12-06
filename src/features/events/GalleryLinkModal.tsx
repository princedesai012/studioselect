import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { StudioEvent } from "../../types/studio";

type GalleryLinkModalProps = {
  event: StudioEvent;
  busy: boolean;
  onClose: () => void;
  onGenerate: (
    event: StudioEvent,
    password: string,
    expiryDays: string
  ) => Promise<void>;
};

export default function GalleryLinkModal({
  event,
  busy,
  onClose,
  onGenerate,
}: GalleryLinkModalProps) {
  const [password, setPassword] = useState("");
  const [expiryDays, setExpiryDays] = useState("14");

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="gallery-link-modal-title"
        className="animate-modal-in my-auto w-full max-w-md rounded-xl border border-[#E6E4DF] bg-white p-6 text-[#1E2022] shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="gallery-link-modal-title" className="text-xl font-bold">
              Share private gallery
            </h2>
            <p className="mt-1 text-sm text-[#687076]">
              {event.client} · {event.title}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close gallery link modal"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-2 text-[#687076] hover:bg-[#FAF9F6]"
          >
            <X size={19} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onGenerate(event, password, expiryDays);
          }}
          className="mt-5 space-y-4"
        >
          <div>
            <label
              htmlFor="gallery-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
            >
              Optional gallery password
            </label>
            <input
              id="gallery-password"
              type="text"
              maxLength={40}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank for no password"
              className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
            />
          </div>

          <div>
            <label
              htmlFor="gallery-expiry"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
            >
              Link expiry
            </label>
            <select
              id="gallery-expiry"
              value={expiryDays}
              onChange={(e) => setExpiryDays(e.target.value)}
              className="w-full rounded-lg border border-[#E6E4DF] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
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
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-[#E6E4DF] px-4 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#2A5C55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#224A44] disabled:opacity-50"
            >
              {busy ? "Generating..." : "Generate link"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
