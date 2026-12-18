"use client";

import React, { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  ImagePlus,
  Loader2,
  Lock,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Ticket,
} from "lucide-react";
import { ThemeShell } from "@/components/ThemeShell";
import { MatchedGallery } from "@/components/MatchedGallery";
import {
  ensureFaceModelsLoaded,
  extractSelfieEmbedding,
  preloadFaceModels,
} from "@/lib/face-engine";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  localExcludePhoto,
  localGetEventBySlug,
  localGetPass,
  localMatchGuest,
} from "@/lib/demo-store";
import type { MatchedPhoto } from "@/lib/types";

interface PublicEventInfo {
  id: string;
  slug: string;
  title: string;
  venue: string | null;
  event_date: string | null;
  has_pin: boolean;
  live_mode: boolean;
  allow_zip: boolean;
  expired?: boolean;
  photo_count?: number;
}

export default function GuestEventPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <ThemeShell compactHeader subtitle="GUEST FACE QR">
          <div className="my-auto mx-auto neu-card p-10 text-center text-sm font-bold flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
            <span>Loading event gallery...</span>
          </div>
        </ThemeShell>
      }
    >
      <GuestEventContent params={params} />
    </Suspense>
  );
}

function GuestEventContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const searchParams = useSearchParams();
  const cloudConfigured = isSupabaseConfigured();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [eventInfo, setEventInfo] = useState<PublicEventInfo | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [pin, setPin] = useState(() => searchParams.get("pin") || "");
  const [guestName, setGuestName] = useState("");

  // Camera & AI states
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Matched gallery state
  const [passCode, setPassCode] = useState<string | null>(null);
  const [passToken, setPassToken] = useState<string | null>(null);
  const [savedPassCode, setSavedPassCode] = useState<string | null>(null);
  const [matchedPhotos, setMatchedPhotos] = useState<MatchedPhoto[] | null>(
    null
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    preloadFaceModels("turbo");
    let active = true;

    async function fetchEvent() {
      try {
        const saved = localStorage.getItem(`imagekit_pass_${slug}`);
        if (saved && active) {
          try {
            const parsed = JSON.parse(saved);
            if (parsed.passCode) setSavedPassCode(parsed.passCode);
          } catch {
            // ignore
          }
        }

        if (cloudConfigured) {
          const res = await fetch(`/api/events/${encodeURIComponent(slug)}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Event not found");
          if (active) setEventInfo(data.event);
        } else {
          const ev = await localGetEventBySlug(slug);
          if (!ev) throw new Error("Event not found in local sandbox");
          if (active) {
            setEventInfo({
              id: ev.id,
              slug: ev.slug,
              title: ev.title,
              venue: ev.venue,
              event_date: ev.event_date,
              has_pin: ev.has_pin,
              live_mode: ev.live_mode,
              allow_zip: ev.allow_zip,
              expired: new Date(ev.expires_at).getTime() < Date.now(),
            });
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load event");
        }
      } finally {
        if (active) setLoadingEvent(false);
      }
    }

    fetchEvent();
    return () => {
      active = false;
      stopCamera();
    };
  }, [slug, cloudConfigured, stopCamera]);

  async function startCamera() {
    setCameraError(null);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError(
        "Camera permission blocked or unavailable. Use 'Upload Selfie Photo' below instead."
      );
    }
  }

  async function processSelfieSource(
    source: HTMLVideoElement | Blob
  ): Promise<void> {
    setScanning(true);
    setError(null);
    try {
      await ensureFaceModelsLoaded((msg) => setScanStatus(msg));
      setScanStatus("Extracting private 128-D face signature...");
      const { embedding } = await extractSelfieEmbedding(source);

      setScanStatus("Matching only photos containing your face...");
      if (cloudConfigured) {
        const res = await fetch("/api/guest/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug,
            pin,
            guestName: guestName.trim() || null,
            embedding,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Face matching failed");

        setPassCode(data.passCode);
        setPassToken(data.passToken);
        setMatchedPhotos(data.photos || []);
        localStorage.setItem(
          `imagekit_pass_${slug}`,
          JSON.stringify({
            passCode: data.passCode,
            passToken: data.passToken,
          })
        );
      } else {
        const result = await localMatchGuest({
          slug,
          pin,
          guestName: guestName.trim() || undefined,
          embedding,
        });
        setPassCode(result.passCode);
        setPassToken(result.passCode);
        setMatchedPhotos(result.photos);
        localStorage.setItem(
          `imagekit_pass_${slug}`,
          JSON.stringify({
            passCode: result.passCode,
            passToken: result.passCode,
          })
        );
      }

      stopCamera();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not match selfie");
    } finally {
      setScanning(false);
      setScanStatus("");
    }
  }

  async function resumeSavedPass() {
    const raw = localStorage.getItem(`imagekit_pass_${slug}`);
    if (!raw) return;
    setScanning(true);
    setError(null);
    try {
      const saved = JSON.parse(raw);
      if (cloudConfigured && saved.passToken) {
        const res = await fetch(
          `/api/guest/pass?token=${encodeURIComponent(saved.passToken)}`
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load pass");
        setPassCode(data.passCode);
        setPassToken(saved.passToken);
        setMatchedPhotos(data.photos || []);
      } else if (saved.passCode) {
        const res = await localGetPass(saved.passCode);
        setPassCode(res.passCode);
        setPassToken(res.passCode);
        setMatchedPhotos(res.photos);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resume pass");
      localStorage.removeItem(`imagekit_pass_${slug}`);
      setSavedPassCode(null);
    } finally {
      setScanning(false);
    }
  }

  async function refreshLiveGallery() {
    if (!passCode) return;
    if (cloudConfigured && passToken) {
      const res = await fetch(
        `/api/guest/pass?token=${encodeURIComponent(passToken)}`
      );
      const data = await res.json();
      if (res.ok) setMatchedPhotos(data.photos || []);
    } else {
      const res = await localGetPass(passCode);
      setMatchedPhotos(res.photos);
    }
  }

  async function excludePhoto(photoId: string) {
    setMatchedPhotos((prev) =>
      prev ? prev.filter((p) => p.photo_id !== photoId) : prev
    );
    if (cloudConfigured && passToken) {
      await fetch("/api/guest/pass", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: passToken, photoId }),
      });
    } else if (passCode) {
      await localExcludePhoto(passCode, photoId);
    }
  }

  if (loadingEvent) {
    return (
      <ThemeShell compactHeader subtitle="GUEST FACE QR">
        <div className="my-auto mx-auto neu-card p-10 text-center text-sm font-bold flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
          <span>Loading event gallery...</span>
        </div>
      </ThemeShell>
    );
  }

  if (!eventInfo || eventInfo.expired) {
    return (
      <ThemeShell compactHeader subtitle="GUEST FACE QR">
        <div className="my-auto mx-auto max-w-md w-full neu-card p-8 text-center space-y-4">
          <h1 className="text-xl font-extrabold">
            {eventInfo?.expired ? "Event Gallery Expired" : "Event Not Found"}
          </h1>
          <p className="text-xs" style={{ color: "var(--neu-muted)" }}>
            {error ||
              "Double check your QR code or ask the photographer for a valid event link."}
          </p>
          <Link
            href="/"
            className="neu-btn-primary py-3 px-6 text-xs font-bold inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Portal
          </Link>
        </div>
      </ThemeShell>
    );
  }

  if (matchedPhotos !== null && passCode) {
    return (
      <ThemeShell compactHeader subtitle="MY PRIVATE GALLERY">
        <MatchedGallery
          eventTitle={eventInfo.title}
          eventSlug={eventInfo.slug}
          venue={eventInfo.venue}
          eventDate={eventInfo.event_date}
          allowZip={eventInfo.allow_zip}
          liveMode={eventInfo.live_mode}
          passCode={passCode}
          photos={matchedPhotos}
          onRefreshLive={refreshLiveGallery}
          onExcludePhoto={excludePhoto}
          onRescan={() => {
            setMatchedPhotos(null);
            setPassCode(null);
          }}
        />
      </ThemeShell>
    );
  }

  return (
    <ThemeShell compactHeader subtitle="FACE REGISTRATION">
      <div className="w-full max-w-[480px] mx-auto my-auto py-6">
        <div className="neu-card p-6 sm:p-8 space-y-5">
          <div className="text-center">
            <span className="neu-pill px-3 py-1 text-[11px] font-bold text-orange-500 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Selfie Never Stored — Matched Locally
            </span>
            <h1 className="text-2xl font-extrabold mt-3 tracking-tight">
              {eventInfo.title}
            </h1>
            {(eventInfo.venue || eventInfo.event_date) && (
              <p className="text-xs mt-1" style={{ color: "var(--neu-muted)" }}>
                {[eventInfo.venue, eventInfo.event_date]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            )}
          </div>

          {savedPassCode && (
            <button
              type="button"
              onClick={resumeSavedPass}
              className="neu-btn-secondary w-full py-3 px-4 text-xs font-bold flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Ticket className="w-4 h-4 text-orange-500" />
                Resume Saved Pass ({savedPassCode})
              </span>
              <span className="text-orange-500">Open →</span>
            </button>
          )}

          {eventInfo.has_pin && (
            <div>
              <label
                className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
                style={{ color: "var(--neu-muted)" }}
              >
                EVENT PASSCODE
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--neu-muted)" }}
                />
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter event PIN"
                  className="neu-input w-full pl-10 pr-4 py-3 text-sm font-medium"
                />
              </div>
            </div>
          )}

          <div>
            <label
              className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-1.5"
              style={{ color: "var(--neu-muted)" }}
            >
              YOUR NAME{" "}
              <span className="opacity-65 font-normal">(OPTIONAL)</span>
            </label>
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="e.g. Riya Sharma"
              className="neu-input w-full px-4 py-2.5 text-sm font-medium"
            />
          </div>

          {/* Camera Viewport */}
          <div className="neu-track p-3 flex flex-col items-center">
            {cameraActive ? (
              <div className="relative w-full aspect-square max-w-[300px] rounded-2xl overflow-hidden bg-black">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                {/* Oval Face Framing Guide */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="w-44 h-56 rounded-[999px] border-2 border-dashed border-orange-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                </div>
                <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/65 text-white text-[10px] font-bold whitespace-nowrap">
                  Center face in bright light
                </span>
              </div>
            ) : (
              <div className="py-8 px-4 text-center space-y-3">
                <div className="neu-card-sm w-16 h-16 rounded-2xl mx-auto flex items-center justify-center text-orange-500">
                  <ScanFace className="w-8 h-8" />
                </div>
                <div>
                  <p className="text-sm font-bold">Register Your Face</p>
                  <p
                    className="text-[11px] mt-1"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    Take a quick selfie to unlock only your photos from this
                    event.
                  </p>
                </div>
              </div>
            )}
          </div>

          {(error || cameraError) && (
            <div className="rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400">
              {error || cameraError}
            </div>
          )}

          {scanning && (
            <div className="neu-track px-4 py-3 text-xs font-bold flex items-center justify-center gap-2 text-orange-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{scanStatus || "Scanning face..."}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {cameraActive ? (
              <button
                type="button"
                disabled={scanning}
                onClick={() => {
                  if (videoRef.current) processSelfieSource(videoRef.current);
                }}
                className="neu-btn-primary w-full py-3.5 px-5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{scanning ? "Matching..." : "Snap & Find My Photos"}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={scanning}
                onClick={startCamera}
                className="neu-btn-primary w-full py-3.5 px-5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Open Selfie Camera</span>
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processSelfieSource(file);
              }}
            />
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileInputRef.current?.click()}
              className="neu-btn-secondary w-full py-3 px-4 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-orange-500" />
              <span>Or Upload a Clear Selfie</span>
            </button>
          </div>
        </div>
      </div>
    </ThemeShell>
  );
}
