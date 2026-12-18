import { NextResponse } from "next/server";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
  isAdminSupabaseConfigured,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { hashPin, slugifyEventTitle } from "@/lib/security";
import { MATCH_THRESHOLDS, type MatchPreset } from "@/lib/types";

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { mode: "demo", error: "Supabase is not configured" },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Auth unavailable" }, { status: 500 });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: events, error } = await supabase
    .from("events")
    .select(
      "id, photographer_id, slug, title, venue, event_date, pin_hash, match_threshold, live_mode, allow_zip, expires_at, created_at"
    )
    .eq("photographer_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const admin = isAdminSupabaseConfigured()
    ? createAdminSupabaseClient()
    : supabase;

  const eventIds = (events || []).map((e) => e.id);
  const statsMap = new Map<
    string,
    { photo_count: number; face_count: number; guest_count: number; storage_bytes: number }
  >();

  if (admin && eventIds.length > 0) {
    const [{ data: photosData }, { data: guestsData }] = await Promise.all([
      admin
        .from("photos")
        .select("event_id, size_bytes, faces_count")
        .in("event_id", eventIds),
      admin.from("guest_passes").select("event_id").in("event_id", eventIds),
    ]);

    for (const p of photosData || []) {
      const curr = statsMap.get(p.event_id) || {
        photo_count: 0,
        face_count: 0,
        guest_count: 0,
        storage_bytes: 0,
      };
      curr.photo_count += 1;
      curr.face_count += p.faces_count || 0;
      curr.storage_bytes += p.size_bytes || 0;
      statsMap.set(p.event_id, curr);
    }

    for (const g of guestsData || []) {
      const curr = statsMap.get(g.event_id) || {
        photo_count: 0,
        face_count: 0,
        guest_count: 0,
        storage_bytes: 0,
      };
      curr.guest_count += 1;
      statsMap.set(g.event_id, curr);
    }
  }

  const formatted = (events || []).map((e) => {
    const stats = statsMap.get(e.id) || {
      photo_count: 0,
      face_count: 0,
      guest_count: 0,
      storage_bytes: 0,
    };
    return {
      id: e.id,
      photographer_id: e.photographer_id,
      slug: e.slug,
      title: e.title,
      venue: e.venue,
      event_date: e.event_date,
      has_pin: Boolean(e.pin_hash),
      match_threshold: e.match_threshold,
      live_mode: e.live_mode,
      allow_zip: e.allow_zip,
      expires_at: e.expires_at,
      created_at: e.created_at,
      ...stats,
    };
  });

  return NextResponse.json({ events: formatted });
}

export async function POST(request: Request) {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured" },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Auth unavailable" }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const title = String(body.title || "").trim();
  if (!title) {
    return NextResponse.json(
      { error: "Event title is required" },
      { status: 400 }
    );
  }

  const rawSlug = body.slug
    ? String(body.slug)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
    : "";
  const slug = rawSlug || slugifyEventTitle(title);

  const preset = (body.preset as MatchPreset) || "balanced";
  const matchThreshold =
    typeof body.match_threshold === "number"
      ? body.match_threshold
      : MATCH_THRESHOLDS[preset] || MATCH_THRESHOLDS.balanced;

  const pin = body.pin ? String(body.pin).trim() : "";
  const retentionDays = Math.min(Math.max(Number(body.retentionDays) || 30, 1), 365);
  const expiresAt = new Date(
    Date.now() + retentionDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await supabase
    .from("events")
    .insert({
      photographer_id: user.id,
      slug,
      title,
      venue: body.venue ? String(body.venue).trim() : null,
      event_date: body.eventDate || null,
      pin_hash: pin ? hashPin(pin) : null,
      match_threshold: matchThreshold,
      live_mode: body.liveMode !== false,
      allow_zip: body.allowZip !== false,
      expires_at: expiresAt,
    })
    .select(
      "id, photographer_id, slug, title, venue, event_date, pin_hash, match_threshold, live_mode, allow_zip, expires_at, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    {
      event: {
        ...data,
        has_pin: Boolean(data.pin_hash),
        pin_hash: undefined,
        photo_count: 0,
        face_count: 0,
        guest_count: 0,
        storage_bytes: 0,
      },
    },
    { status: 201 }
  );
}
