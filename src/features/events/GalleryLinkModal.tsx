import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy, MessageCircle, X } from "lucide-react";
import type { StudioEvent } from "../../types/studio";

type GalleryLinkModalProps = {
  event: StudioEvent;
  busy: boolean;
  generatedLink: string;
  statusMessage: string;
  errorMessage: string;
  onClose: () => void;
  onGenerate: (
    event: StudioEvent,
    password: string,
    expiryDays: string,
    regenerate?: boolean
  ) => Promise<void>;
};

export default function GalleryLinkModal({
  event,
  busy,
  generatedLink,
  statusMessage,
  errorMessage,
  onClose,
  onGenerate,
}: GalleryLinkModalProps) {
  const [password, setPassword] = useState("");
  const [expiryDays, setExpiryDays] = useState("14");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  function handleCopy() {
    if (!generatedLink) return;
    void navigator.clipboard.writeText(generatedLink).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }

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
            <h2 id="gallery-link-modal-title" className="text-lg font-bold">
              {generatedLink ? "Gallery link ready" : "Share private gallery"}
            </h2>
            <p className="mt-0.5 text-sm text-[#687076]">
              {event.client} · {event.title}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close gallery link modal"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#687076] hover:bg-[#FAF9F6]"
          >
            <X size={18} />
          </button>
        </div>

        {generatedLink ? (
          <div className="mt-5 space-y-4">
            {statusMessage && (
              <p className="rounded-lg border border-[#3D8B7D]/30 bg-[#3D8B7D]/10 px-3 py-2 text-xs font-medium text-[#2A5C55]">
                {statusMessage}
              </p>
            )}

            <div>
              <label
                htmlFor="generated-link-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
              >
                Private client link
              </label>
              <input
                id="generated-link-input"
                readOnly
                value={generatedLink}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg border border-[#E6E4DF] bg-[#FAF9F6] px-3 py-2 text-sm text-[#1E2022] outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#2A5C55] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#224A44]"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? "Copied" : "Copy link"}
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Hi ${event.client}, please select up to ${event.limit} photos for your ${event.title} album here: ${generatedLink}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#1ebe5d]"
              >
                <MessageCircle size={15} />
                WhatsApp
              </a>

              <a
                href={generatedLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
              >
                <ArrowUpRight size={15} />
                Open
              </a>
            </div>

            <div className="border-t border-[#E6E4DF] pt-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onGenerate(event, password, expiryDays, true)}
                className="text-xs font-medium text-[#687076] underline-offset-2 hover:text-[#1E2022] hover:underline disabled:opacity-50"
              >
                {busy ? "Regenerating..." : "Regenerate new link (replaces old link)"}
              </button>
            </div>
          </div>
        ) : (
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
                className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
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
                className="w-full rounded-lg border border-[#E6E4DF] bg-white px-3 py-2 text-sm outline-none focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
              >
                <option value="7">7 days</option>
                <option value="14">14 days</option>
                <option value="30">30 days</option>
                <option value="">No expiry</option>
              </select>
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {errorMessage}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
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
        )}
      </section>
    </div>
  );
}
