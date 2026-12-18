import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { generatePassCode, signPassToken, verifyPin } from "@/lib/security";
import type { MatchedPhoto } from "@/lib/types";

interface RpcMatchRow {
  photo_id: string;
  distance: number;
  storage_path_hd: string;
  storage_path_thumb: string;
  original_name: string | null;
  width: number | null;
  height: number | null;
  created_at: string;
}

export async function POST(request: Request) {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase service role key is missing" },
      { status: 503 }
    );
  }

  const body = await request.json();
  const slug = String(body.slug || "").trim();
  const pin = body.pin ? String(body.pin).trim() : "";
  const guestName = body.guestName ? String(body.guestName).trim() : null;
  const embedding = body.embedding;

  if (!slug) {
    return NextResponse.json({ error: "Event slug is required" }, { status: 400 });
  }

  if (
    !Array.isArray(embedding) ||
    embedding.length !== 128 ||
    !embedding.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return NextResponse.json(
      { error: "Valid 128-D face embedding is required" },
      { status: 400 }
    );
  }

  const { data: event, error: eventError } = await admin
    .from("events")
    .select(
      "id, slug, title, venue, event_date, pin_hash, match_threshold, live_mode, allow_zip, expires_at"
    )
    .eq("slug", slug)
    .maybeSingle();

  if (eventError || !event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  if (new Date(event.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { error: "This event gallery has expired" },
      { status: 410 }
    );
  }

  if (event.pin_hash && !verifyPin(pin, event.pin_hash)) {
    return NextResponse.json(
      { error: "Invalid event passcode", requiresPin: true },
      { status: 403 }
    );
  }

  const vectorLiteral = `[${embedding.join(",")}]`;

  const { data: matches, error: rpcError } = await admin.rpc(
    "match_event_faces",
    {
      p_event_id: event.id,
      p_query_embedding: vectorLiteral,
      p_max_distance: event.match_threshold,
      p_excluded_ids: [],
    }
  );

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 500 });
  }

  const passCode = generatePassCode();
  const { data: guestPass, error: passError } = await admin
    .from("guest_passes")
    .insert({
      event_id: event.id,
      pass_code: passCode,
      guest_name: guestName,
      guest_embedding: vectorLiteral,
    })
    .select("id, pass_code")
    .single();

  if (passError || !guestPass) {
    return NextResponse.json(
      { error: passError?.message || "Could not create guest pass" },
      { status: 500 }
    );
  }

  const passToken = signPassToken({
    passId: guestPass.id,
    eventId: event.id,
    slug: event.slug,
  });

  const rows = (matches || []) as RpcMatchRow[];
  const photos = await signMatchedPhotos(admin, rows);

  return NextResponse.json({
    passCode: guestPass.pass_code,
    passToken,
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      venue: event.venue,
      event_date: event.event_date,
      live_mode: event.live_mode,
      allow_zip: event.allow_zip,
      match_threshold: event.match_threshold,
    },
    photos,
  });
}

export async function signMatchedPhotos(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  rows: RpcMatchRow[]
): Promise<MatchedPhoto[]> {
  if (rows.length === 0) return [];

  const thumbPaths = rows.map((r) => r.storage_path_thumb);
  const hdPaths = rows.map((r) => r.storage_path_hd);

  const [{ data: thumbSigned }, { data: hdSigned }] = await Promise.all([
    admin.storage.from("event-photos").createSignedUrls(thumbPaths, 900),
    admin.storage.from("event-photos").createSignedUrls(hdPaths, 900),
  ]);

  return rows.map((row, idx) => {
    const thumbUrl = thumbSigned?.[idx]?.signedUrl || "";
    const hdUrl = hdSigned?.[idx]?.signedUrl || thumbUrl;
    const confidence = Math.max(
      0,
      Math.min(99, Math.round((1 - row.distance / 0.9) * 100))
    );
    return {
      photo_id: row.photo_id,
      distance: row.distance,
      confidence,
      thumb_url: thumbUrl,
      hd_url: hdUrl,
      original_name: row.original_name,
      width: row.width,
      height: row.height,
      created_at: row.created_at,
    };
  });
}
