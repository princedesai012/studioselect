import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return Response.json(
        { success: false, error: "Unauthorized" },
        { status: 401, headers: corsHeaders }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return Response.json(
        { success: false, error: "Unauthorized" },
        { status: 401, headers: corsHeaders }
      );
    }

    const body = await req.json();
    const eventId = typeof body?.event_id === "string" ? body.event_id : "";
    const password =
      typeof body?.password === "string" ? body.password.trim() : "";
    const expiresInDays =
      typeof body?.expires_in_days === "number" &&
      Number.isInteger(body.expires_in_days) &&
      body.expires_in_days > 0
        ? body.expires_in_days
        : null;
    const regenerate = body?.regenerate === true;

    if (!eventId) {
      return Response.json(
        { success: false, error: "event_id is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: eventRow, error: eventError } = await admin
      .from("events")
      .select(
        "id, status, gallery_token, gallery_token_hash, gallery_password_hash, gallery_expires_at, studio:studios!inner(owner_user_id)"
      )
      .eq("id", eventId)
      .single();

    const studio = Array.isArray(eventRow?.studio)
      ? eventRow.studio[0]
      : eventRow?.studio;

    if (eventError || !eventRow || studio?.owner_user_id !== user.id) {
      return Response.json(
        { success: false, error: "Event not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    const existingToken =
      typeof eventRow.gallery_token === "string" && eventRow.gallery_token
        ? eventRow.gallery_token
        : null;
    const reused = Boolean(existingToken && !regenerate);
    const token = reused ? existingToken! : generateToken();
    const tokenHash = reused && eventRow.gallery_token_hash
      ? eventRow.gallery_token_hash
      : await sha256Hex(token);
    const passwordHash = password
      ? await sha256Hex(`${eventId}:${password}`)
      : reused
        ? eventRow.gallery_password_hash ?? null
        : null;
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString()
      : reused
        ? eventRow.gallery_expires_at ?? null
        : null;

    const { error: updateError } = await admin
      .from("events")
      .update({
        gallery_token: token,
        gallery_token_hash: tokenHash,
        gallery_password_hash: passwordHash,
        gallery_expires_at: expiresAt,
        status: eventRow.status === "draft" ? "published" : eventRow.status,
      })
      .eq("id", eventId);

    if (updateError) {
      return Response.json(
        { success: false, error: updateError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    return Response.json(
      {
        success: true,
        token,
        reused,
        password_protected: Boolean(passwordHash),
        expires_at: expiresAt,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    return Response.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Internal error",
      },
      { status: 500, headers: corsHeaders }
    );
  }
});
