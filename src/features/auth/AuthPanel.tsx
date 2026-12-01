import { useState } from "react";
import {
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  Images,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { supabase } from "../../lib/supabase";

const highlights = [
  {
    icon: Images,
    title: "Fast mobile-first galleries",
    detail:
      "Optimized thumbnails load smoothly on 4G so clients can browse hundreds of wedding photos without lag.",
  },
  {
    icon: MessageCircle,
    title: "1-click WhatsApp sharing",
    detail:
      "Send a private gallery link with optional password and expiry. Clients select photos with zero login.",
  },
  {
    icon: FileSpreadsheet,
    title: "Editor-ready filename exports",
    detail:
      "Download exact original filenames as CSV or copy them in one click—no more screenshots or typos.",
  },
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
            data: {
              studio_name: studioName.trim(),
            },
          },
        });

        if (error) throw error;

        setMessage(
          data.session
            ? "Account created. Redirecting to your studio workspace..."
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
    <main className="grid min-h-screen bg-[#faf8ff] lg:grid-cols-[1.15fr_1fr]">
      {/* LEFT BRAND / VALUE PROP PANEL */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#1a0f2e] p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-violet-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-fuchsia-500/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-600 text-white shadow-lg shadow-violet-600/35">
            <Camera size={22} />
          </div>
          <div>
            <p className="font-serif text-xl font-bold tracking-tight">StudioSelect</p>
            <p className="text-xs text-purple-200/70">
              Album selection &amp; client proofing
            </p>
          </div>
        </div>

        <div className="relative my-auto max-w-xl py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-200">
            <Sparkles size={13} />
            Built for Indian photography studios &amp; labs
          </span>

          <h1 className="mt-5 font-serif text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
            Turn chaotic WhatsApp photo approvals into a 5-minute workflow.
          </h1>

          <p className="mt-4 text-base leading-7 text-purple-200/75">
            Upload event photos, set album selection limits, share a private
            gallery link, and export exact filenames for your editing team.
          </p>

          <div className="mt-10 space-y-5">
            {highlights.map(({ icon: Icon, title, detail }) => (
              <div key={title} className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/20 bg-white/5 text-violet-300">
                  <Icon size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">{title}</h2>
                  <p className="mt-1 text-sm leading-6 text-purple-200/70">
                    {detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-purple-200/70">
          <CheckCircle2 size={14} className="text-emerald-400" />
          <span>Private storage · Expiring links · No client app required</span>
        </div>
      </section>

      {/* RIGHT AUTH FORM PANEL */}
      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-purple-100 bg-white p-7 shadow-xl shadow-violet-950/5 sm:p-9">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white">
              <Camera size={20} />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-900">StudioSelect</p>
              <p className="text-xs text-slate-500">Photography workspace</p>
            </div>
          </div>

          <div className="mt-6 flex rounded-xl bg-purple-50/80 p-1 lg:mt-0">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setMessage("");
                setIsError(false);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-violet-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setMessage("");
                setIsError(false);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === "signup"
                  ? "bg-white text-violet-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Create studio
            </button>
          </div>

          <h2 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
            {mode === "login" ? "Welcome back" : "Set up your studio"}
          </h2>

          <p className="mt-1.5 text-sm text-slate-500">
            {mode === "login"
              ? "Sign in to manage your events and client album selections."
              : "Create your workspace in seconds and launch your first gallery."}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="studioName"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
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
                  placeholder="e.g. Shree Photography"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-violet-600 focus:ring-2 focus:ring-violet-600/15"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Email address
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
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-violet-600 focus:ring-2 focus:ring-violet-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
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
                placeholder="At least 8 characters"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-violet-600 focus:ring-2 focus:ring-violet-600/15"
              />
            </div>

            {message && (
              <p
                role={isError ? "alert" : "status"}
                aria-live="polite"
                className={`rounded-xl px-3.5 py-2.5 text-sm ${
                  isError
                    ? "border border-red-200 bg-red-50 text-red-700"
                    : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-violet-600/25 transition hover:bg-violet-700 disabled:opacity-50"
            >
              {busy
                ? "Please wait..."
                : mode === "login"
                  ? "Sign in to workspace"
                  : "Create studio account"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
