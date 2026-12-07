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

/**
 * Decodes an image Blob/File via createImageBitmap (respecting mobile EXIF orientation)
 * and draws it onto a bounded canvas so face detection works reliably on phone selfies
 * and high-res DSLR wedding photos.
 */
async function blobToDetectionCanvas(
  blob: Blob,
  maxDimension = 1280
): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(
      1,
      maxDimension / Math.max(bitmap.width, bitmap.height)
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not create canvas context for face detection.");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function detectFacesFromUrl(
  imageUrl: string
): Promise<DetectedFace[]> {
  const faceapi = await getFaceApi();
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Could not fetch photo for scanning (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  const canvas = await blobToDetectionCanvas(blob, 1280);

  const detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.SsdMobilenetv1Options({ minConfidence: 0.3 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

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
  const canvas = await blobToDetectionCanvas(file, 1024);

  const detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.SsdMobilenetv1Options({ minConfidence: 0.3 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length === 0) return null;

  // Pick the largest face in the selfie
  const primary = detections.reduce((best, current) => {
    const bestArea = best.detection.box.width * best.detection.box.height;
    const currArea = current.detection.box.width * current.detection.box.height;
    return currArea > bestArea ? current : best;
  });

  return Array.from(primary.descriptor);
}
