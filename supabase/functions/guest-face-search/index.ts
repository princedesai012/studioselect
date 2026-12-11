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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
    const rawEmbedding = body?.embedding;

    if (!token) {
      return Response.json(
        { success: false, error: "Guest gallery token is required." },
        { status: 400, headers: corsHeaders }
      );
    }

    if (
      !Array.isArray(rawEmbedding) ||
      rawEmbedding.length !== 128 ||
      !rawEmbedding.every((n) => typeof n === "number" && Number.isFinite(n))
    ) {
      return Response.json(
        { success: false, error: "Valid 128-d face embedding is required." },
        { status: 400, headers: corsHeaders }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceKey);

    const tokenHash = await sha256Hex(token);
    const { data: event, error: eventError } = await admin
      .from("events")
      .select("id, guest_pin_hash, guest_expires_at")
      .eq("guest_token_hash", tokenHash)
      .maybeSingle();

    if (eventError || !event) {
      return Response.json(
        { success: false, error: "Guest gallery link is invalid." },
        { status: 404, headers: corsHeaders }
      );
    }

    if (
      event.guest_expires_at &&
      new Date(event.guest_expires_at).getTime() < Date.now()
    ) {
      return Response.json(
        { success: false, error: "This guest gallery link has expired." },
        { status: 410, headers: corsHeaders }
      );
    }

    if (event.guest_pin_hash) {
      const attemptHash = pin
        ? await sha256Hex(`${event.id}:guest:${pin}`)
        : "";
      if (attemptHash !== event.guest_pin_hash) {
        return Response.json(
          { success: false, error: "Invalid 6-digit access code." },
          { status: 403, headers: corsHeaders }
        );
      }
    }

    const { count: indexedFacesCount } = await admin
      .from("photo_faces")
      .select("id", { count: "exact", head: true })
      .eq("event_id", event.id);

    const vectorString = `[${rawEmbedding.map((n: number) => n.toFixed(6)).join(",")}]`;
    const { data: matchedRows, error: matchError } = await admin.rpc(
      "match_event_faces",
      {
        p_event_id: event.id,
        p_query_embedding: vectorString,
        p_max_distance: 0.68,
        p_match_count: 500,
      }
    );

    if (matchError) {
      return Response.json(
        { success: false, error: matchError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    const [
      { data: selectionRows, error: selError },
      { data: manualGuestRows, error: manualError },
    ] = await Promise.all([
      admin
        .from("selections")
        .select("photo_id")
        .eq("event_id", event.id),
      admin
        .from("event_photos")
        .select("id")
        .eq("event_id", event.id)
        .eq("is_guest_only", true),
    ]);

    if (selError || manualError) {
      return Response.json(
        { success: false, error: (selError ?? manualError)!.message },
        { status: 500, headers: corsHeaders }
      );
    }

    const allowedIds = new Set([
      ...(selectionRows ?? []).map((row) => row.photo_id as string),
      ...(manualGuestRows ?? []).map((row) => row.id as string),
    ]);
    const matchedPhotoIds = (matchedRows ?? [])
      .map((row: { photo_id: string }) => row.photo_id)
      .filter((id: string) => allowedIds.has(id));

    return Response.json(
      {
        success: true,
        photo_ids: matchedPhotoIds,
        indexed_faces: indexedFacesCount ?? 0,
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
