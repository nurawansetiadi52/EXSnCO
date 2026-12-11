import {
  ReportPaperSize,
  SignatureImageAssetConfig,
  SignatureMode,
  SignatureStampSetting,
} from '../types/domain';

export const MAX_SIGNATURE_DATA_URL_LENGTH = 255_000;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const SAFE_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export const DEFAULT_PRINCIPAL_SIGNATURE_ASSET: SignatureImageAssetConfig = {
  sourceDataUrl: '',
  removeWhiteSensitivity: 38,
  autoCrop: true,
  scale: 100,
  offsetX: 0,
  offsetY: 0,
  opacity: 100,
};

export const DEFAULT_MANAGER_SIGNATURE_ASSET: SignatureImageAssetConfig = {
  sourceDataUrl: '',
  removeWhiteSensitivity: 38,
  autoCrop: true,
  scale: 100,
  offsetX: 0,
  offsetY: 0,
  opacity: 100,
};

export const DEFAULT_SCHOOL_STAMP_ASSET: SignatureImageAssetConfig = {
  sourceDataUrl: '',
  removeWhiteSensitivity: 38,
  autoCrop: true,
  scale: 100,
  offsetX: -14,
  offsetY: 0,
  opacity: 76,
};

export function createDefaultSignatureStampSetting(): SignatureStampSetting {
  return {
    id: 'signature_stamp',
    mode: 'manual',
    paperSize: 'A4',
    principalSignature: { ...DEFAULT_PRINCIPAL_SIGNATURE_ASSET },
    curriculumManagerSignature: { ...DEFAULT_MANAGER_SIGNATURE_ASSET },
    schoolStamp: { ...DEFAULT_SCHOOL_STAMP_ASSET },
    updatedByUid: '',
  };
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 10) / 10));
}

export function isValidSignatureDataUrl(value: string): boolean {
  if (value === '') return true;
  if (value.length > MAX_SIGNATURE_DATA_URL_LENGTH) return false;
  return SAFE_DATA_URL_REGEX.test(value);
}

export function sanitizeImageAssetConfig(
  raw: Partial<SignatureImageAssetConfig> | undefined,
  defaults: SignatureImageAssetConfig
): SignatureImageAssetConfig {
  const candidateUrl = typeof raw?.sourceDataUrl === 'string' ? raw.sourceDataUrl.trim() : '';
  const sourceDataUrl = isValidSignatureDataUrl(candidateUrl) ? candidateUrl : '';
  return {
    sourceDataUrl,
    removeWhiteSensitivity: Math.round(
      clampNumber(raw?.removeWhiteSensitivity, 0, 100, defaults.removeWhiteSensitivity)
    ),
    autoCrop: typeof raw?.autoCrop === 'boolean' ? raw.autoCrop : defaults.autoCrop,
    scale: Math.round(clampNumber(raw?.scale, 40, 200, defaults.scale)),
    offsetX: clampNumber(raw?.offsetX, -45, 45, defaults.offsetX),
    offsetY: clampNumber(raw?.offsetY, -45, 45, defaults.offsetY),
    opacity: Math.round(clampNumber(raw?.opacity, 10, 100, defaults.opacity)),
  };
}

export function normalizeSignatureMode(value: unknown): SignatureMode {
  return value === 'digital' ? 'digital' : 'manual';
}

export function normalizeReportPaperSize(value: unknown): ReportPaperSize {
  return value === 'F4' ? 'F4' : 'A4';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Berkas gambar tidak dapat dibaca.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 248) return true;
  }
  return false;
}

/**
 * Normalizes an uploaded signature/stamp image into a compact, Firestore-safe data URL
 * while preserving transparency (if present) and keeping sharp detail for white-bg removal.
 */
export async function normalizeUploadedSignatureFile(
  file: File,
  kind: 'signature' | 'stamp'
): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Format gambar harus PNG, JPG/JPEG, atau WEBP.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file gambar maksimal 8 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Dimensi gambar tidak valid.');
  }

  const initialMaxDim = kind === 'stamp' ? 380 : 460;
  const dimensionSteps = [initialMaxDim, 340, 280, 220];

  for (const maxDim of dimensionSteps) {
    const ratio = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * ratio));
    const height = Math.max(1, Math.round(srcHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas browser tidak tersedia untuk memproses gambar.');
    }

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= MAX_SIGNATURE_DATA_URL_LENGTH && SAFE_DATA_URL_REGEX.test(pngUrl)) {
      return pngUrl;
    }

    const hasAlpha = canvasHasTransparency(ctx, width, height);
    if (!hasAlpha) {
      for (const quality of [0.92, 0.84, 0.75]) {
        const jpegUrl = canvas.toDataURL('image/jpeg', quality);
        if (jpegUrl.length <= MAX_SIGNATURE_DATA_URL_LENGTH && SAFE_DATA_URL_REGEX.test(jpegUrl)) {
          return jpegUrl;
        }
      }
    }
  }

  throw new Error(
    'Gambar masih terlalu besar untuk disimpan. Gunakan gambar tanda tangan/stempel yang lebih sederhana.'
  );
}

export interface ProcessedSignatureAsset {
  previewDataUrl: string;
  pdfDataUrl: string;
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
}

