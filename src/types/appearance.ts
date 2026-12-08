import type { BoxCategory } from './milkrun';

/**
 * Extensible Box Appearance & Texture System (decoupled from src/engine/ calculations).
 * 100% pure 3D procedural models by default (optional user runtime photo uploads via localStorage).
 */

export type BoxShapeStyle = 'solid' | 'handle-cutout' | 'ribbed-crate';

export type BoxSurfacePattern =
  | 'smooth-plastic'
  | 'corrugated-cardboard'
  | 'reinforced-ribs';

export type BoxVisualModel = 'tp-box' | 'cb1-carton' | 'folding-crate' | 'sn1-tray';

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
  /** Pure 3D structural procedural visual model preset */
  visualModel?: BoxVisualModel;
  /** Bottom base color for two-part folding crates (e.g. '#1a1b1f' on FB1/FC1/FV1/FZ1) */
  baseColor?: string;
  /** Front/top folding rim bar color (e.g. '#f2d01e' yellow rim) */
  rimColor?: string;
  /** Side top rail color (e.g. '#1e1f24' black side rails on FZ1, '#f2d01e' on FB1/FC1/FV1) */
  sideRimColor?: string;
  /** Secondary body half color (e.g. '#1c1d20' black half on two-tone SN1 tray) */
  secondaryColor?: string;
  /** Optional user-uploaded Base64 data URL or custom asset path mapped onto outward labelEdge face */
  frontImageUrl?: string;
  /** Optional user-uploaded Base64 data URL or custom asset path mapped onto side/body faces */
  sideImageUrl?: string;
  updatedAt?: string;
}

export interface BoxAppearanceStore {
  version: 1;
  categoryOverrides: Partial<Record<BoxCategory, Partial<BoxAppearanceConfig>>>;
  skuOverrides: Record<string, Partial<BoxAppearanceConfig>>;
}

export const APPEARANCE_STORAGE_KEY = 'milk-run-box-appearance-v2';

export const BOX_SHAPE_OPTIONS: readonly BoxShapeOption[] = [
  {
    value: 'solid',
    labelTh: 'ทึบ (Solid)',
    labelEn: 'Solid Box',
    description: 'ผนังทึบทั้ง 4 ด้าน เหมาะสำหรับกล่องกระดาษ CB1 หรือถาดปิดทึบ',
  },
  {
    value: 'handle-cutout',
    labelTh: 'เจาะช่องมือจับ (Handle Cutout)',
    labelEn: 'Handle Cutout',
    description: 'มีช่องเจาะมือจับด้านข้างสำหรับยกและจัดเรียง',
  },
  {
    value: 'ribbed-crate',
    labelTh: 'ลังโปร่งมีซี่ (Ribbed Crate)',
    labelEn: 'Ribbed Crate',
    description: 'โครงสร้างลังมีสันเสริมความแข็งแรงรอบด้าน',
  },
] as const;

export const BOX_SURFACE_OPTIONS: readonly BoxSurfaceOption[] = [
  {
    value: 'smooth-plastic',
    labelTh: 'พลาสติกเรียบ (Smooth Plastic)',
    labelEn: 'Smooth Plastic',
    description: 'ผิวพลาสติกอุตสาหกรรมเรียบด้าน',
  },
  {
    value: 'corrugated-cardboard',
    labelTh: 'ลูกฟูกกระดาษ (Corrugated Cardboard)',
    labelEn: 'Corrugated Cardboard',
    description: 'ผิวกระดาษลูกฟูกสีคราฟท์พร้อมเทปปิดฝา',
  },
  {
    value: 'reinforced-ribs',
    labelTh: 'ลังพลาสติกมีสันเสริมแรง (Reinforced Ribs)',
    labelEn: 'Reinforced Ribs',
    description: 'ผิวลังหมุนเวียนมีโครงซี่และสันเสริมแรง',
  },
] as const;

/**
 * Pure 3D procedural container visual presets for all 7 container categories.
 */
