export const MAX_LOGO_FILE_BYTES = 5 * 1024 * 1024; // 5 MB raw upload limit
export const MAX_LOGO_SVG_BYTES = 64 * 1024; // 64 KB SVG limit
export const MAX_LOGO_DIMENSION_PX = 280;
export const ALLOWED_LOGO_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
] as const;

export interface LogoValidationResult {
  ok: boolean;
  error?: string;
}

/**
 * Pure validation helper for company logo uploads so it can be unit tested
 * without a browser DOM.
 */
export function validateLogoFileMeta(input: {
  type: string;
  size: number;
}): LogoValidationResult {
  const normalizedType = input.type.trim().toLowerCase();
  if (
    !ALLOWED_LOGO_MIME_TYPES.includes(
      normalizedType as (typeof ALLOWED_LOGO_MIME_TYPES)[number],
    )
  ) {
    return {
      ok: false,
      error: 'يرجى اختيار صورة بصيغة PNG أو JPG أو WebP أو GIF أو SVG.',
    };
  }
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return {
      ok: false,
      error: 'ملف الشعار فارغ أو غير صالح.',
    };
  }
  if (normalizedType === 'image/svg+xml' && input.size > MAX_LOGO_SVG_BYTES) {
    return {
      ok: false,
      error: 'حجم ملف SVG كبير جداً (الحد الأقصى 64 كيلوبايت).',
    };
  }
  if (input.size > MAX_LOGO_FILE_BYTES) {
    return {
      ok: false,
      error: 'حجم الصورة كبير جداً (الحد الأقصى 5 ميجابايت).',
    };
  }
  return { ok: true };
}

/**
 * Normalizes a company name for display and storage (trimmed, max 100 chars).
 */
export function sanitizeCompanyName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 100);
}

/**
 * Checks whether a stored logo data URL is a safe image data URI before
 * rendering it inside an <img> tag.
 */
export function isSafeLogoDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(
    value,
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة.'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر معالجة ملف الصورة.'));
    img.src = src;
  });
}

/**
 * Validates, resizes, and compresses a company logo file client-side into a
 * lightweight data URL suitable for localStorage and crisp header/print output.
 */
export async function processCompanyLogoFile(file: File): Promise<string> {
  const validation = validateLogoFileMeta({ type: file.type, size: file.size });
  if (!validation.ok) {
    throw new Error(validation.error ?? 'ملف الشعار غير صالح.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const normalizedType = file.type.trim().toLowerCase();

  // Keep compact vector SVGs crisp (always rendered strictly via <img>)
  if (normalizedType === 'image/svg+xml') {
    if (!isSafeLogoDataUrl(rawDataUrl)) {
      throw new Error('ملف SVG غير صالح.');
    }
    return rawDataUrl;
  }

  const img = await loadImage(rawDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('تعذر تحديد أبعاد الصورة.');
  }

  const scale = Math.min(1, MAX_LOGO_DIMENSION_PX / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر معالجة الصورة في المتصفح.');
  }
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Preserve transparency with PNG for PNG/GIF/WebP; fall back to WebP if too large
  const preferPng =
    normalizedType === 'image/png' || normalizedType === 'image/gif';
  let compressed = canvas.toDataURL(
    preferPng ? 'image/png' : 'image/webp',
    preferPng ? undefined : 0.88,
  );
  if (compressed.length > 160_000) {
    compressed = canvas.toDataURL('image/webp', 0.8);
  }
  if (!isSafeLogoDataUrl(compressed)) {
    throw new Error('تعذر حفظ الشعار بعد المعالجة.');
  }
  return compressed;
}
