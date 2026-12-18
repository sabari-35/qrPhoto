import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(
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

  const { data: event } = await supabase
    .from("events")
    .select("id")
    .eq("slug", slug)
    .eq("photographer_id", user.id)
    .maybeSingle();

  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const body = await request.json();
  const storagePathHd = String(body.storagePathHd || "");
  const storagePathThumb = String(body.storagePathThumb || "");
  const faces = Array.isArray(body.faces) ? body.faces : [];

  if (!storagePathHd || !storagePathThumb) {
    return NextResponse.json(
      { error: "Storage paths are required" },
      { status: 400 }
    );
  }

  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .insert({
      event_id: event.id,
      storage_path_hd: storagePathHd,
      storage_path_thumb: storagePathThumb,
      original_name: body.originalName ? String(body.originalName) : null,
      width: Number(body.width) || null,
      height: Number(body.height) || null,
      size_bytes: Number(body.sizeBytes) || 0,
      faces_count: faces.length,
    })
    .select("id")
    .single();

  if (photoError || !photo) {
    return NextResponse.json(
      { error: photoError?.message || "Failed to save photo" },
      { status: 400 }
    );
  }

  const validFaces = faces.filter(
    (f: { embedding?: unknown }) =>
      Array.isArray(f.embedding) &&
      f.embedding.length === 128 &&
      f.embedding.every((n) => typeof n === "number" && Number.isFinite(n))
  );

  if (validFaces.length > 0) {
    const faceRows = validFaces.map(
      (f: { embedding: number[]; detScore?: number; bbox?: unknown }) => ({
        photo_id: photo.id,
        event_id: event.id,
        embedding: `[${f.embedding.join(",")}]`,
        det_score: typeof f.detScore === "number" ? f.detScore : 0.9,
        bbox: f.bbox || null,
      })
    );

    const { error: facesError } = await supabase
      .from("photo_faces")
      .insert(faceRows);

    if (facesError) {
      return NextResponse.json({ error: facesError.message }, { status: 400 });
    }
  }

  return NextResponse.json(
    { photoId: photo.id, indexedFaces: validFaces.length },
    { status: 201 }
  );
}
