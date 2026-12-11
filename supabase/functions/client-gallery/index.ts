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
    const password =
      typeof body?.password === "string" ? body.password.trim() : "";

    if (!token) {
      return Response.json(
        { error: "Gallery token is required." },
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
        "id, event_name, event_date, selection_limit, status, selection_submitted_at, gallery_password_hash, gallery_expires_at"
      )
      .eq("gallery_token_hash", tokenHash)
      .maybeSingle();

    if (eventError || !event) {
      return Response.json(
        { error: "Gallery link is invalid or unavailable." },
        { status: 404, headers: corsHeaders }
      );
    }

    if (
      event.gallery_expires_at &&
      new Date(event.gallery_expires_at).getTime() < Date.now()
    ) {
      return Response.json(
        { error: "This gallery link has expired. Ask your studio for a new link." },
        { status: 410, headers: corsHeaders }
      );
    }

    if (event.gallery_password_hash) {
      if (!password) {
        return Response.json(
          { requires_password: true },
          { status: 200, headers: corsHeaders }
        );
      }
      const attemptHash = await sha256Hex(`${event.id}:${password}`);
      if (attemptHash !== event.gallery_password_hash) {
        return Response.json(
          { requires_password: true, error: "Incorrect gallery password." },
          { status: 200, headers: corsHeaders }
        );
      }
    }

    const [{ data: folderRows }, { data: photoRows, error: photosError }] =
      await Promise.all([
        admin
          .from("event_folders")
          .select("id, name, sort_order, selection_limit")
          .eq("event_id", event.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        admin
          .from("event_photos")
          .select("id, file_name, storage_path, folder_id")
          .eq("event_id", event.id)
          .eq("is_guest_only", false)
          .order("created_at", { ascending: true }),
      ]);

    if (photosError) {
      return Response.json(
        { error: "Could not load gallery photos." },
        { status: 500, headers: corsHeaders }
      );
    }

    const photos = photoRows ?? [];
    const signedUrlByPath = new Map<string, string>();

    if (photos.length > 0) {
      const originalPaths = photos.map((p) => p.storage_path as string);
      const thumbPaths = originalPaths.map((p) => `thumbs/${p}`);
      const { data: thumbUrls } = await admin.storage
        .from("event-photos")
        .createSignedUrls(thumbPaths, 60 * 60);

      const missingOriginals: string[] = [];
      for (let i = 0; i < originalPaths.length; i += 1) {
        const url = thumbUrls?.[i]?.signedUrl;
        if (url) {
          signedUrlByPath.set(originalPaths[i], url);
        } else {
          missingOriginals.push(originalPaths[i]);
        }
      }

      if (missingOriginals.length > 0) {
        const { data: originalUrls } = await admin.storage
          .from("event-photos")
          .createSignedUrls(missingOriginals, 60 * 60);
        for (const item of originalUrls ?? []) {
          if (item.path && item.signedUrl) {
            signedUrlByPath.set(item.path, item.signedUrl);
          }
        }
      }
    }

    const { data: selectionRows } = await admin
      .from("selections")
      .select("photo_id")
      .eq("event_id", event.id);

    return Response.json(
      {
        event: {
          id: event.id,
          event_name: event.event_name,
          event_date: event.event_date,
          selection_limit: event.selection_limit,
          status: event.status,
          selection_submitted_at: event.selection_submitted_at,
        },
        folders: (folderRows ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          sort_order: f.sort_order,
          selection_limit: f.selection_limit,
        })),
        photos: photos.map((p) => ({
          id: p.id,
          file_name: p.file_name,
          folder_id: p.folder_id ?? null,
          url: signedUrlByPath.get(p.storage_path as string) ?? "",
        })),
        selected_photo_ids: (selectionRows ?? []).map((s) => s.photo_id),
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
