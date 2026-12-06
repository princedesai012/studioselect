import { useState } from "react";
import { Camera, Check } from "lucide-react";
import { supabase } from "../../lib/supabase";

const capabilities = [
  "Private, mobile-ready client galleries with no client login required",
  "Enforced album selection limits with draft saving and final lock",
  "One-click CSV and filename list exports for your editing team",
];

export default function AuthPanel() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [studioName, setStudioName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    setIsError(false);
    setBusy(true);

    try {
      if (mode === "signup") {
        if (!studioName.trim()) {
          setMessage("Please enter your studio name.");
          setIsError(true);
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/confirm`,
            data: {
              studio_name: studioName.trim(),
            },
          },
        });

        if (error) throw error;

        setMessage(
          data.session
            ? "Account created. Opening your workspace..."
            : "Account created. Check your email for a confirmation link."
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;
      }
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "Authentication failed. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-[#FAF9F6] text-[#1E2022] lg:grid-cols-2">
      {/* LEFT PRODUCT OVERVIEW */}
      <section className="hidden flex-col justify-between border-r border-[#E6E4DF] bg-white p-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
            <Camera size={18} />
          </div>
          <span className="text-base font-bold tracking-tight text-[#1E2022]">
            StudioSelect
          </span>
        </div>

        <div className="max-w-md">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2A5C55]">
            Client Proofing &amp; Album Selection
          </p>
          <h1 className="mt-3 text-3xl font-bold leading-snug tracking-tight text-[#1E2022]">
            Organized photo selection for photography studios.
          </h1>
          <p className="mt-3 text-sm leading-6 text-[#687076]">
            Replace WhatsApp screenshots and spreadsheets with structured
            private galleries, selection limits, and clean filename exports.
          </p>

          <ul className="mt-8 space-y-3.5">
            {capabilities.map((item) => (
              <li
                key={item}
                className="flex items-start gap-3 text-sm text-[#1E2022]"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2A5C55]/10 text-[#2A5C55]">
                  <Check size={13} strokeWidth={2.5} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-[#687076]">
          StudioSelect · Built for wedding &amp; event studios
        </p>
      </section>

      {/* RIGHT AUTH FORM */}
      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm rounded-xl border border-[#E6E4DF] bg-white p-7 sm:p-8">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
              <Camera size={17} />
            </div>
            <span className="text-base font-bold text-[#1E2022]">
              StudioSelect
            </span>
          </div>

          <h2 className="text-xl font-bold tracking-tight text-[#1E2022]">
            {mode === "login" ? "Sign in to your studio" : "Create your studio"}
          </h2>
          <p className="mt-1 text-sm text-[#687076]">
            {mode === "login"
              ? "Enter your credentials to access your workspace."
              : "Set up your studio account in under a minute."}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="studioName"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
                >
                  Studio name
                </label>
                <input
                  id="studioName"
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  required
                  maxLength={120}
                  autoComplete="organization"
                  placeholder="Shree Photography"
                  className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2 text-sm text-[#1E2022] outline-none transition focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={254}
                autoComplete="email"
                placeholder="you@studio.com"
                className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2 text-sm text-[#1E2022] outline-none transition focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#687076]"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                maxLength={128}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                placeholder="Minimum 8 characters"
                className="w-full rounded-lg border border-[#E6E4DF] px-3 py-2 text-sm text-[#1E2022] outline-none transition focus:border-[#2A5C55] focus:ring-2 focus:ring-[#2A5C55]/15"
              />
            </div>

            {message && (
              <p
                role={isError ? "alert" : "status"}
                aria-live="polite"
                className={`rounded-lg px-3 py-2 text-sm ${
                  isError
                    ? "border border-red-200 bg-red-50 text-red-700"
                    : "border border-[#3D8B7D]/30 bg-[#3D8B7D]/10 text-[#2A5C55]"
                }`}
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#2A5C55] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#224A44] disabled:opacity-50"
            >
              {busy
                ? "Please wait..."
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#687076]">
            {mode === "login" ? "New to StudioSelect? " : "Already registered? "}
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setMessage("");
                setIsError(false);
              }}
              className="font-semibold text-[#2A5C55] hover:underline"
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
