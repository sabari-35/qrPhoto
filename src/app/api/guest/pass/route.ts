import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { verifyPassToken } from "@/lib/security";
import { signMatchedPhotos } from "@/app/api/guest/match/route";

export async function GET(request: Request) {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase service role key is missing" },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  const code = searchParams.get("code");

  let passQuery = admin
    .from("guest_passes")
    .select("id, event_id, pass_code, guest_name, guest_embedding, excluded_photo_ids");

  if (token) {
    const verified = verifyPassToken(token);
    if (!verified) {
      return NextResponse.json({ error: "Invalid pass token" }, { status: 401 });
    }
    passQuery = passQuery.eq("id", verified.passId);
  } else if (code) {
    passQuery = passQuery.eq("pass_code", code.trim().toUpperCase());
  } else {
    return NextResponse.json(
      { error: "Pass token or pass code required" },
      { status: 400 }
    );
  }

  const { data: pass, error: passError } = await passQuery.maybeSingle();
  if (passError || !pass) {
    return NextResponse.json({ error: "Guest pass not found" }, { status: 404 });
  }

  const { data: event } = await admin
    .from("events")
    .select(
      "id, slug, title, venue, event_date, match_threshold, live_mode, allow_zip, expires_at"
    )
    .eq("id", pass.event_id)
    .maybeSingle();

  if (!event || new Date(event.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { error: "Event not found or expired" },
      { status: 410 }
    );
  }

  const { data: matches, error: rpcError } = await admin.rpc(
    "match_event_faces",
    {
      p_event_id: event.id,
      p_query_embedding: pass.guest_embedding,
      p_max_distance: event.match_threshold,
      p_excluded_ids: pass.excluded_photo_ids || [],
    }
  );

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 500 });
  }

  const photos = await signMatchedPhotos(admin, matches || []);

  return NextResponse.json({
    passCode: pass.pass_code,
    guestName: pass.guest_name,
    event,
    photos,
  });
}

export async function POST(request: Request) {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const body = await request.json();
  const token = String(body.token || "");
  const photoId = String(body.photoId || "");

  const verified = verifyPassToken(token);
  if (!verified || !photoId) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { data: pass } = await admin
    .from("guest_passes")
    .select("id, excluded_photo_ids")
    .eq("id", verified.passId)
    .maybeSingle();

  if (!pass) {
    return NextResponse.json({ error: "Pass not found" }, { status: 404 });
  }

  const currentExcluded: string[] = Array.isArray(pass.excluded_photo_ids)
    ? pass.excluded_photo_ids
    : [];
  if (!currentExcluded.includes(photoId)) {
    currentExcluded.push(photoId);
  }

  const { error } = await admin
    .from("guest_passes")
    .update({ excluded_photo_ids: currentExcluded })
    .eq("id", pass.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, excludedCount: currentExcluded.length });
}
