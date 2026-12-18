"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Camera,
  Database,
  ExternalLink,
  HardDrive,
  Lock,
  LogOut,
  MapPin,
  Plus,
  QrCode,
  ScanFace,
  Shield,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { ThemeShell } from "@/components/ThemeShell";
import { QrPosterModal } from "@/components/QrPosterModal";
import { EventUploadModal } from "@/components/EventUploadModal";
import {
  createBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  localCreateEvent,
  localDeleteEvent,
  localListEvents,
} from "@/lib/demo-store";
import { preloadFaceModels } from "@/lib/face-engine";
import type { EventRecord, MatchPreset } from "@/lib/types";

const SUPABASE_FREE_STORAGE_LIMIT_MB = 1024;

export default function AdminDashboardPage() {
  const router = useRouter();
  const cloudConfigured = isSupabaseConfigured();

  const [mode, setMode] = useState<"cloud" | "local">(
    cloudConfigured ? "cloud" : "local"
  );
  const [userId, setUserId] = useState<string | undefined>(undefined);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [missingSchema, setMissingSchema] = useState<string[]>([]);

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [qrEvent, setQrEvent] = useState<EventRecord | null>(null);
  const [uploadEvent, setUploadEvent] = useState<EventRecord | null>(null);

  // Create form
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [pin, setPin] = useState("");
  const [preset, setPreset] = useState<MatchPreset>("balanced");
  const [liveMode, setLiveMode] = useState(true);
  const [allowZip, setAllowZip] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);
  const [creating, setCreating] = useState(false);

  const fetchEventsData = useCallback(async () => {
    if (cloudConfigured) {
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          return { redirectHome: true as const };
        }

        const res = await fetch("/api/events");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load events");
        return {
          redirectHome: false as const,
          mode: "cloud" as const,
          userId: user.id,
          userEmail: user.email || null,
          events: (data.events || []) as EventRecord[],
        };
      }
    }

    const localEvents = await localListEvents();
    return {
      redirectHome: false as const,
      mode: "local" as const,
      userId: undefined,
      userEmail: null,
      events: localEvents,
    };
  }, [cloudConfigured]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchEventsData();
      if (result.redirectHome) {
        router.push("/");
        return;
      }
      setUserId(result.userId);
      setUserEmail(result.userEmail);
      setMode(result.mode);
      setEvents(result.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load studio");
    } finally {
      setLoading(false);
    }
  }, [fetchEventsData, router]);

  useEffect(() => {
    preloadFaceModels("turbo");
    let active = true;
    if (cloudConfigured) {
      fetch("/api/health")
        .then((r) => r.json())
        .then((d) => {
          if (active && Array.isArray(d.missing)) {
            setMissingSchema(d.missing);
          }
        })
        .catch(() => {});
    }
    fetchEventsData()
      .then((result) => {
        if (!active) return;
        if (result.redirectHome) {
          router.push("/");
          return;
        }
        setUserId(result.userId);
        setUserEmail(result.userEmail);
        setMode(result.mode);
        setEvents(result.events);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load studio");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cloudConfigured, fetchEventsData, router]);

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setError(null);
    try {
      if (mode === "cloud") {
        const res = await fetch("/api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            venue,
            eventDate: eventDate || null,
            pin,
            preset,
            liveMode,
            allowZip,
            retentionDays,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not create event");
      } else {
        await localCreateEvent({
          title,
          venue,
          eventDate: eventDate || undefined,
          pin,
          preset,
          liveMode,
          allowZip,
          retentionDays,
        });
      }

      setTitle("");
      setVenue("");
      setEventDate("");
      setPin("");
      setShowCreate(false);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create event failed");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteEvent(ev: EventRecord) {
    if (
      !confirm(
        `Delete "${ev.title}" and purge all its photos & face vectors from storage?`
      )
    ) {
      return;
    }
    try {
      if (mode === "cloud") {
        const res = await fetch(`/api/events/${ev.slug}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || "Failed to delete event");
        }
      } else {
        await localDeleteEvent(ev.slug);
      }
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    router.push("/");
  }

  const totals = useMemo(() => {
    return events.reduce(
      (acc, ev) => {
        acc.photos += ev.photo_count || 0;
        acc.faces += ev.face_count || 0;
        acc.guests += ev.guest_count || 0;
        acc.bytes += ev.storage_bytes || 0;
        return acc;
      },
      { photos: 0, faces: 0, guests: 0, bytes: 0 }
    );
  }, [events]);

  const usedMb = totals.bytes / (1024 * 1024);
  const storagePct = Math.min(
    100,
    Math.round((usedMb / SUPABASE_FREE_STORAGE_LIMIT_MB) * 100)
  );

  return (
    <ThemeShell
      compactHeader
      subtitle="STUDIO COMMAND CENTER"
      rightSlot={
        <div className="flex items-center gap-2">
          <span className="hidden md:inline-flex neu-pill px-3 py-1.5 text-[11px] font-bold items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-orange-500" />
            {mode === "cloud"
              ? userEmail || "Supabase Cloud"
              : "Local AI Sandbox"}
          </span>
          {mode === "cloud" && (
            <button
              type="button"
              onClick={handleSignOut}
              className="neu-pill px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          )}
        </div>
      }
    >
      <div className="py-6 space-y-6">
        {mode === "cloud" && missingSchema.length > 0 && (
          <div className="neu-card-sm p-4 border-l-4 border-amber-500 space-y-1.5">
            <p className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
              Supabase Schema Setup Incomplete
            </p>
            <p className="text-xs" style={{ color: "var(--neu-muted)" }}>
              Missing in Supabase: <strong>{missingSchema.join(", ")}</strong>.
              Run the entire <code>supabase/schema.sql</code> file in your
              Supabase Dashboard → SQL Editor so events, face vectors, and
              photos persist properly.
            </p>
          </div>
        )}

        {mode === "local" && (
          <div className="neu-card-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-extrabold">
                  Local AI Sandbox Active (Zero Setup Required)
                </p>
                <p style={{ color: "var(--neu-muted)" }}>
                  Events, compressed photos, and 128-D face vectors run directly
                  in your browser for testing. Add Supabase keys in{" "}
                  <code>.env.local</code> and run <code>supabase/schema.sql</code>{" "}
                  when ready to share across mobile phones!
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Top Header + CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Photography Events
            </h1>
            <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--neu-muted)" }}>
              Create an event, index faces in-browser, and print your smart QR
              pass.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="neu-btn-primary py-3 px-5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Event</span>
          </button>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="neu-card-sm p-4">
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: "var(--neu-muted)" }}
              >
                Events
              </span>
              <Camera className="w-4 h-4 text-orange-500" />
            </div>
            <p className="text-2xl font-extrabold mt-2">{events.length}</p>
          </div>

          <div className="neu-card-sm p-4">
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: "var(--neu-muted)" }}
              >
                Indexed Faces
              </span>
              <ScanFace className="w-4 h-4 text-orange-500" />
            </div>
            <p className="text-2xl font-extrabold mt-2">{totals.faces}</p>
            <p className="text-[11px]" style={{ color: "var(--neu-muted)" }}>
              Across {totals.photos} photos
            </p>
          </div>

          <div className="neu-card-sm p-4">
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: "var(--neu-muted)" }}
              >
                Guest Passes
              </span>
              <Users className="w-4 h-4 text-orange-500" />
            </div>
            <p className="text-2xl font-extrabold mt-2">{totals.guests}</p>
          </div>

          <div className="neu-card-sm p-4">
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: "var(--neu-muted)" }}
              >
                Free Storage
              </span>
              <HardDrive className="w-4 h-4 text-orange-500" />
            </div>
            <p className="text-lg font-extrabold mt-2">
              {usedMb.toFixed(1)}{" "}
              <span
                className="text-xs font-semibold"
                style={{ color: "var(--neu-muted)" }}
              >
                / 1024 MB
              </span>
            </p>
            <div className="neu-track h-2 mt-2 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(4, storagePct)}%`,
                  background: "linear-gradient(90deg, #ff7a18, #ff5500)",
                }}
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl px-4 py-3 text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Events List */}
        {loading ? (
          <div className="neu-card p-10 text-center text-sm font-semibold">
            Loading your studio events...
          </div>
        ) : events.length === 0 ? (
          <div className="neu-card p-10 text-center space-y-4">
            <QrCode className="w-12 h-12 mx-auto text-orange-500" />
            <div>
              <h2 className="text-lg font-extrabold">No Events Created Yet</h2>
              <p
                className="text-xs mt-1 max-w-md mx-auto"
                style={{ color: "var(--neu-muted)" }}
              >
                Create your first wedding, concert, or corporate event to
                generate a smart QR code and index guest faces in seconds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="neu-btn-primary py-3 px-6 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Event
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {events.map((ev) => (
              <div key={ev.id} className="neu-card p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg font-extrabold">{ev.title}</h3>
                        {ev.has_pin && (
                          <span className="neu-pill px-2 py-0.5 text-[10px] font-bold text-orange-500 flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> PIN
                          </span>
                        )}
                        {ev.live_mode && (
                          <span className="neu-pill px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            Live Drop
                          </span>
                        )}
                      </div>
                      <p
                        className="text-[11px] font-bold tracking-wide mt-1"
                        style={{ color: "var(--accent-orange)" }}
                      >
                        /{ev.slug}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(ev)}
                      className="neu-pill w-8 h-8 flex items-center justify-center text-red-500 hover:scale-105 transition-transform cursor-pointer"
                      title="Delete event & purge photos"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {(ev.venue || ev.event_date) && (
                    <div
                      className="mt-3 flex flex-wrap items-center gap-3 text-xs"
                      style={{ color: "var(--neu-muted)" }}
                    >
                      {ev.venue && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {ev.venue}
                        </span>
                      )}
                      {ev.event_date && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {ev.event_date}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="neu-track p-2">
                      <p className="text-[10px] uppercase font-bold opacity-65">
                        Photos
                      </p>
                      <p className="text-sm font-extrabold">
                        {ev.photo_count || 0}
                      </p>
                    </div>
                    <div className="neu-track p-2">
                      <p className="text-[10px] uppercase font-bold opacity-65">
                        Faces
                      </p>
                      <p className="text-sm font-extrabold text-orange-500">
                        {ev.face_count || 0}
                      </p>
                    </div>
                    <div className="neu-track p-2">
                      <p className="text-[10px] uppercase font-bold opacity-65">
                        Guests
                      </p>
                      <p className="text-sm font-extrabold">
                        {ev.guest_count || 0}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setUploadEvent(ev)}
                    className="neu-btn-primary py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrEvent(ev)}
                    className="neu-btn-secondary py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-orange-500" />
                    <span>QR Card</span>
                  </button>
                  <a
                    href={`/e/${ev.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="neu-btn-secondary py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Guest UI</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Event Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
          <div className="neu-card w-full max-w-md p-6 sm:p-7 relative max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="neu-pill w-9 h-9 flex items-center justify-center absolute right-5 top-5 cursor-pointer"
              aria-label="Close create event"
            >
              <X className="w-4 h-4" />
            </button>

            <h2 className="text-xl font-extrabold">Create New Event</h2>
            <p className="text-xs mt-1 mb-5" style={{ color: "var(--neu-muted)" }}>
              Configure QR security and AI matching strictness
            </p>

            <form onSubmit={handleCreateEvent} className="space-y-4">
              <div>
                <label
                  className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
                  style={{ color: "var(--neu-muted)" }}
                >
                  EVENT TITLE
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Arjun & Meera Wedding"
                  className="neu-input w-full px-4 py-3 text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    VENUE
                  </label>
                  <input
                    type="text"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="Taj Palace"
                    className="neu-input w-full px-3.5 py-2.5 text-sm font-medium"
                  />
                </div>
                <div>
                  <label
                    className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    DATE
                  </label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="neu-input w-full px-3.5 py-2.5 text-sm font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    GUEST PIN (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="e.g. 2026"
                    className="neu-input w-full px-3.5 py-2.5 text-sm font-medium"
                  />
                </div>
                <div>
                  <label
                    className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    AUTO-PURGE (DAYS)
                  </label>
                  <select
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="neu-input w-full px-3.5 py-2.5 text-sm font-medium"
                  >
                    <option value={7}>7 Days</option>
                    <option value={14}>14 Days</option>
                    <option value={30}>30 Days</option>
                    <option value={60}>60 Days</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                  style={{ color: "var(--neu-muted)" }}
                >
                  AI FACE MATCH STRICTNESS
                </label>
                <div className="neu-track p-1 grid grid-cols-3 gap-1">
                  {(["strict", "balanced", "inclusive"] as MatchPreset[]).map(
                    (p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPreset(p)}
                        className={`py-2 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                          preset === p ? "neu-tab-active" : ""
                        }`}
                        style={{
                          color:
                            preset === p
                              ? "var(--accent-orange)"
                              : "var(--neu-muted)",
                        }}
                      >
                        {p}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={liveMode}
                    onChange={(e) => setLiveMode(e.target.checked)}
                    className="accent-orange-500 w-4 h-4"
                  />
                  <span>Live Event Drop</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowZip}
                    onChange={(e) => setAllowZip(e.target.checked)}
                    className="accent-orange-500 w-4 h-4"
                  />
                  <span>Allow ZIP Download</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="neu-btn-primary w-full py-3.5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Shield className="w-4 h-4" />
                <span>{creating ? "Creating..." : "Create Event & QR"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {qrEvent && (
        <QrPosterModal event={qrEvent} onClose={() => setQrEvent(null)} />
      )}

      {uploadEvent && (
        <EventUploadModal
          event={uploadEvent}
          mode={mode}
          userId={userId}
          onClose={() => setUploadEvent(null)}
          onUploaded={loadEvents}
        />
      )}
    </ThemeShell>
  );
}
