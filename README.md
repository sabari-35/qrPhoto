# Imagekit — Smart Event Gallery & Face QR

A **100% free-tier (Vercel + Supabase)** event photography platform with a soft **Neumorphic Light/Dark UI** and **on-device AI face recognition**.

## Key Features
- **Photographer Studio (`/admin`)**: Create events, set optional guest PINs, tune AI strictness (`Strict` / `Balanced` / `Inclusive`), monitor free 1 GB Supabase storage usage, and batch-upload photos.
- **In-Browser AI Compression & Face Indexing**: Automatically resizes DSLR photos to 2048px HD + 380px WebP thumbnails and extracts 128-D face vectors directly in the browser (`@vladmandic/face-api` + `/public/models`).
- **QR Poster Studio**: Generates printable event standee QR posters (`Imagekit-QR-<slug>.png`) with studio branding.
- **Zero-Leakage Guest Flow (`/e/[slug]`)**: Guests scan the QR code, capture a selfie (processed in-browser — raw selfie image never leaves the phone), and unlock **only** the photos they appear in.
- **Personal Pass QR (`/pass/[code]`) & Client ZIP**: Guests get a Personal Pass QR to revisit later (supports Live Event Drops) and can download all matched photos as a `.zip` directly in their browser (`fflate`).

---

## Quick Start (Local AI Sandbox Mode)
No Supabase keys required to test locally!
```bash
npm install
npm run dev
```
Open `http://localhost:3000`, switch to **Photographer**, and launch the **Local AI Sandbox** to create an event, generate a QR code, upload photos, and test face matching right away.

---

## Production Deploy (Vercel + Supabase — $0/month)

1. **Create a free Supabase project** at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in Supabase and run the entire script in [`supabase/schema.sql`](supabase/schema.sql).
3. Copy `.env.example` to `.env.local` (and add the same variables in **Vercel Project Settings → Environment Variables**):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `IMAGEKIT_PASS_SECRET` (any random 32+ character string)
4. Deploy to Vercel (`npx vercel` or connect your GitHub repo).
