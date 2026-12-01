
import { useState } from "react";
import { Camera } from "lucide-react";
import { supabase } from "../../lib/supabase";

export default function AuthPanel() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [studioName, setStudioName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    setMessage("");
    setBusy(true);

    try {
      if (mode === "signup") {
        if (!studioName.trim()) {
          setMessage("Please enter your studio name.");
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
            ? "Account created. You can continue to your workspace."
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
    <main className="flex min-h-screen items-center justify-center bg-zinc-100 p-4">
      <section className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-white">
            <Camera size={23} />
          </div>
          <div>
            <h1 className="text-xl font-bold">StudioSelect</h1>
            <p className="text-sm text-zinc-500">
              Photography workspace
            </p>
          </div>
        </div>

        <h2 className="mt-8 text-2xl font-bold">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h2>

        <p className="mt-2 text-sm text-zinc-500">
          {mode === "login"
            ? "Sign in to manage your photography studio."
            : "Set up your studio and organize client selections."}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === "signup" && (
            <div>
              <label htmlFor="studioName" className="mb-1 block text-sm font-medium">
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
                className="w-full rounded-xl border border-zinc-300 px-3 py-3 outline-none focus:border-zinc-600"
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium">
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
              placeholder="you@example.com"
              className="w-full rounded-xl border border-zinc-300 px-3 py-3 outline-none focus:border-zinc-600"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium">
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
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="At least 8 characters"
              className="w-full rounded-xl border border-zinc-300 px-3 py-3 outline-none focus:border-zinc-600"
            />
          </div>

          {message && (
            <p role="status" aria-live="polite" className="rounded-lg bg-zinc-100 p-3 text-sm text-zinc-700">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-zinc-900 px-4 py-3 font-semibold text-white disabled:opacity-50"
          >
            {busy
              ? "Please wait..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-zinc-500">
          {mode === "login"
            ? "New to StudioSelect? "
            : "Already have an account? "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setMessage("");
            }}
            className="font-semibold text-zinc-900 underline"
          >
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
    </main>
  );
}
