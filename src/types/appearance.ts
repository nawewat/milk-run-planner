import type { BoxCategory } from './milkrun';

/**
 * Extensible Box Appearance & Texture System (decoupled from src/engine/ calculations).
 * Supports per-category and per-SKU visual customization (colors, shape styles,
 * procedural surface patterns, and real-world photo textures mapped onto 3D faces).
 */

export type BoxShapeStyle = 'solid' | 'handle-cutout' | 'ribbed-crate';

export type BoxSurfacePattern =
  | 'smooth-plastic'
  | 'corrugated-cardboard'
  | 'reinforced-ribs';

export interface BoxShapeOption {
  value: BoxShapeStyle;
  labelTh: string;
  labelEn: string;
  description: string;
}

export interface BoxSurfaceOption {
  value: BoxSurfacePattern;
  labelTh: string;
  labelEn: string;
  description: string;
}

export interface BoxAppearanceConfig {
  primaryColor: string;
  accentColor: string;
  showLabelBand: boolean;
  shapeStyle: BoxShapeStyle;
  surfacePattern: BoxSurfacePattern;
  /** Base64 data URL or relative path under public/ (e.g. `assets/boxes/CB1-front.png`) mapped onto outward labelEdge face */
  frontImageUrl?: string;
  /** Base64 data URL or relative path under public/ mapped onto side/body faces */
  sideImageUrl?: string;
  updatedAt?: string;
}

export interface BoxAppearanceStore {
  version: 1;
  categoryOverrides: Partial<Record<BoxCategory, Partial<BoxAppearanceConfig>>>;
  skuOverrides: Record<string, Partial<BoxAppearanceConfig>>;
}

export const APPEARANCE_STORAGE_KEY = 'milk-run-box-appearance-v1';

export const BOX_SHAPE_OPTIONS: readonly BoxShapeOption[] = [
  {
    value: 'solid',
    labelTh: 'ทึบ (Solid)',
    labelEn: 'Solid Box',
    description: 'ผนังทึบทั้ง 4 ด้าน เหมาะสำหรับกล่องกระดาษลูกฟูกหรือกล่องพลาสติกปิดทึบ',
  },
  {
    value: 'handle-cutout',
    labelTh: 'เจาะช่องมือจับ (Handle Cutout)',
    labelEn: 'Handle Cutout',
    description: 'มีช่องเจาะมือจับด้านข้างสำหรับยกและจัดเรียงสินค้า',
  },
  {
    value: 'ribbed-crate',
    labelTh: 'ลังโปร่งมีซี่ (Ribbed Crate)',
    labelEn: 'Ribbed Crate',
    description: 'โครงสร้างลังอุตสาหกรรมมีซี่และสันเสริมความแข็งแรงรอบด้าน',
  },
] as const;

export const BOX_SURFACE_OPTIONS: readonly BoxSurfaceOption[] = [
  {
    value: 'smooth-plastic',
    labelTh: 'พลาสติกเรียบ (Smooth Plastic)',
    labelEn: 'Smooth Plastic',
    description: 'ผิวพลาสติกอุตสาหกรรมเรียบด้าน แสดงสีชัดเจน',
  },
  {
    value: 'corrugated-cardboard',
    labelTh: 'ลูกฟูกกระดาษ (Corrugated Cardboard)',
    labelEn: 'Corrugated Cardboard',
    description: 'ผิวกระดาษลูกฟูกคราฟท์ พร้อมรอยพับฝาและเทปปิดกล่อง',
  },
  {
    value: 'reinforced-ribs',
    labelTh: 'ลังพลาสติกมีสันเสริมแรง (Reinforced Ribs)',
    labelEn: 'Reinforced Ribs',
    description: 'ผิวลังหมุนเวียนมีโครงซี่และสันเสริมแรงรับน้ำหนักหลายชั้น',
  },
] as const;

export const DEFAULT_CATEGORY_APPEARANCES: Record<BoxCategory, BoxAppearanceConfig> = {
  BLACK: {
    primaryColor: '#1f2937',
    accentColor: '#f59e0b',
    showLabelBand: true,
    shapeStyle: 'ribbed-crate',
    surfacePattern: 'reinforced-ribs',
  },
  CB1: {
    primaryColor: '#c68b59',
    accentColor: '#7c4a21',
    showLabelBand: true,
    shapeStyle: 'solid',
    surfacePattern: 'corrugated-cardboard',
  },
  FB1: {
    primaryColor: '#2563eb',
    accentColor: '#93c5fd',
    showLabelBand: true,
    shapeStyle: 'handle-cutout',
    surfacePattern: 'reinforced-ribs',
  },
  SN1: {
    primaryColor: '#16a34a',
    accentColor: '#86efac',
    showLabelBand: true,
    shapeStyle: 'ribbed-crate',
    surfacePattern: 'reinforced-ribs',
  },
  FC1: {
    primaryColor: '#ea580c',
    accentColor: '#fdba74',
    showLabelBand: true,
    shapeStyle: 'handle-cutout',
    surfacePattern: 'smooth-plastic',
  },
  FV1: {
    primaryColor: '#9333ea',
    accentColor: '#d8b4fe',
    showLabelBand: true,
    shapeStyle: 'solid',
    surfacePattern: 'smooth-plastic',
  },
};

