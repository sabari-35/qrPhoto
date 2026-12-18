"use client";

import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, ExternalLink, Lock, QrCode, X } from "lucide-react";
import type { EventRecord } from "@/lib/types";

interface QrPosterModalProps {
  event: EventRecord;
  onClose: () => void;
}

export function QrPosterModal({ event, onClose }: QrPosterModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const posterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const eventUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/e/${event.slug}`
      : `/e/${event.slug}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(eventUrl, {
      width: 560,
      margin: 2,
      color: {
        dark: "#1f2430",
        light: "#ffffff",
      },
      errorCorrectionLevel: "H",
    }).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [eventUrl]);

  async function downloadPrintablePoster() {
    const canvas = posterCanvasRef.current || document.createElement("canvas");
    posterCanvasRef.current = canvas;
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Soft neumorphic light backdrop
    ctx.fillStyle = "#EAECEF";
    ctx.fillRect(0, 0, 1200, 1600);

    // Outer white card
    ctx.fillStyle = "#F5F7FA";
    ctx.beginPath();
    ctx.roundRect(110, 110, 980, 1380, 56);
    ctx.fill();

    // Brand script-like header
    ctx.fillStyle = "#FF6B00";
    ctx.font = "italic bold 82px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("Imagekit", 600, 260);

    ctx.fillStyle = "#5F6777";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("SCAN QR  •  REGISTER FACE  •  GET YOUR PHOTOS", 600, 320);

    // Event Title
    ctx.fillStyle = "#1F2430";
    ctx.font = "bold 52px sans-serif";
    ctx.fillText(event.title.slice(0, 32), 600, 440);

    if (event.venue || event.event_date) {
      ctx.fillStyle = "#6B7280";
      ctx.font = "500 28px sans-serif";
      const meta = [event.venue, event.event_date].filter(Boolean).join(" • ");
      ctx.fillText(meta, 600, 495);
    }

    // QR Code image
    if (qrDataUrl) {
      const img = new Image();
      img.src = qrDataUrl;
      await new Promise((res) => {
        img.onload = res;
      });
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.roundRect(280, 560, 640, 640, 40);
      ctx.fill();
      ctx.drawImage(img, 320, 600, 560, 560);
    }

    // Footer instructions
    ctx.fillStyle = "#FF6B00";
    ctx.beginPath();
    ctx.roundRect(270, 1265, 660, 88, 24);
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 30px sans-serif";
    ctx.fillText(`Event Code: ${event.slug}`, 600, 1320);

    ctx.fillStyle = "#5F6777";
    ctx.font = "500 24px sans-serif";
    ctx.fillText(
      "Only photos containing your face are unlocked — rest stay private.",
      600,
      1418
    );

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `Imagekit-QR-${event.slug}.png`;
    a.click();
  }

  function copyLink() {
    navigator.clipboard.writeText(eventUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
      <div className="neu-card w-full max-w-md p-6 sm:p-7 relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="neu-pill w-9 h-9 flex items-center justify-center absolute right-5 top-5 cursor-pointer"
          aria-label="Close QR studio"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-1">
          <QrCode className="w-5 h-5 text-orange-500" />
          <h3 className="text-lg font-extrabold">Event QR Studio</h3>
        </div>
        <p className="text-xs mb-5" style={{ color: "var(--neu-muted)" }}>
          Print this standee QR or share the link for guests to unlock their
          matched photos.
        </p>

        <div className="neu-track p-5 flex flex-col items-center text-center">
          <span
            className="font-brand-script text-3xl"
            style={{ color: "var(--accent-orange)" }}
          >
            Imagekit
          </span>
          <p className="text-sm font-extrabold mt-2">{event.title}</p>
          {(event.venue || event.event_date) && (
            <p className="text-[11px] mt-0.5" style={{ color: "var(--neu-muted)" }}>
              {[event.venue, event.event_date].filter(Boolean).join(" • ")}
            </p>
          )}

          <div className="mt-4 p-3 rounded-2xl bg-white shadow-md">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${event.title}`}
                className="w-52 h-52 object-contain"
              />
            ) : (
              <div className="w-52 h-52 flex items-center justify-center text-xs text-gray-400">
                Generating QR...
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="neu-pill px-3 py-1 text-[11px] font-bold">
              Code: {event.slug}
            </span>
            {event.has_pin && (
              <span className="neu-pill px-3 py-1 text-[11px] font-bold text-orange-500 flex items-center gap-1">
                <Lock className="w-3 h-3" /> PIN Protected
              </span>
            )}
          </div>
        </div>

        <div className="mt-4">
          <label
            className="block text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5"
            style={{ color: "var(--neu-muted)" }}
          >
            GUEST QR LINK
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={eventUrl}
              className="neu-input flex-1 px-3 py-2.5 text-xs font-medium"
            />
            <button
              type="button"
              onClick={copyLink}
              className="neu-btn-secondary px-3 py-2.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <a
            href={`/e/${event.slug}`}
            target="_blank"
            rel="noreferrer"
            className="neu-btn-secondary py-3 px-4 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Test Guest Flow
          </a>
          <button
            type="button"
            onClick={downloadPrintablePoster}
            className="neu-btn-primary py-3 px-4 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Poster
          </button>
        </div>
      </div>
    </div>
  );
}
