"use client";

import React, { Suspense, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { ThemeShell } from "@/components/ThemeShell";
import { MatchedGallery } from "@/components/MatchedGallery";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { localExcludePhoto, localGetPass } from "@/lib/demo-store";
import type { MatchedPhoto } from "@/lib/types";

interface PassEvent {
  slug: string;
  title: string;
  venue: string | null;
  event_date: string | null;
  live_mode: boolean;
  allow_zip: boolean;
}

export default function PersonalPassPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense
      fallback={
        <ThemeShell compactHeader subtitle="PERSONAL PASS">
          <div className="my-auto mx-auto neu-card p-10 text-center text-sm font-bold flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
            <span>Unlocking your personal pass...</span>
          </div>
        </ThemeShell>
      }
    >
      <PersonalPassContent params={params} />
    </Suspense>
  );
}

function PersonalPassContent({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const cloudConfigured = isSupabaseConfigured();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [event, setEvent] = useState<PassEvent | null>(null);
  const [photos, setPhotos] = useState<MatchedPhoto[]>([]);
  const [passCode, setPassCode] = useState(code.toUpperCase());

  const fetchPassData = useCallback(async () => {
    if (cloudConfigured) {
      const res = await fetch(
        `/api/guest/pass?code=${encodeURIComponent(code)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Pass not found");
      return {
        passCode: data.passCode as string,
        event: data.event as PassEvent,
        photos: (data.photos || []) as MatchedPhoto[],
      };
    }
    const data = await localGetPass(code);
    return {
      passCode: data.passCode,
      event: data.event,
      photos: data.photos,
    };
  }, [code, cloudConfigured]);

  const loadPass = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPassData();
      setPassCode(data.passCode);
      setEvent(data.event);
      setPhotos(data.photos);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open pass");
    } finally {
      setLoading(false);
    }
  }, [fetchPassData]);

  useEffect(() => {
    let active = true;
    fetchPassData()
      .then((data) => {
        if (!active) return;
        setPassCode(data.passCode);
        setEvent(data.event);
        setPhotos(data.photos);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not open pass");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchPassData]);

  async function handleExclude(photoId: string) {
    setPhotos((prev) => prev.filter((p) => p.photo_id !== photoId));
    if (!cloudConfigured) {
      await localExcludePhoto(passCode, photoId);
    }
  }

  if (loading) {
    return (
      <ThemeShell compactHeader subtitle="PERSONAL PASS">
        <div className="my-auto mx-auto neu-card p-10 text-center text-sm font-bold flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
          <span>Unlocking your personal pass...</span>
        </div>
      </ThemeShell>
    );
  }

  if (error || !event) {
    return (
      <ThemeShell compactHeader subtitle="PERSONAL PASS">
        <div className="my-auto mx-auto max-w-md w-full neu-card p-8 text-center space-y-4">
          <h1 className="text-xl font-extrabold">Pass Not Found</h1>
          <p className="text-xs" style={{ color: "var(--neu-muted)" }}>
            {error || "This pass code may have expired or been entered incorrectly."}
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

  return (
    <ThemeShell compactHeader subtitle="PERSONAL PASS">
      <MatchedGallery
        eventTitle={event.title}
        eventSlug={event.slug}
        venue={event.venue}
        eventDate={event.event_date}
        allowZip={event.allow_zip}
        liveMode={event.live_mode}
        passCode={passCode}
        photos={photos}
        onRefreshLive={loadPass}
        onExcludePhoto={cloudConfigured ? undefined : handleExclude}
      />
    </ThemeShell>
  );
}