function normalizeOptionalString(value?: string): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeColor(candidate: string | undefined, fallback: string): string {
  const cleaned = normalizeOptionalString(candidate);
  return cleaned ?? fallback;
}

/**
 * Resolve effective appearance config for a box.
 * Precedence: skuOverrides[sku] > categoryOverrides[category] > DEFAULT_CATEGORY_APPEARANCES[category].
 */
export function resolveBoxAppearance(
  category: BoxCategory,
  sku: string,
  store?: BoxAppearanceStore,
): BoxAppearanceConfig {
  const base = DEFAULT_CATEGORY_APPEARANCES[category];
  const catOv = store?.categoryOverrides?.[category];
  const skuKey = sku.trim();
  const skuOv = skuKey ? store?.skuOverrides?.[skuKey] : undefined;

  const frontImageUrl =
    skuOv && 'frontImageUrl' in skuOv
      ? normalizeOptionalString(skuOv.frontImageUrl)
      : catOv && 'frontImageUrl' in catOv
        ? normalizeOptionalString(catOv.frontImageUrl)
        : normalizeOptionalString(base.frontImageUrl);

  const sideImageUrl =
    skuOv && 'sideImageUrl' in skuOv
      ? normalizeOptionalString(skuOv.sideImageUrl)
      : catOv && 'sideImageUrl' in catOv
        ? normalizeOptionalString(catOv.sideImageUrl)
        : normalizeOptionalString(base.sideImageUrl);

  return {
    primaryColor: normalizeColor(skuOv?.primaryColor ?? catOv?.primaryColor, base.primaryColor),
    accentColor: normalizeColor(skuOv?.accentColor ?? catOv?.accentColor, base.accentColor),
    showLabelBand: skuOv?.showLabelBand ?? catOv?.showLabelBand ?? base.showLabelBand,
    shapeStyle: skuOv?.shapeStyle ?? catOv?.shapeStyle ?? base.shapeStyle,
    surfacePattern: skuOv?.surfacePattern ?? catOv?.surfacePattern ?? base.surfacePattern,
    frontImageUrl,
    sideImageUrl,
    updatedAt: normalizeOptionalString(skuOv?.updatedAt ?? catOv?.updatedAt ?? base.updatedAt),
  };
}

/**
 * Resolve an asset URL so relative paths under `public/` (e.g. `assets/boxes/CB1-front.png`)
 * automatically prepend `import.meta.env.BASE_URL` for GitHub Pages (`/milk-run-planner/`).
 */
export function resolveAssetUrl(url?: string): string | undefined {
  const trimmed = normalizeOptionalString(url);
  if (!trimmed) {
    return undefined;
  }

  if (/^(data:|https?:\/\/|blob:)/i.test(trimmed)) {
    return trimmed;
  }

  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  // Idempotent: if already prefixed with a non-root BASE_URL, keep as-is
  if (normalizedBase !== '/' && trimmed.startsWith(normalizedBase)) {
    return trimmed;
  }

  const cleanRelative = trimmed.replace(/^\.?\//, '');
  return `${normalizedBase}${cleanRelative}`;
}

export function createEmptyAppearanceStore(): BoxAppearanceStore {
  return {
    version: 1,
    categoryOverrides: {},
    skuOverrides: {},
  };
}

export function loadAppearanceStore(): BoxAppearanceStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyAppearanceStore();
  }

  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) {
      return createEmptyAppearanceStore();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyAppearanceStore();
    }
    const candidate = parsed as Partial<BoxAppearanceStore>;
    if (candidate.version !== 1) {
      return createEmptyAppearanceStore();
    }

    return {
      version: 1,
      categoryOverrides:
        candidate.categoryOverrides && typeof candidate.categoryOverrides === 'object'
          ? candidate.categoryOverrides
          : {},
      skuOverrides:
        candidate.skuOverrides && typeof candidate.skuOverrides === 'object'
          ? candidate.skuOverrides
          : {},
    };
  } catch {
    return createEmptyAppearanceStore();
  }
}

