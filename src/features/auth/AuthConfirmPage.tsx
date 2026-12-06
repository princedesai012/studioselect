import { useEffect, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { Camera, CheckCircle2, XCircle } from "lucide-react";
import { supabase } from "../../lib/supabase";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

// Deduplicate one-time token verification across React StrictMode remounts.
const verificationCache = new Map<
  string,
  Promise<{ ok: boolean; error?: string }>
>();

function verifyTokenOnce(
  tokenHash: string,
  type: EmailOtpType
): Promise<{ ok: boolean; error?: string }> {
  const cacheKey = `${type}:${tokenHash}`;
  const existing = verificationCache.get(cacheKey);
  if (existing) return existing;

  const promise = supabase.auth
    .verifyOtp({ token_hash: tokenHash, type })
    .then(({ error }) =>
      error ? { ok: false, error: error.message } : { ok: true }
    )
    .catch((err: unknown) => ({
      ok: false,
      error:
        err instanceof Error ? err.message : "Email verification failed.",
    }));

  verificationCache.set(cacheKey, promise);
  return promise;
}

export default function AuthConfirmPage() {
  const params = new URLSearchParams(window.location.search);
  const tokenHash = params.get("token_hash")?.trim() ?? "";
  const rawType = params.get("type")?.trim() ?? "signup";
  const otpType = ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)
    ? (rawType as EmailOtpType)
    : null;

  const hasValidParams = Boolean(tokenHash && otpType);
  const [status, setStatus] = useState<"verifying" | "success" | "error">(
    hasValidParams ? "verifying" : "error"
  );
  const [errorMessage, setErrorMessage] = useState(
    hasValidParams
      ? ""
      : "This confirmation link is missing required verification details."
  );

  useEffect(() => {
    if (!tokenHash || !otpType) return;
    let active = true;

    void verifyTokenOnce(tokenHash, otpType).then((result) => {
      if (!active) return;
      if (result.ok) {
        setStatus("success");
      } else {
        setStatus("error");
        setErrorMessage(
          result.error || "Confirmation link is invalid or has expired."
        );
      }
    });

    return () => {
      active = false;
    };
  }, [tokenHash, otpType]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-6 text-[#1E2022]">
      <section className="animate-modal-in w-full max-w-md rounded-xl border border-[#E6E4DF] bg-white p-7 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[#2A5C55] text-white">
          <Camera size={20} />
        </div>

        {status === "verifying" && (
          <>
            <h1 className="mt-4 text-xl font-bold">Verifying your email</h1>
            <p className="mt-2 text-sm text-[#687076]">
              Please wait a moment while we confirm your StudioSelect account...
            </p>
          </>
        )}

        {status === "success" && (
          <>
            <div className="mx-auto mt-4 flex h-10 w-10 items-center justify-center rounded-full bg-[#3D8B7D]/15 text-[#2A5C55]">
              <CheckCircle2 size={22} />
            </div>
            <h1 className="mt-3 text-xl font-bold">Email confirmed</h1>
            <p className="mt-2 text-sm text-[#687076]">
              Your studio account is verified and ready to use.
            </p>
            <button
              type="button"
              onClick={() => window.location.assign("/")}
              className="mt-6 w-full rounded-lg bg-[#2A5C55] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#224A44]"
            >
              Open studio workspace
            </button>
          </>
        )}

        {status === "error" && (
          <>
            <div className="mx-auto mt-4 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
              <XCircle size={22} />
            </div>
            <h1 className="mt-3 text-xl font-bold">Confirmation failed</h1>
            <p role="alert" className="mt-2 text-sm text-red-700">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.assign("/")}
              className="mt-6 w-full rounded-lg border border-[#E6E4DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#1E2022] hover:bg-[#FAF9F6]"
            >
              Back to sign in
            </button>
          </>
        )}
      </section>
    </main>
  );
}
