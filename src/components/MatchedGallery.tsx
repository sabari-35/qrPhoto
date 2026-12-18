"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { zipSync } from "fflate";
import {
  Archive,
  Check,
  Copy,
  Download,
  EyeOff,
  Loader2,
  Maximize2,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { MatchedPhoto } from "@/lib/types";

interface MatchedGalleryProps {
  eventTitle: string;
  eventSlug: string;
  venue?: string | null;
  eventDate?: string | null;
  allowZip?: boolean;
  liveMode?: boolean;
  passCode: string;
  photos: MatchedPhoto[];
  onRescan?: () => void;
  onRefreshLive?: () => Promise<void>;
  onExcludePhoto?: (photoId: string) => Promise<void>;
}

export function MatchedGallery({
  eventTitle,
  eventSlug,
  venue,
  eventDate,
  allowZip = true,
  liveMode = true,
  passCode,
  photos,
  onRescan,
  onRefreshLive,
  onExcludePhoto,
}: MatchedGalleryProps) {
  const [lightbox, setLightbox] = useState<MatchedPhoto | null>(null);
  const [zipping, setZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [showPassModal, setShowPassModal] = useState(false);
  const [passQrUrl, setPassQrUrl] = useState("");
  const [copiedPass, setCopiedPass] = useState(false);

  const passLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/pass/${passCode}`
      : `/pass/${passCode}`;

  useEffect(() => {
    if (!showPassModal) return;
    QRCode.toDataURL(passLink, {
      width: 420,
      margin: 2,
      color: { dark: "#1f2430", light: "#ffffff" },
    }).then(setPassQrUrl);
  }, [showPassModal, passLink]);

  async function downloadSingle(photo: MatchedPhoto, index: number) {
    const res = await fetch(photo.hd_url);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      photo.original_name || `Imagekit-${eventSlug}-${index + 1}.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadAllZip() {
    if (photos.length === 0) return;
    setZipping(true);
    try {
      const filesMap: Record<string, Uint8Array> = {};
      const BATCH_SIZE = 6;
      let downloaded = 0;

      for (let i = 0; i < photos.length; i += BATCH_SIZE) {
        const batch = photos.slice(i, i + BATCH_SIZE);
        setZipProgress(
          `Fetching ${Math.min(i + BATCH_SIZE, photos.length)}/${photos.length}...`
        );
        await Promise.all(
          batch.map(async (photo, offset) => {
            const idx = i + offset;
            const res = await fetch(photo.hd_url);
            const buf = await res.arrayBuffer();
            const baseName =
              photo.original_name ||
              `photo-${String(idx + 1).padStart(3, "0")}.jpg`;
            const safeName = filesMap[baseName]
              ? `${idx + 1}-${baseName}`
              : baseName;
            filesMap[safeName] = new Uint8Array(buf);
            downloaded += 1;
            setZipProgress(`Fetched ${downloaded}/${photos.length}...`);
          })
        );
      }

      setZipProgress("Packing ZIP...");
      const zipped = zipSync(filesMap, { level: 1 });
      const blob = new Blob([new Uint8Array(zipped)], {
        type: "application/zip",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Imagekit-${eventSlug}-my-photos.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } finally {
      setZipping(false);
      setZipProgress("");
    }
  }

  async function handleRefresh() {
    if (!onRefreshLive) return;
    setRefreshing(true);
    try {
      await onRefreshLive();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="py-6 space-y-6">
      {/* Header Banner */}
      <div className="neu-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="neu-pill px-3 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Private Face-Matched Gallery
            </span>
            <span className="neu-pill px-3 py-1 text-[11px] font-bold text-orange-500">
              {photos.length} Photo{photos.length === 1 ? "" : "s"} Found
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-2.5 tracking-tight">
            {eventTitle}
          </h1>
          <p className="text-xs mt-1" style={{ color: "var(--neu-muted)" }}>
            {[venue, eventDate].filter(Boolean).join(" • ") ||
              "Only photos matching your face are unlocked — all other event photos are hidden."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowPassModal(true)}
            className="neu-btn-secondary py-2.5 px-4 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-orange-500" />
            <span>Pass: {passCode}</span>
          </button>

          {liveMode && onRefreshLive && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="neu-btn-secondary py-2.5 px-4 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>Check New Drops</span>
            </button>
          )}

          {onRescan && (
            <button
              type="button"
              onClick={onRescan}
              className="neu-btn-secondary py-2.5 px-4 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-scan</span>
            </button>
          )}

          {allowZip && photos.length > 0 && (
            <button
              type="button"
              onClick={downloadAllZip}
              disabled={zipping}
              className="neu-btn-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              {zipping ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
              <span>{zipping ? zipProgress : "Download All (.zip)"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty Match State */}
      {photos.length === 0 ? (
        <div className="neu-card p-10 text-center space-y-4">
          <Sparkles className="w-10 h-10 mx-auto text-orange-500" />
          <div>
            <h2 className="text-lg font-extrabold">
              No Matched Photos Yet
            </h2>
            <p
              className="text-xs mt-1 max-w-md mx-auto"
              style={{ color: "var(--neu-muted)" }}
            >
              {liveMode
                ? "The photographer may still be uploading photos! Save your Pass Code (" +
                  passCode +
                  ") and tap 'Check New Drops' later, or try re-scanning your face in brighter light."
                : "No indexed photos matched your selfie threshold. Try re-scanning in brighter light facing the camera directly."}
            </p>
          </div>
          {onRescan && (
            <button
              type="button"
              onClick={onRescan}
              className="neu-btn-primary py-3 px-6 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Try Another Selfie
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
          {photos.map((photo, idx) => (
            <div
              key={photo.photo_id}
              className="neu-card-sm p-3 flex flex-col gap-3 group"
            >
              <div
                onClick={() => setLightbox(photo)}
                className="relative aspect-[4/3] rounded-xl overflow-hidden bg-black/10 cursor-pointer"
              >
                <img
                  src={photo.thumb_url}
                  alt={photo.original_name || `Matched photo ${idx + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-black/65 text-white backdrop-blur-sm">
                  {photo.confidence}% match
                </span>
                <span className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 px-1">
                {onExcludePhoto ? (
                  <button
                    type="button"
                    onClick={() => onExcludePhoto(photo.photo_id)}
                    className="text-[11px] font-bold flex items-center gap-1 opacity-75 hover:opacity-100 hover:text-red-500 cursor-pointer"
                    title="Hide this photo if it's not you"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Not me</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={() => downloadSingle(photo, idx)}
                  className="neu-btn-primary py-2 px-3.5 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download HD</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-4xl w-full flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center self-end hover:bg-white/25 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightbox.hd_url}
              alt={lightbox.original_name || "Matched HD photo"}
              className="max-h-[75vh] w-auto rounded-2xl shadow-2xl object-contain"
            />
            <button
              type="button"
              onClick={() => downloadSingle(lightbox, 0)}
              className="neu-btn-primary py-3 px-6 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Full HD</span>
            </button>
          </div>
        </div>
      )}

      {/* Personal Pass QR Modal */}
      {showPassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
          <div className="neu-card w-full max-w-sm p-6 relative text-center">
            <button
              type="button"
              onClick={() => setShowPassModal(false)}
              className="neu-pill w-8 h-8 flex items-center justify-center absolute right-4 top-4 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-lg font-extrabold">Your Personal Pass QR</h3>
            <p className="text-xs mt-1 mb-4" style={{ color: "var(--neu-muted)" }}>
              Save this QR or code to re-open your private gallery anytime
              without re-scanning your face.
            </p>

            <div className="p-3 bg-white rounded-2xl inline-block shadow-md">
              {passQrUrl && (
                <img
                  src={passQrUrl}
                  alt="Personal Pass QR"
                  className="w-44 h-44"
                />
              )}
            </div>

            <p className="mt-3 text-sm font-extrabold tracking-widest text-orange-500">
              {passCode}
            </p>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(passLink);
                setCopiedPass(true);
                setTimeout(() => setCopiedPass(false), 1800);
              }}
              className="neu-btn-secondary w-full mt-4 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedPass ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Pass Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Magic Pass Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
