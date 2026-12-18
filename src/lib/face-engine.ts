"use client";

import type { ExtractedFace } from "./types";

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api");
  }
  return faceApiPromise;
}

export async function ensureFaceModelsLoaded(
  onProgress?: (label: string) => void
): Promise<FaceApiModule> {
  const faceapi = await getFaceApi();
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      onProgress?.("Loading face detector...");
      await faceapi.nets.ssdMobilenetv1.loadFromUri("/models");
      onProgress?.("Loading landmark aligner...");
      await faceapi.nets.faceLandmark68Net.loadFromUri("/models");
      onProgress?.("Loading 128-D face recognition engine...");
      await faceapi.nets.faceRecognitionNet.loadFromUri("/models");
    })();
  }
  await modelsLoadedPromise;
  return faceapi;
}

async function renderToCanvas(
  source: Blob | HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  maxDimension: number
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  let srcWidth = 0;
  let srcHeight = 0;
  let bitmap: ImageBitmap | null = null;

  if (source instanceof Blob) {
    bitmap = await createImageBitmap(source);
    srcWidth = bitmap.width;
    srcHeight = bitmap.height;
  } else if (source instanceof HTMLVideoElement) {
    srcWidth = source.videoWidth || 640;
    srcHeight = source.videoHeight || 480;
  } else if (source instanceof HTMLImageElement) {
    srcWidth = source.naturalWidth || source.width;
    srcHeight = source.naturalHeight || source.height;
  } else {
    srcWidth = source.width;
    srcHeight = source.height;
  }

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();
  } else {
    ctx.drawImage(source as CanvasImageSource, 0, 0, targetWidth, targetHeight);
  }

  return { canvas, width: targetWidth, height: targetHeight };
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

export async function processEventPhoto(file: File): Promise<{
  hdBlob: Blob;
  thumbBlob: Blob;
  width: number;
  height: number;
  faces: ExtractedFace[];
}> {
  const faceapi = await ensureFaceModelsLoaded();

  const [hdRender, thumbRender, aiRender] = await Promise.all([
    renderToCanvas(file, 2048),
    renderToCanvas(file, 380),
    renderToCanvas(file, 1120),
  ]);

  const [hdBlob, thumbBlob, detections] = await Promise.all([
    canvasToBlob(hdRender.canvas, "image/jpeg", 0.84),
    canvasToBlob(thumbRender.canvas, "image/webp", 0.78),
    faceapi
      .detectAllFaces(
        aiRender.canvas,
        new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 })
      )
      .withFaceLandmarks()
      .withFaceDescriptors(),
  ]);

  const faces: ExtractedFace[] = detections
    .filter((d) => d.detection.box.width >= 26 && d.detection.box.height >= 26)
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
  const faceapi = await ensureFaceModelsLoaded();
  const { canvas } = await renderToCanvas(source, 720);

  const detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.SsdMobilenetv1Options({ minConfidence: 0.55 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (!detections || detections.length === 0) {
    throw new Error(
      "No clear face detected. Move into brighter light and look directly at the camera."
    );
  }

  // Pick the largest foreground face (area = width * height)
  const sorted = [...detections].sort((a, b) => {
    const areaA = a.detection.box.width * a.detection.box.height;
    const areaB = b.detection.box.width * b.detection.box.height;
    return areaB - areaA;
  });

  const primary = sorted[0];
  if (primary.detection.score < 0.62) {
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
