import { NextResponse } from "next/server";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
  isAdminSupabaseConfigured,
} from "@/lib/supabase/server";
import { hashPin } from "@/lib/security";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase admin config missing" },
      { status: 503 }
    );
  }

  const { data: event, error } = await admin
    .from("events")
    .select(
      "id, slug, title, venue, event_date, pin_hash, match_threshold, live_mode, allow_zip, expires_at, created_at"
    )
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const { count: photoCount } = await admin
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("event_id", event.id);

  const isExpired = new Date(event.expires_at).getTime() < Date.now();

  return NextResponse.json({
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      venue: event.venue,
      event_date: event.event_date,
      has_pin: Boolean(event.pin_hash),
      match_threshold: event.match_threshold,
      live_mode: event.live_mode,
      allow_zip: event.allow_zip,
      expires_at: event.expires_at,
      expired: isExpired,
      photo_count: photoCount || 0,
    },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const updates: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim()) {
    updates.title = body.title.trim();
  }
  if (typeof body.match_threshold === "number") {
    updates.match_threshold = body.match_threshold;
  }
  if (typeof body.live_mode === "boolean") {
    updates.live_mode = body.live_mode;
  }
  if (typeof body.allow_zip === "boolean") {
    updates.allow_zip = body.allow_zip;
  }
  if (body.pin !== undefined) {
    updates.pin_hash = body.pin ? hashPin(String(body.pin)) : null;
  }

  const { data, error } = await supabase
    .from("events")
    .update(updates)
    .eq("slug", slug)
    .eq("photographer_id", user.id)
    .select(
      "id, photographer_id, slug, title, venue, event_date, pin_hash, match_threshold, live_mode, allow_zip, expires_at, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    event: {
      ...data,
      has_pin: Boolean(data.pin_hash),
      pin_hash: undefined,
    },
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: event } = await supabase
    .from("events")
    .select("id")
    .eq("slug", slug)
    .eq("photographer_id", user.id)
    .maybeSingle();

  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const storageClient = isAdminSupabaseConfigured()
    ? createAdminSupabaseClient()!
    : supabase;

  const { data: photos } = await storageClient
    .from("photos")
    .select("storage_path_hd, storage_path_thumb")
    .eq("event_id", event.id);

  const pathsToDelete: string[] = [];
  for (const p of photos || []) {
    if (p.storage_path_hd) pathsToDelete.push(p.storage_path_hd);
    if (p.storage_path_thumb) pathsToDelete.push(p.storage_path_thumb);
  }

  if (pathsToDelete.length > 0) {
    for (let i = 0; i < pathsToDelete.length; i += 100) {
      await storageClient.storage
        .from("event-photos")
        .remove(pathsToDelete.slice(i, i + 100));
    }
  }

  const { error } = await supabase
    .from("events")
    .delete()
    .eq("id", event.id)
    .eq("photographer_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true, purgedFiles: pathsToDelete.length });
}
