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
    const action = body?.action === "submit" ? "submit" : "save";
    const photoIds: string[] = Array.isArray(body?.photo_ids)
      ? Array.from(
          new Set(
            body.photo_ids.filter((id: unknown): id is string => typeof id === "string")
          )
        )
      : [];

    if (!token) {
      return Response.json(
        { success: false, error: "Gallery token is required." },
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
        "id, selection_limit, status, selection_submitted_at, gallery_password_hash, gallery_expires_at"
      )
      .eq("gallery_token_hash", tokenHash)
      .maybeSingle();

    if (eventError || !event) {
      return Response.json(
        { success: false, error: "Invalid gallery link." },
        { status: 404, headers: corsHeaders }
      );
    }

    if (
      event.gallery_expires_at &&
      new Date(event.gallery_expires_at).getTime() < Date.now()
    ) {
      return Response.json(
        { success: false, error: "This gallery link has expired." },
        { status: 410, headers: corsHeaders }
      );
    }

    if (event.gallery_password_hash) {
      const attemptHash = password
        ? await sha256Hex(`${event.id}:${password}`)
        : "";
      if (attemptHash !== event.gallery_password_hash) {
        return Response.json(
          { success: false, error: "Gallery password is invalid." },
          { status: 403, headers: corsHeaders }
        );
      }
    }

    if (event.status === "submitted" || event.selection_submitted_at) {
      return Response.json(
        { success: false, error: "Final selection has already been submitted." },
        { status: 409, headers: corsHeaders }
      );
    }

    if (photoIds.length > event.selection_limit) {
      return Response.json(
        {
          success: false,
          error: `Selection exceeds the limit of ${event.selection_limit} photos.`,
        },
        { status: 400, headers: corsHeaders }
      );
    }

    if (photoIds.length > 0) {
      const [{ data: folderRows }, { data: chosenPhotos }] = await Promise.all([
        admin
          .from("event_folders")
          .select("id, name, selection_limit")
          .eq("event_id", event.id)
          .not("selection_limit", "is", null),
        admin
          .from("event_photos")
          .select("id, folder_id")
          .eq("event_id", event.id)
          .in("id", photoIds),
      ]);

      const limitedFolders = folderRows ?? [];
      if (limitedFolders.length > 0) {
        const countByFolder = new Map<string, number>();
        for (const p of chosenPhotos ?? []) {
          if (p.folder_id) {
            countByFolder.set(
              p.folder_id as string,
              (countByFolder.get(p.folder_id as string) ?? 0) + 1
            );
          }
        }
        for (const folder of limitedFolders) {
          const count = countByFolder.get(folder.id as string) ?? 0;
          if (
            typeof folder.selection_limit === "number" &&
            count > folder.selection_limit
          ) {
            return Response.json(
              {
                success: false,
                error: `${folder.name} allows a maximum of ${folder.selection_limit} selected photos.`,
              },
              { status: 400, headers: corsHeaders }
            );
          }
        }
      }
    }

    if (action === "submit" && photoIds.length === 0) {
      return Response.json(
        { success: false, error: "Select at least one photo before submitting." },
        { status: 400, headers: corsHeaders }
      );
    }

    const { error: deleteError } = await admin
      .from("selections")
      .delete()
      .eq("event_id", event.id);

    if (deleteError) {
      return Response.json(
        { success: false, error: deleteError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    if (photoIds.length > 0) {
      const { error: insertError } = await admin.from("selections").insert(
        photoIds.map((photoId) => ({
          event_id: event.id,
          photo_id: photoId,
        }))
      );

      if (insertError) {
        return Response.json(
          { success: false, error: insertError.message },
          { status: 500, headers: corsHeaders }
        );
      }
    }

    if (action === "submit") {
      const { error: submitError } = await admin
        .from("events")
        .update({
          status: "submitted",
          selection_submitted_at: new Date().toISOString(),
        })
        .eq("id", event.id);

      if (submitError) {
        return Response.json(
          { success: false, error: submitError.message },
          { status: 500, headers: corsHeaders }
        );
      }
    }

    return Response.json(
      {
        success: true,
        message:
          action === "submit"
            ? "Final selection submitted."
            : "Selection saved.",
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