export function saveAppearanceStore(
  store: BoxAppearanceStore,
): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, error: 'localStorage is not available in this environment.' };
  }

  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(store));
    return { ok: true };
  } catch (err: unknown) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014);

    if (isQuota) {
      return {
        ok: false,
        error:
          'พื้นที่จัดเก็บในเบราว์เซอร์ (localStorage) เต็ม กรุณาลบรูปภาพบางรายการหรือลดขนาดไฟล์ (Storage quota exceeded)',
      };
    }

    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกการตั้งค่ารูปลักษณ์กล่องได้ (Failed to save appearance settings)',
    };
  }
}

export function resetAppearanceStore(): BoxAppearanceStore {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors during reset
    }
  }
  return createEmptyAppearanceStore();
}

const VALID_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const VALID_IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;

export function isValidImageFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (mime && VALID_IMAGE_MIME_TYPES.has(mime)) {
    return true;
  }
  return VALID_IMAGE_EXTENSIONS.test(file.name);
}

function hasNonEmptyOverride(override?: Partial<BoxAppearanceConfig>): boolean {
  if (!override) {
    return false;
  }
  return Object.entries(override).some(([key, value]) => {
    if (key === 'updatedAt') {
      return false;
    }
    if (typeof value === 'string') {
      return value.trim().length > 0;
    }
    return value !== undefined;
  });
}

export function hasCustomAppearance(
  category: BoxCategory,
  sku: string | undefined,
  store: BoxAppearanceStore,
): boolean {
  const skuKey = sku?.trim();
  if (skuKey && hasNonEmptyOverride(store.skuOverrides[skuKey])) {
    return true;
  }
  return hasNonEmptyOverride(store.categoryOverrides[category]);
}

/**
 * Validate and compress an uploaded image file (.png/.jpg/.jpeg/.webp) onto an offscreen canvas
 * capped at `maxDimension` (default 512px) so localStorage stays compact and 3D textures stay crisp.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 512,
  quality = 0.82,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!isValidImageFile(file)) {
      reject(
        new Error(
          'รองรับเฉพาะไฟล์ภาพ .png, .jpg, .jpeg และ .webp เท่านั้น (Unsupported image format)',
        ),
      );
      return;
    }

    if (typeof FileReader === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Browser Canvas/FileReader API is unavailable.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้ (Failed to read image file)'));
    };

    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('ไฟล์ภาพว่างเปล่า (Empty image file)'));
        return;
      }

      const img = new Image();
      img.onerror = () => {
        reject(new Error('ไม่สามารถถอดรหัสภาพได้ กรุณาตรวจสอบไฟล์ (Failed to decode image)'));
      };

      img.onload = () => {
        try {
          const naturalWidth = img.naturalWidth || img.width;
          const naturalHeight = img.naturalHeight || img.height;
          if (naturalWidth <= 0 || naturalHeight <= 0) {
            reject(new Error('ขนาดภาพไม่ถูกต้อง (Invalid image dimensions)'));
            return;
          }

          const safeMax = Math.max(64, Math.floor(maxDimension));
          const scale = Math.min(1, safeMax / Math.max(naturalWidth, naturalHeight));
          const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
          const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('ไม่สามารถสร้าง Canvas 2D Context ได้'));
            return;
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';

          const isPng =
            file.type.toLowerCase() === 'image/png' || /\.png$/i.test(file.name);
          const isWebp =
            file.type.toLowerCase() === 'image/webp' || /\.webp$/i.test(file.name);

          if (!isPng && !isWebp) {
            // Fill opaque background for JPEG exports
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetWidth, targetHeight);
          }

          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          const clampedQuality = Math.min(1, Math.max(0.3, quality));

          // Prefer WebP for PNG/WebP (preserves alpha transparency with compact size), fallback to PNG
          if (isPng || isWebp) {
            const webpDataUrl = canvas.toDataURL('image/webp', clampedQuality);
            if (webpDataUrl.startsWith('data:image/webp')) {
              resolve(webpDataUrl);
              return;
            }
            resolve(canvas.toDataURL('image/png'));
            return;
          }

          resolve(canvas.toDataURL('image/jpeg', clampedQuality));
        } catch (err: unknown) {
          reject(
            err instanceof Error
              ? err
              : new Error('เกิดข้อผิดพลาดระหว่างบีบอัดภาพ (Image compression failed)'),
          );
        }
      };

      img.src = rawDataUrl;
    };

    reader.readAsDataURL(file);
  });
}
