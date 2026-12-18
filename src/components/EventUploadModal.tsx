"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  ImagePlus,
  Loader2,
  Sparkles,
  UploadCloud,
  X,
  Zap,
} from "lucide-react";
import {
  ensureFaceModelsLoaded,
  preloadFaceModels,
  processEventPhoto,
  type DetectionSpeedMode,
} from "@/lib/face-engine";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { localSavePhoto } from "@/lib/demo-store";
import type { EventRecord } from "@/lib/types";

interface EventUploadModalProps {
  event: EventRecord;
  mode: "cloud" | "local";
  userId?: string;
  onClose: () => void;
  onUploaded: () => void;
}

export function EventUploadModal({
  event,
  mode,
  userId,
  onClose,
  onUploaded,
}: EventUploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [speedMode, setSpeedMode] = useState<DetectionSpeedMode>("turbo");
  const [processing, setProcessing] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [doneCount, setDoneCount] = useState(0);
  const [facesIndexed, setFacesIndexed] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [throughput, setThroughput] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    preloadFaceModels(speedMode);
  }, [speedMode]);

  function handleSelectFiles(fileList: FileList | null) {
    if (!fileList) return;
    const valid = Array.from(fileList).filter((f) =>
      f.type.startsWith("image/")
    );
    setFiles((prev) => [...prev, ...valid]);
    setFinished(false);
    setError(null);
  }

  async function uploadSingleProcessed(
    file: File,
    processed: Awaited<ReturnType<typeof processEventPhoto>>,
    supabase: ReturnType<typeof createBrowserSupabaseClient>
  ) {
    if (mode === "cloud" && supabase && userId) {
      const photoKey = crypto.randomUUID();
      const hdPath = `${userId}/${event.id}/hd/${photoKey}.jpg`;
      const thumbPath = `${userId}/${event.id}/thumb/${photoKey}.webp`;

      const [hdUpload, thumbUpload] = await Promise.all([
        supabase.storage
          .from("event-photos")
          .upload(hdPath, processed.hdBlob, {
            contentType: "image/jpeg",
            upsert: false,
          }),
        supabase.storage
          .from("event-photos")
          .upload(thumbPath, processed.thumbBlob, {
            contentType: "image/webp",
            upsert: false,
          }),
      ]);

      if (hdUpload.error) throw new Error(hdUpload.error.message);
      if (thumbUpload.error) throw new Error(thumbUpload.error.message);

      const res = await fetch(`/api/events/${event.slug}/index-photo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storagePathHd: hdPath,
          storagePathThumb: thumbPath,
          originalName: file.name,
          width: processed.width,
          height: processed.height,
          sizeBytes: processed.hdBlob.size + processed.thumbBlob.size,
          faces: processed.faces,
        }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error || "Failed to save face index");
      }
    } else {
      await localSavePhoto({
        eventId: event.id,
        hdBlob: processed.hdBlob,
        thumbBlob: processed.thumbBlob,
        originalName: file.name,
        width: processed.width,
        height: processed.height,
        faces: processed.faces,
      });
    }
  }

  async function startBatchIndexing() {
    if (files.length === 0) return;
    setProcessing(true);
    setDoneCount(0);
    setFacesIndexed(0);
    setTotalBytes(0);
    setThroughput("");
    setError(null);
    setFinished(false);

    const startedAt = performance.now();

    try {
      await ensureFaceModelsLoaded((msg) => setStatusText(msg), speedMode);
      const supabase = mode === "cloud" ? createBrowserSupabaseClient() : null;

      let completed = 0;
      let localFaces = 0;
      let localBytes = 0;
      const inFlightUploads = new Set<Promise<void>>();
      const MAX_CONCURRENT_UPLOADS = 3;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setStatusText(`AI scanning ${i + 1}/${files.length}: ${file.name}`);

        const processed = await processEventPhoto(file, speedMode);
        const facesInPhoto = processed.faces.length;
        const bytesInPhoto = processed.hdBlob.size + processed.thumbBlob.size;

        const uploadTask = uploadSingleProcessed(file, processed, supabase).then(
          () => {
            completed += 1;
            localFaces += facesInPhoto;
            localBytes += bytesInPhoto;
            const elapsedSec = Math.max(
              0.2,
              (performance.now() - startedAt) / 1000
            );
            setDoneCount(completed);
            setFacesIndexed(localFaces);
            setTotalBytes(localBytes);
            setThroughput(`${(completed / elapsedSec).toFixed(1)} photos/s`);
          }
        );

        inFlightUploads.add(uploadTask);
        uploadTask.finally(() => inFlightUploads.delete(uploadTask));

        if (inFlightUploads.size >= MAX_CONCURRENT_UPLOADS) {
          await Promise.race(inFlightUploads);
        }
      }

      setStatusText("Finalizing concurrent uploads...");
      await Promise.all(inFlightUploads);

      setStatusText("All photos compressed & face vectors indexed!");
      setFinished(true);
      onUploaded();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Batch indexing encountered an error"
      );
    } finally {
      setProcessing(false);
    }
  }

  const pct =
    files.length > 0 ? Math.round((doneCount / files.length) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
      <div className="neu-card w-full max-w-lg p-6 sm:p-7 relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          disabled={processing}
          className="neu-pill w-9 h-9 flex items-center justify-center absolute right-5 top-5 cursor-pointer disabled:opacity-40"
          aria-label="Close upload modal"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-1">
          <UploadCloud className="w-5 h-5 text-orange-500" />
          <h3 className="text-lg font-extrabold">Turbo AI Photo Uploader</h3>
        </div>
        <p className="text-xs mb-4" style={{ color: "var(--neu-muted)" }}>
          Single-decode compression + pipelined concurrent uploads with 128-D
          face indexing.
        </p>

        {/* Speed Mode Toggle */}
        <div className="mb-4">
          <div className="neu-track p-1 grid grid-cols-2 gap-1">
            <button
              type="button"
              disabled={processing}
              onClick={() => setSpeedMode("turbo")}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                speedMode === "turbo" ? "neu-tab-active" : ""
              }`}
              style={{
                color:
                  speedMode === "turbo"
                    ? "var(--accent-orange)"
                    : "var(--neu-muted)",
              }}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Turbo (3x Faster)</span>
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => setSpeedMode("group")}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                speedMode === "group" ? "neu-tab-active" : ""
              }`}
              style={{
                color:
                  speedMode === "group"
                    ? "var(--accent-orange)"
                    : "var(--neu-muted)",
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Dense Crowd Recall</span>
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!processing) handleSelectFiles(e.dataTransfer.files);
          }}
          onClick={() => !processing && inputRef.current?.click()}
          className="neu-track p-6 border border-dashed border-orange-500/35 text-center cursor-pointer transition-all hover:border-orange-500/70"
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => handleSelectFiles(e.target.files)}
          />
          <ImagePlus className="w-9 h-9 mx-auto text-orange-500 mb-2" />
          <p className="text-sm font-bold">
            Drop event photos here or click to browse
          </p>
          <p className="text-[11px] mt-1" style={{ color: "var(--neu-muted)" }}>
            JPEG, PNG, WebP • 2048px HD + 360px WebP • 3x concurrent upload
          </p>
        </div>

        {files.length > 0 && (
          <div className="mt-4 neu-card-sm p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>
                {files.length} photo{files.length > 1 ? "s" : ""} queued
                {throughput ? ` · ${throughput}` : ""}
              </span>
              {!processing && !finished && (
                <button
                  type="button"
                  onClick={() => setFiles([])}
                  className="text-red-500 hover:underline cursor-pointer"
                >
                  Clear queue
                </button>
              )}
            </div>

            {(processing || finished) && (
              <div className="space-y-2">
                <div className="neu-track h-3 p-0.5 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      background: "linear-gradient(90deg, #ff7a18, #ff5500)",
                    }}
                  />
                </div>
                <div
                  className="flex items-center justify-between text-[11px] font-semibold"
                  style={{ color: "var(--neu-muted)" }}
                >
                  <span className="flex items-center gap-1.5 truncate max-w-[75%]">
                    {processing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                    <span className="truncate">{statusText}</span>
                  </span>
                  <span>{pct}%</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="neu-track p-2.5">
                <p className="text-[10px] uppercase font-bold opacity-70">
                  Processed
                </p>
                <p className="text-sm font-extrabold mt-0.5">
                  {doneCount}/{files.length}
                </p>
              </div>
              <div className="neu-track p-2.5">
                <p className="text-[10px] uppercase font-bold opacity-70">
                  Faces Found
                </p>
                <p className="text-sm font-extrabold text-orange-500 mt-0.5">
                  {facesIndexed}
                </p>
              </div>
              <div className="neu-track p-2.5">
                <p className="text-[10px] uppercase font-bold opacity-70">
                  Compressed
                </p>
                <p className="text-sm font-extrabold mt-0.5">
                  {(totalBytes / (1024 * 1024)).toFixed(1)} MB
                </p>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3">
          <div
            className="flex items-center gap-1.5 text-[11px] font-semibold"
            style={{ color: "var(--neu-muted)" }}
          >
            <Cpu className="w-3.5 h-3.5 text-orange-500" />
            <span>Pre-warmed On-Device AI</span>
          </div>
          {finished ? (
            <button
              type="button"
              onClick={onClose}
              className="neu-btn-primary py-3 px-6 text-xs font-bold cursor-pointer"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              disabled={files.length === 0 || processing}
              onClick={startBatchIndexing}
              className="neu-btn-primary py-3 px-5 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{processing ? "Indexing..." : "Index & Upload"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
