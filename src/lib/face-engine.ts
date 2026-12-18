"use client";

import type { ExtractedFace } from "./types";

type FaceApiModule = typeof import("@vladmandic/face-api");
export type DetectionSpeedMode = "turbo" | "group";

let faceApiPromise: Promise<FaceApiModule> | null = null;
let turboLoadedPromise: Promise<void> | null = null;
let groupLoadedPromise: Promise<void> | null = null;
let warmedUp = false;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api");
  }
  return faceApiPromise;
}

async function warmupShaders(faceapi: FaceApiModule): Promise<void> {
  if (warmedUp) return;
  warmedUp = true;
  try {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    await faceapi.detectAllFaces(
      c,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 })
    );
  } catch {
    // Ignore warmup failures on headless contexts
  }
}

export async function ensureFaceModelsLoaded(
  onProgress?: (label: string) => void,
  mode: DetectionSpeedMode = "turbo"
): Promise<FaceApiModule> {
  const faceapi = await getFaceApi();

  if (mode === "turbo") {
    if (!turboLoadedPromise) {
      turboLoadedPromise = (async () => {
        onProgress?.("Loading fast face detector...");
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri("/models"),
          faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
        ]);
        await warmupShaders(faceapi);
      })();
    }
    await turboLoadedPromise;
    return faceapi;
  }

  if (!groupLoadedPromise) {
    groupLoadedPromise = (async () => {
      onProgress?.("Loading high-recall group detector...");
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri("/models"),
        faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
        faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
      ]);
      await warmupShaders(faceapi);
    })();
  }
  await groupLoadedPromise;
  return faceapi;
}

export function preloadFaceModels(mode: DetectionSpeedMode = "turbo"): void {
  if (typeof window === "undefined") return;
  void ensureFaceModelsLoaded(undefined, mode).catch(() => {});
}

function drawResized(
  source: ImageBitmap | HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcWidth: number,
  srcHeight: number,
  maxDimension: number
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
  return { canvas, width, height };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Image compression failed"));
        else resolve(blob);
      },
      type,
      quality
    );
  });
}

export async function processEventPhoto(
  file: File,
  mode: DetectionSpeedMode = "turbo"
): Promise<{
  hdBlob: Blob;
  thumbBlob: Blob;
  width: number;
  height: number;
  faces: ExtractedFace[];
}> {
  const [faceapi, bitmap] = await Promise.all([
    ensureFaceModelsLoaded(undefined, mode),
    createImageBitmap(file),
  ]);

  let hdRender: { canvas: HTMLCanvasElement; width: number; height: number };
  let thumbRender: { canvas: HTMLCanvasElement; width: number; height: number };
  let aiRender: { canvas: HTMLCanvasElement; width: number; height: number };

  try {
    const srcW = bitmap.width;
    const srcH = bitmap.height;
    hdRender = drawResized(bitmap, srcW, srcH, 2048);
    thumbRender = drawResized(bitmap, srcW, srcH, 360);
    aiRender = drawResized(bitmap, srcW, srcH, mode === "turbo" ? 960 : 1200);
  } finally {
    bitmap.close();
  }

  const detectPromise =
    mode === "turbo"
      ? faceapi
          .detectAllFaces(
            aiRender.canvas,
            new faceapi.TinyFaceDetectorOptions({
              inputSize: 512,
              scoreThreshold: 0.45,
            })
          )
          .withFaceLandmarks(true)
          .withFaceDescriptors()
      : faceapi
          .detectAllFaces(
            aiRender.canvas,
            new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 })
          )
          .withFaceLandmarks()
          .withFaceDescriptors();

  const [hdBlob, thumbBlob, detections] = await Promise.all([
    canvasToBlob(hdRender.canvas, "image/jpeg", 0.84),
    canvasToBlob(thumbRender.canvas, "image/webp", 0.78),
    detectPromise,
  ]);

  const faces: ExtractedFace[] = detections
    .filter((d) => d.detection.box.width >= 24 && d.detection.box.height >= 24)
    .map((d) => ({
      embedding: Array.from(d.descriptor),
      detScore: Number(d.detection.score.toFixed(4)),
      bbox: {
        x: Math.round(d.detection.box.x),
        y: Math.round(d.detection.box.y),
        width: Math.round(d.detection.box.width),
        height: Math.round(d.detection.box.height),
      },
    }));

  return {
    hdBlob,
    thumbBlob,
    width: hdRender.width,
    height: hdRender.height,
    faces,
  };
}

export async function extractSelfieEmbedding(
  source: HTMLVideoElement | HTMLCanvasElement | Blob
): Promise<{ embedding: number[]; detScore: number }> {
  const faceapi = await ensureFaceModelsLoaded(undefined, "turbo");

  let canvas: HTMLCanvasElement;
  if (source instanceof Blob) {
    const bitmap = await createImageBitmap(source);
    try {
      canvas = drawResized(bitmap, bitmap.width, bitmap.height, 512).canvas;
    } finally {
      bitmap.close();
    }
  } else if (source instanceof HTMLVideoElement) {
    canvas = drawResized(
      source,
      source.videoWidth || 640,
      source.videoHeight || 480,
      512
    ).canvas;
  } else {
    canvas = drawResized(source, source.width, source.height, 512).canvas;
  }

  const detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.TinyFaceDetectorOptions({
        inputSize: 320,
        scoreThreshold: 0.45,
      })
    )
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  if (!detections || detections.length === 0) {
    throw new Error(
      "No clear face detected. Move into brighter light and look directly at the camera."
    );
  }

  const sorted = [...detections].sort((a, b) => {
    const areaA = a.detection.box.width * a.detection.box.height;
    const areaB = b.detection.box.width * b.detection.box.height;
    return areaB - areaA;
  });

  const primary = sorted[0];
  if (primary.detection.score < 0.5) {
    throw new Error(
      "Face lighting is a bit low. Please hold steady in brighter light."
    );
  }

  if (sorted.length > 1) {
    const primaryArea = primary.detection.box.width * primary.detection.box.height;
    const secondArea = sorted[1].detection.box.width * sorted[1].detection.box.height;
    if (secondArea > primaryArea * 0.65) {
      throw new Error(
        "Multiple people detected up front. Please take a solo selfie so we only unlock your photos."
      );
    }
  }

  return {
    embedding: Array.from(primary.descriptor),
    detScore: Number(primary.detection.score.toFixed(4)),
  };
}

export function euclideanDistance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}
