"use client";

import { euclideanDistance } from "./face-engine";
import { MATCH_THRESHOLDS, type EventRecord, type ExtractedFace, type MatchedPhoto, type MatchPreset } from "./types";

const DB_NAME = "imagekit_local_sandbox_v1";
const DB_VERSION = 1;

interface LocalEvent extends EventRecord {
  pin?: string | null;
}

interface LocalPhoto {
  id: string;
  event_id: string;
  hdBlob: Blob;
  thumbBlob: Blob;
  original_name: string;
  width: number;
  height: number;
  size_bytes: number;
  faces: ExtractedFace[];
  created_at: string;
}

interface LocalGuestPass {
  pass_code: string;
  event_id: string;
  guest_name: string | null;
  embedding: number[];
  excluded_photo_ids: string[];
  created_at: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("events")) {
        const s = db.createObjectStore("events", { keyPath: "id" });
        s.createIndex("slug", "slug", { unique: true });
      }
      if (!db.objectStoreNames.contains("photos")) {
        const s = db.createObjectStore("photos", { keyPath: "id" });
        s.createIndex("event_id", "event_id", { unique: false });
      }
      if (!db.objectStoreNames.contains("passes")) {
        db.createObjectStore("passes", { keyPath: "pass_code" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGetAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

function idbPut<T>(db: IDBDatabase, store: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const req = tx.objectStore(store).put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function idbDelete(db: IDBDatabase, store: string, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const req = tx.objectStore(store).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function randomId(): string {
  return crypto.randomUUID();
}

function randomSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || "event"}-${rand}`;
}

export async function localListEvents(): Promise<EventRecord[]> {
  const db = await openDb();
  const [events, photos, passes] = await Promise.all([
    idbGetAll<LocalEvent>(db, "events"),
    idbGetAll<LocalPhoto>(db, "photos"),
    idbGetAll<LocalGuestPass>(db, "passes"),
  ]);

  return events
    .map((ev) => {
      const evPhotos = photos.filter((p) => p.event_id === ev.id);
      const evPasses = passes.filter((g) => g.event_id === ev.id);
      return {
        ...ev,
        photo_count: evPhotos.length,
        face_count: evPhotos.reduce((acc, p) => acc + p.faces.length, 0),
        guest_count: evPasses.length,
        storage_bytes: evPhotos.reduce((acc, p) => acc + p.size_bytes, 0),
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function localCreateEvent(input: {
  title: string;
  slug?: string;
  venue?: string;
  eventDate?: string;
  pin?: string;
  preset?: MatchPreset;
  liveMode?: boolean;
  allowZip?: boolean;
  retentionDays?: number;
}): Promise<EventRecord> {
  const db = await openDb();
  const days = Math.min(Math.max(input.retentionDays || 30, 1), 365);
  const slug =
    input.slug?.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-") ||
    randomSlug(input.title);

  const event: LocalEvent = {
    id: randomId(),
    photographer_id: "local-studio",
    slug,
    title: input.title.trim(),
    venue: input.venue?.trim() || null,
    event_date: input.eventDate || null,
    has_pin: Boolean(input.pin?.trim()),
    pin: input.pin?.trim() || null,
    match_threshold: MATCH_THRESHOLDS[input.preset || "balanced"],
    live_mode: input.liveMode !== false,
    allow_zip: input.allowZip !== false,
    expires_at: new Date(Date.now() + days * 86400_000).toISOString(),
    created_at: new Date().toISOString(),
    photo_count: 0,
    face_count: 0,
    guest_count: 0,
    storage_bytes: 0,
  };

  await idbPut(db, "events", event);
  return event;
}

export async function localGetEventBySlug(slug: string): Promise<LocalEvent | null> {
  const db = await openDb();
  const events = await idbGetAll<LocalEvent>(db, "events");
  return events.find((e) => e.slug === slug) || null;
}

export async function localDeleteEvent(slug: string): Promise<void> {
  const db = await openDb();
  const ev = await localGetEventBySlug(slug);
  if (!ev) return;
  const photos = await idbGetAll<LocalPhoto>(db, "photos");
  for (const p of photos) {
    if (p.event_id === ev.id) {
      await idbDelete(db, "photos", p.id);
    }
  }
  await idbDelete(db, "events", ev.id);
}

export async function localSavePhoto(input: {
  eventId: string;
  hdBlob: Blob;
  thumbBlob: Blob;
  originalName: string;
  width: number;
  height: number;
  faces: ExtractedFace[];
}): Promise<void> {
  const db = await openDb();
  const row: LocalPhoto = {
    id: randomId(),
    event_id: input.eventId,
    hdBlob: input.hdBlob,
    thumbBlob: input.thumbBlob,
    original_name: input.originalName,
    width: input.width,
    height: input.height,
    size_bytes: input.hdBlob.size + input.thumbBlob.size,
    faces: input.faces,
    created_at: new Date().toISOString(),
  };
  await idbPut(db, "photos", row);
}

export async function localMatchGuest(input: {
  slug: string;
  pin?: string;
  embedding: number[];
  guestName?: string;
}): Promise<{
  passCode: string;
  event: LocalEvent;
  photos: MatchedPhoto[];
}> {
  const db = await openDb();
  const ev = await localGetEventBySlug(input.slug);
  if (!ev) throw new Error("Event not found");
  if (ev.pin && ev.pin !== (input.pin || "").trim()) {
    throw new Error("Invalid event passcode");
  }

  const passCode = `PASS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const pass: LocalGuestPass = {
    pass_code: passCode,
    event_id: ev.id,
    guest_name: input.guestName || null,
    embedding: input.embedding,
    excluded_photo_ids: [],
    created_at: new Date().toISOString(),
  };
  await idbPut(db, "passes", pass);

  const photos = await localRunMatchQuery(db, ev, input.embedding, []);
  return { passCode, event: ev, photos };
}

export async function localGetPass(passCode: string): Promise<{
  passCode: string;
  guestName: string | null;
  event: LocalEvent;
  photos: MatchedPhoto[];
}> {
  const db = await openDb();
  const passes = await idbGetAll<LocalGuestPass>(db, "passes");
  const pass = passes.find(
    (p) => p.pass_code === passCode.trim().toUpperCase()
  );
  if (!pass) throw new Error("Guest pass not found");

  const events = await idbGetAll<LocalEvent>(db, "events");
  const ev = events.find((e) => e.id === pass.event_id);
  if (!ev) throw new Error("Event not found");

  const photos = await localRunMatchQuery(
    db,
    ev,
    pass.embedding,
    pass.excluded_photo_ids
  );

  return {
    passCode: pass.pass_code,
    guestName: pass.guest_name,
    event: ev,
    photos,
  };
}

export async function localExcludePhoto(passCode: string, photoId: string): Promise<void> {
  const db = await openDb();
  const passes = await idbGetAll<LocalGuestPass>(db, "passes");
  const pass = passes.find((p) => p.pass_code === passCode);
  if (!pass) return;
  if (!pass.excluded_photo_ids.includes(photoId)) {
    pass.excluded_photo_ids.push(photoId);
    await idbPut(db, "passes", pass);
  }
}

async function localRunMatchQuery(
  db: IDBDatabase,
  ev: LocalEvent,
  queryEmbedding: number[],
  excludedIds: string[]
): Promise<MatchedPhoto[]> {
  const allPhotos = await idbGetAll<LocalPhoto>(db, "photos");
  const eventPhotos = allPhotos.filter(
    (p) => p.event_id === ev.id && !excludedIds.includes(p.id)
  );

  const matched: MatchedPhoto[] = [];
  for (const photo of eventPhotos) {
    let minDistance = Infinity;
    for (const face of photo.faces) {
      const dist = euclideanDistance(queryEmbedding, face.embedding);
      if (dist < minDistance) minDistance = dist;
    }
    if (minDistance <= ev.match_threshold) {
      matched.push({
        photo_id: photo.id,
        distance: minDistance,
        confidence: Math.max(
          0,
          Math.min(99, Math.round((1 - minDistance / 0.9) * 100))
        ),
        thumb_url: URL.createObjectURL(photo.thumbBlob),
        hd_url: URL.createObjectURL(photo.hdBlob),
        original_name: photo.original_name,
        width: photo.width,
        height: photo.height,
        created_at: photo.created_at,
      });
    }
  }

  return matched.sort((a, b) => a.distance - b.distance);
}
