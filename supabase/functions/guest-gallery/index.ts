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

    if (!token) {
      return Response.json(
        { error: "Guest gallery token is required." },
        { status: 400, headers: corsHeaders }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceKey);

    const tokenHash = await sha256Hex(token);
    const { data: event, error: eventError } = await admin
      .from("events")
      .select(
        "id, event_name, event_date, guest_pin_hash, guest_expires_at"
      )
      .eq("guest_token_hash", tokenHash)
      .maybeSingle();

    if (eventError || !event) {
      return Response.json(
        { error: "Guest gallery link is invalid or unavailable." },
        { status: 404, headers: corsHeaders }
      );
    }

    if (
      event.guest_expires_at &&
      new Date(event.guest_expires_at).getTime() < Date.now()
    ) {
      return Response.json(
        { error: "This guest gallery link has expired." },
        { status: 410, headers: corsHeaders }
      );
    }

    if (event.guest_pin_hash) {
      if (!pin) {
        return Response.json(
          { requires_pin: true },
          { status: 200, headers: corsHeaders }
        );
      }
      const attemptHash = await sha256Hex(`${event.id}:guest:${pin}`);
      if (attemptHash !== event.guest_pin_hash) {
        return Response.json(
          { requires_pin: true, error: "Incorrect 6-digit access code." },
          { status: 200, headers: corsHeaders }
        );
      }
    }

    const [
      { data: selectionRows, error: selError },
      { data: manualGuestRows, error: manualError },
    ] = await Promise.all([
      admin
        .from("selections")
        .select("photo_id, selected_at")
        .eq("event_id", event.id)
        .order("selected_at", { ascending: true }),
      admin
        .from("event_photos")
        .select("id")
        .eq("event_id", event.id)
        .eq("is_guest_only", true)
        .order("created_at", { ascending: true }),
    ]);

    if (selError || manualError) {
      return Response.json(
        { error: "Could not load guest gallery photos." },
        { status: 500, headers: corsHeaders }
      );
    }

    const selectedIds = Array.from(
      new Set([
        ...(selectionRows ?? []).map((row) => row.photo_id as string),
        ...(manualGuestRows ?? []).map((row) => row.id as string),
      ])
    );
    if (selectedIds.length === 0) {
      return Response.json(
        {
          event: {
            id: event.id,
            event_name: event.event_name,
            event_date: event.event_date,
          },
          photos: [],
        },
        { status: 200, headers: corsHeaders }
      );
    }

    const [{ data: folderRows }, { data: photoRows, error: photosError }] =
      await Promise.all([
        admin
          .from("event_folders")
          .select("id, name, sort_order")
          .eq("event_id", event.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        admin
          .from("event_photos")
          .select("id, file_name, storage_path, size_bytes, folder_id")
          .eq("event_id", event.id)
          .in("id", selectedIds),
      ]);

    if (photosError) {
      return Response.json(
        { error: "Could not load photo files." },
        { status: 500, headers: corsHeaders }
      );
    }

    const photos = photoRows ?? [];
    const originalPaths = photos.map((p) => p.storage_path as string);
    const thumbPaths = originalPaths.map((p) => `thumbs/${p}`);

    const [{ data: originalSigned }, { data: thumbSigned }] = await Promise.all([
      admin.storage.from("event-photos").createSignedUrls(originalPaths, 60 * 60),
      admin.storage.from("event-photos").createSignedUrls(thumbPaths, 60 * 60),
    ]);

    const downloadUrlByPath = new Map<string, string>();
    for (const item of originalSigned ?? []) {
      if (item.path && item.signedUrl) {
        downloadUrlByPath.set(item.path, item.signedUrl);
      }
    }

    const thumbUrlByPath = new Map<string, string>();
    for (let i = 0; i < originalPaths.length; i += 1) {
      const thumbUrl = thumbSigned?.[i]?.signedUrl;
      const originalPath = originalPaths[i];
      if (thumbUrl) {
        thumbUrlByPath.set(originalPath, thumbUrl);
      } else {
        const origUrl = downloadUrlByPath.get(originalPath);
        if (origUrl) thumbUrlByPath.set(originalPath, origUrl);
      }
    }

    const photoById = new Map(photos.map((p) => [p.id as string, p]));
    const orderedPhotos = selectedIds
      .map((id) => photoById.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => ({
        id: p.id,
        file_name: p.file_name,
        folder_id: p.folder_id ?? null,
        size_bytes: p.size_bytes,
        thumb_url: thumbUrlByPath.get(p.storage_path as string) ?? "",
        download_url: downloadUrlByPath.get(p.storage_path as string) ?? "",
      }));

    return Response.json(
      {
        event: {
          id: event.id,
          event_name: event.event_name,
          event_date: event.event_date,
        },
        folders: folderRows ?? [],
        photos: orderedPhotos,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Internal error" },
      { status: 500, headers: corsHeaders }
    );
  }
});
