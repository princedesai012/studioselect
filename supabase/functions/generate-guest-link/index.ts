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

function generateSixDigitPin(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 100000 + (arr[0] % 900000);
  return String(num);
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
    const expiresInDays =
      typeof body?.expires_in_days === "number" &&
      Number.isInteger(body.expires_in_days) &&
      body.expires_in_days > 0
        ? body.expires_in_days
        : null;

    if (!eventId) {
      return Response.json(
        { success: false, error: "event_id is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: eventRow, error: eventError } = await admin
      .from("events")
      .select("id, studio:studios!inner(owner_user_id)")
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

    const { count: selectedCount, error: countError } = await admin
      .from("selections")
      .select("id", { count: "exact", head: true })
      .eq("event_id", eventId);

    if (countError) {
      return Response.json(
        { success: false, error: countError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    if (!selectedCount || selectedCount === 0) {
      return Response.json(
        {
          success: false,
          error: "At least 1 selected photo is required to create a guest link.",
        },
        { status: 400, headers: corsHeaders }
      );
    }

    const token = generateToken();
    const pin = generateSixDigitPin();
    const tokenHash = await sha256Hex(token);
    const pinHash = await sha256Hex(`${eventId}:guest:${pin}`);
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString()
      : null;

    const { error: updateError } = await admin
      .from("events")
      .update({
        guest_token_hash: tokenHash,
        guest_pin_hash: pinHash,
        guest_expires_at: expiresAt,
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
        pin,
        selected_count: selectedCount,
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
