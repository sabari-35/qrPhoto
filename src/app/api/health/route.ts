import { NextResponse } from "next/server";
import {
  createAdminSupabaseClient,
  isAdminSupabaseConfigured,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function GET() {
  const clientConfigured = isServerSupabaseConfigured();
  const adminConfigured = isAdminSupabaseConfigured();

  if (!clientConfigured || !adminConfigured) {
    return NextResponse.json({
      clientConfigured,
      adminConfigured,
      schemaReady: false,
      bucketReady: false,
      hasAdminUser: false,
      missing: ["Supabase environment variables"],
    });
  }

  const admin = createAdminSupabaseClient()!;
  const missing: string[] = [];

  const [eventsCheck, photosCheck, facesCheck, passesCheck, bucketsCheck, usersCheck] =
    await Promise.all([
      admin.from("events").select("id").limit(1),
      admin.from("photos").select("id").limit(1),
      admin.from("photo_faces").select("id").limit(1),
      admin.from("guest_passes").select("id").limit(1),
      admin.storage.getBucket("event-photos"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1 }),
    ]);

  if (eventsCheck.error) missing.push("events table");
  if (photosCheck.error) missing.push("photos table");
  if (facesCheck.error) missing.push("photo_faces table");
  if (passesCheck.error) missing.push("guest_passes table");

  const bucketReady = !bucketsCheck.error && Boolean(bucketsCheck.data);
  if (!bucketReady) missing.push("event-photos storage bucket");

  const hasAdminUser = (usersCheck.data?.users?.length || 0) > 0;

  return NextResponse.json({
    clientConfigured,
    adminConfigured,
    schemaReady: missing.length === 0,
    bucketReady,
    hasAdminUser,
    missing,
  });
}
