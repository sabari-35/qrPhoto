import { NextResponse } from "next/server";
import {
  createAdminSupabaseClient,
  isAdminSupabaseConfigured,
} from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!isAdminSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase service role key is not configured on the server." },
      { status: 503 }
    );
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json({ error: "Admin client unavailable" }, { status: 500 });
  }

  const body = await request.json();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const studioName = String(body.studioName || "Imagekit Studio").trim();
  const setupKey = String(body.setupKey || "").trim();

  if (!email || password.length < 6) {
    return NextResponse.json(
      { error: "Valid email and a password of at least 6 characters are required." },
      { status: 400 }
    );
  }

  const { data: existingUsers, error: listError } =
    await admin.auth.admin.listUsers({ page: 1, perPage: 1 });

  if (listError) {
    return NextResponse.json({ error: listError.message }, { status: 500 });
  }

  const isFirstAdmin = (existingUsers?.users?.length || 0) === 0;
  const validSetupKey =
    Boolean(process.env.IMAGEKIT_PASS_SECRET) &&
    setupKey === process.env.IMAGEKIT_PASS_SECRET;

  if (!isFirstAdmin && !validSetupKey) {
    return NextResponse.json(
      {
        error:
          "A studio admin already exists. Please sign in or enter your IMAGEKIT_PASS_SECRET as the Studio Setup Key.",
        requiresSetupKey: true,
      },
      { status: 403 }
    );
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      studio_name: studioName,
      role: "photographer",
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    {
      created: true,
      userId: data.user?.id,
      email: data.user?.email,
      isFirstAdmin,
    },
    { status: 201 }
  );
}