const processedCache = new Map<string, ProcessedSignatureAsset>();

function buildCacheKey(config: SignatureImageAssetConfig): string {
  return `${config.sourceDataUrl}|${config.removeWhiteSensitivity}|${config.autoCrop ? 1 : 0}|${config.opacity}`;
}

/**
 * Applies white-background removal (with anti-chroma ink protection), auto-crop,
 * and baked opacity PNG output for crisp PDF rendering & live preview.
 */
export async function processSignatureStampAsset(
  config: SignatureImageAssetConfig
): Promise<ProcessedSignatureAsset | null> {
  if (!config.sourceDataUrl) return null;

  const key = buildCacheKey(config);
  const cached = processedCache.get(key);
  if (cached) return cached;

  const img = await loadImageElement(config.sourceDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return null;

  srcCtx.clearRect(0, 0, w, h);
  srcCtx.drawImage(img, 0, 0, w, h);

  const imageData = srcCtx.getImageData(0, 0, w, h);
  const pixels = imageData.data;

  const sensitivity = clampNumber(config.removeWhiteSensitivity, 0, 100, 38);
  if (sensitivity > 0) {
    const t = sensitivity / 100;
    const cutoff = 252 - t * 96; // 252 -> ~156
    const feather = 22 + t * 18;

    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const a = pixels[i + 3];
      if (a === 0) continue;

      const maxCh = Math.max(r, g, b);
      const minCh = Math.min(r, g, b);
      const chroma = maxCh - minCh;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Protect colored ink (blue/red/purple stamps or blue pen) while removing neutral white/gray paper
      const whiteness = lum - chroma * 0.65;

      if (whiteness >= cutoff) {
        pixels[i + 3] = 0;
      } else if (whiteness >= cutoff - feather) {
        const factor = (cutoff - whiteness) / feather;
        pixels[i + 3] = Math.max(0, Math.min(255, Math.round(a * factor)));
      }
    }
    srcCtx.putImageData(imageData, 0, 0);
  }

  let cropX = 0;
  let cropY = 0;
  let cropW = w;
  let cropH = h;

  if (config.autoCrop) {
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const alpha = pixels[(y * w + x) * 4 + 3];
        if (alpha > 12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX >= minX && maxY >= minY) {
      const pad = 2;
      cropX = Math.max(0, minX - pad);
      cropY = Math.max(0, minY - pad);
      cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
      cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;

  outCtx.clearRect(0, 0, cropW, cropH);
  outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  const previewDataUrl = outCanvas.toDataURL('image/png');

  const opacityFraction = clampNumber(config.opacity, 10, 100, 100) / 100;
  let pdfDataUrl = previewDataUrl;

  if (opacityFraction < 0.999) {
    const pdfCanvas = document.createElement('canvas');
    pdfCanvas.width = cropW;
    pdfCanvas.height = cropH;
    const pdfCtx = pdfCanvas.getContext('2d');
    if (pdfCtx) {
      pdfCtx.clearRect(0, 0, cropW, cropH);
      pdfCtx.globalAlpha = opacityFraction;
      pdfCtx.drawImage(outCanvas, 0, 0);
      pdfDataUrl = pdfCanvas.toDataURL('image/png');
    }
  }

  const result: ProcessedSignatureAsset = {
    previewDataUrl,
    pdfDataUrl,
    widthPx: cropW,
    heightPx: cropH,
    aspectRatio: cropW / Math.max(1, cropH),
  };

  if (processedCache.size > 40) {
    const firstKey = processedCache.keys().next().value;
    if (firstKey) processedCache.delete(firstKey);
  }
  processedCache.set(key, result);
  return result;
}

export interface SignatureBoxMm {
  widthMm: number;
  heightMm: number;
  offsetXMm: number;
  offsetYMm: number;
}

/**
 * Shared physical mm geometry used identically by live HTML preview and jsPDF exports.
 */
export function computeSignatureBoxMm(
  config: SignatureImageAssetConfig,
  aspectRatio: number,
  kind: 'signature' | 'stamp'
): SignatureBoxMm {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;
  const scaleFactor = clampNumber(config.scale, 40, 200, 100) / 100;

  if (kind === 'stamp') {
    const maxW = 30 * scaleFactor;
    const maxH = 30 * scaleFactor;
    let widthMm = maxW;
    let heightMm = widthMm / safeAspect;
    if (heightMm > maxH) {
      heightMm = maxH;
      widthMm = heightMm * safeAspect;
    }
    return {
      widthMm,
      heightMm,
      offsetXMm: clampNumber(config.offsetX, -45, 45, 0),
      offsetYMm: clampNumber(config.offsetY, -45, 45, 0),
    };
  }

  const maxW = 36 * scaleFactor;
  const maxH = 18 * scaleFactor;
  let widthMm = maxW;
  let heightMm = widthMm / safeAspect;
  if (heightMm > maxH) {
    heightMm = maxH;
    widthMm = heightMm * safeAspect;
  }
  return {
    widthMm,
    heightMm,
    offsetXMm: clampNumber(config.offsetX, -45, 45, 0),
    offsetYMm: clampNumber(config.offsetY, -45, 45, 0),
  };
}
