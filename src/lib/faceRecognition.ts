export type DetectedFace = {
  descriptor: number[];
  box: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

const MODEL_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model";

type FaceApiModule = typeof import("@vladmandic/face-api");

let modelsPromise: Promise<FaceApiModule> | null = null;

/**
 * Lazily loads @vladmandic/face-api and its detection/landmark/recognition models
 * only when the user initiates a face scan or selfie search.
 */
async function getFaceApi(): Promise<FaceApiModule> {
  if (!modelsPromise) {
    modelsPromise = (async () => {
      const faceapi = await import("@vladmandic/face-api");
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_CDN_URL),
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_CDN_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_CDN_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_CDN_URL),
      ]);
      return faceapi;
    })().catch((err) => {
      modelsPromise = null;
      throw err;
    });
  }
  return modelsPromise;
}

export function formatPgVector(descriptor: number[]): string {
  return `[${descriptor.map((n) => (Number.isFinite(n) ? n.toFixed(6) : "0")).join(",")}]`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

/**
 * Decodes an image Blob/File via createImageBitmap (respecting mobile EXIF orientation)
 * with HTMLImageElement fallback, and draws it onto a bounded canvas.
 */
async function blobToDetectionCanvas(
  blob: Blob,
  maxDimension = 1280
): Promise<HTMLCanvasElement> {
  let source: ImageBitmap | HTMLImageElement;
  let naturalWidth: number;
  let naturalHeight: number;
  let objectUrl: string | null = null;

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      source = bitmap;
      naturalWidth = bitmap.width;
      naturalHeight = bitmap.height;
    } catch {
      objectUrl = URL.createObjectURL(blob);
      const img = await loadImageElement(objectUrl);
      source = img;
      naturalWidth = img.naturalWidth || img.width;
      naturalHeight = img.naturalHeight || img.height;
    }
  } else {
    objectUrl = URL.createObjectURL(blob);
    const img = await loadImageElement(objectUrl);
    source = img;
    naturalWidth = img.naturalWidth || img.width;
    naturalHeight = img.naturalHeight || img.height;
  }

  try {
    const scale = Math.min(
      1,
      maxDimension / Math.max(naturalWidth, naturalHeight)
    );
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not create canvas context for face detection.");
    }
    ctx.drawImage(source, 0, 0, width, height);
    return canvas;
  } finally {
    if ("close" in source && typeof source.close === "function") {
      source.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function detectFacesFromUrl(
  imageUrl: string
): Promise<DetectedFace[]> {
  const faceapi = await getFaceApi();
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(
      `Could not fetch photo for scanning (HTTP ${response.status}).`
    );
  }
  const blob = await response.blob();
  const canvas = await blobToDetectionCanvas(blob, 1280);

  let detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.SsdMobilenetv1Options({ minConfidence: 0.25 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length === 0) {
    detections = await faceapi
      .detectAllFaces(
        canvas,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 416,
          scoreThreshold: 0.2,
        })
      )
      .withFaceLandmarks()
      .withFaceDescriptors();
  }

  return detections.map((det) => ({
    descriptor: Array.from(det.descriptor),
    box: {
      x: Math.round(det.detection.box.x),
      y: Math.round(det.detection.box.y),
      width: Math.round(det.detection.box.width),
      height: Math.round(det.detection.box.height),
    },
  }));
}

export async function extractPrimaryFaceFromFile(
  file: File
): Promise<number[] | null> {
  const faceapi = await getFaceApi();
  // 640px max handles close-up mobile selfies much better and faster on mobile CPUs.
  const canvas = await blobToDetectionCanvas(file, 640);

  // 1. Try SSD MobileNet
  let detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.SsdMobilenetv1Options({ minConfidence: 0.2 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  // 2. Fallback to TinyFaceDetector (better for close-up selfies)
  if (detections.length === 0) {
    detections = await faceapi
      .detectAllFaces(
        canvas,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 416,
          scoreThreshold: 0.2,
        })
      )
      .withFaceLandmarks()
      .withFaceDescriptors();
  }

  // 3. Final fallback with smaller inputSize for ultra-close-up selfies
  if (detections.length === 0) {
    detections = await faceapi
      .detectAllFaces(
        canvas,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 224,
          scoreThreshold: 0.15,
        })
      )
      .withFaceLandmarks()
      .withFaceDescriptors();
  }

  if (detections.length === 0) return null;

  const primary = detections.reduce((best, current) => {
    const bestArea = best.detection.box.width * best.detection.box.height;
    const currArea = current.detection.box.width * current.detection.box.height;
    return currArea > bestArea ? current : best;
  });

  return Array.from(primary.descriptor);
}