export const DEFAULT_CATEGORY_APPEARANCES: Record<BoxCategory, BoxAppearanceConfig> = {
  BLACK: {
    primaryColor: '#3f434a',
    accentColor: '#f59e0b',
    showLabelBand: true,
    shapeStyle: 'ribbed-crate',
    surfacePattern: 'reinforced-ribs',
    visualModel: 'tp-box',
    baseColor: '#2a2d33',
    rimColor: '#4c5159',
    sideRimColor: '#4c5159',
  },
  CB1: {
    primaryColor: '#b98b4f',
    accentColor: '#7a562a',
    showLabelBand: true,
    shapeStyle: 'solid',
    surfacePattern: 'corrugated-cardboard',
    visualModel: 'cb1-carton',
  },
  FB1: {
    primaryColor: '#5b1a7a',
    accentColor: '#f2d01e',
    showLabelBand: true,
    shapeStyle: 'handle-cutout',
    surfacePattern: 'reinforced-ribs',
    visualModel: 'folding-crate',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#f2d01e',
  },
  FC1: {
    primaryColor: '#c978cc',
    accentColor: '#f2d01e',
    showLabelBand: true,
    shapeStyle: 'handle-cutout',
    surfacePattern: 'reinforced-ribs',
    visualModel: 'folding-crate',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#f2d01e',
  },
  FV1: {
    primaryColor: '#b842b4',
    accentColor: '#f2d01e',
    showLabelBand: true,
    shapeStyle: 'handle-cutout',
    surfacePattern: 'reinforced-ribs',
    visualModel: 'folding-crate',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#f2d01e',
  },
  FZ1: {
    primaryColor: '#e62e9c',
    accentColor: '#f2d01e',
    showLabelBand: true,
    shapeStyle: 'handle-cutout',
    surfacePattern: 'reinforced-ribs',
    visualModel: 'folding-crate',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#1e1f24',
  },
  SN1: {
    primaryColor: '#eab308',
    accentColor: '#1c1d20',
    showLabelBand: true,
    shapeStyle: 'solid',
    surfacePattern: 'smooth-plastic',
    visualModel: 'sn1-tray',
    secondaryColor: '#1c1d20',
    baseColor: '#1c1d20',
    rimColor: '#eab308',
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

type OptionalStringField =
  | 'baseColor'
  | 'rimColor'
  | 'sideRimColor'
  | 'secondaryColor'
  | 'frontImageUrl'
  | 'sideImageUrl';

function pickOptionalStringField(
  key: OptionalStringField,
  skuOv: Partial<BoxAppearanceConfig> | undefined,
  catOv: Partial<BoxAppearanceConfig> | undefined,
  base: BoxAppearanceConfig,
): string | undefined {
  if (skuOv && key in skuOv) {
    return normalizeOptionalString(skuOv[key]);
  }
  if (catOv && key in catOv) {
    return normalizeOptionalString(catOv[key]);
  }
  return normalizeOptionalString(base[key]);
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

  return {
    primaryColor: normalizeColor(skuOv?.primaryColor ?? catOv?.primaryColor, base.primaryColor),
    accentColor: normalizeColor(skuOv?.accentColor ?? catOv?.accentColor, base.accentColor),
    showLabelBand: skuOv?.showLabelBand ?? catOv?.showLabelBand ?? base.showLabelBand,
    shapeStyle: skuOv?.shapeStyle ?? catOv?.shapeStyle ?? base.shapeStyle,
    surfacePattern: skuOv?.surfacePattern ?? catOv?.surfacePattern ?? base.surfacePattern,
    visualModel: skuOv?.visualModel ?? catOv?.visualModel ?? base.visualModel,
    baseColor: pickOptionalStringField('baseColor', skuOv, catOv, base),
    rimColor: pickOptionalStringField('rimColor', skuOv, catOv, base),
    sideRimColor: pickOptionalStringField('sideRimColor', skuOv, catOv, base),
    secondaryColor: pickOptionalStringField('secondaryColor', skuOv, catOv, base),
    frontImageUrl: pickOptionalStringField('frontImageUrl', skuOv, catOv, base),
    sideImageUrl: pickOptionalStringField('sideImageUrl', skuOv, catOv, base),
    updatedAt: normalizeOptionalString(skuOv?.updatedAt ?? catOv?.updatedAt ?? base.updatedAt),
  };
}

/**
 * Resolve an asset URL so relative paths under `public/`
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
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetWidth, targetHeight);
          }

          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          const clampedQuality = Math.min(1, Math.max(0.3, quality));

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
