import * as THREE from 'three';
import type {
  BoxAppearanceConfig,
  BoxAppearanceStore,
  BoxShapeStyle,
  BoxSurfacePattern,
} from '../../types/appearance';
import {
  resolveAssetUrl,
  resolveBoxAppearance,
} from '../../types/appearance';
import type {
  BoxCategory,
  LabelEdge,
  PlacedBox,
} from '../../types/milkrun';
import {
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_WIDTH,
} from '../../types/milkrun';

/**
 * ============================================================================
 * EXACT COORDINATE & 6-FACE MAPPING CONTRACT (Matches src/engine/ #18)
 * ============================================================================
 * Pallet Engine Coordinates:
 *   - pallet x ∈ [0, 1.10] m  ->  left: x = 0,          right: x + width = 1.10
 *   - pallet y ∈ [0, 1.20] m  ->  front: y = 0,         back: y + length = 1.20
 *   - pallet z ∈ [0, 1.10] m  ->  upright height above 0.13 m pallet deck
 *
 * Three.js Right-Handed World Space (+X right, +Y up, +Z toward viewer):
 *   - Three X = pallet_x - PALLET_WIDTH / 2        (left = -X, right = +X)
 *   - Three Y = PALLET_BASE_HEIGHT + pallet_z      (floor = 0, deck = 0.13, top <= 1.23)
 *   - Three Z = PALLET_LENGTH / 2 - pallet_y       (front y=0 -> +Z, back y=1.20 -> -Z)
 *
 * For THREE.BoxGeometry(box.width, box.height, box.length), Three.js assigns
 * the 6 material indices in exact order:
 *   0: +X (Right  -> pallet x + width = 1.10 -> labelEdge === 'right')
 *   1: -X (Left   -> pallet x = 0            -> labelEdge === 'left')
 *   2: +Y (Top    -> upright top face)
 *   3: -Y (Bottom -> resting face)
 *   4: +Z (Front  -> pallet y = 0            -> labelEdge === 'front')
 *   5: -Z (Back   -> pallet y + length = 1.20-> labelEdge === 'back')
 * ============================================================================
 */
export const LABEL_EDGE_TO_FACE_INDEX: Record<LabelEdge, number> = {
  right: 0, // +X
  left: 1, // -X
  front: 4, // +Z
  back: 5, // -Z
};

export interface PalletWorldPosition {
  x: number;
  y: number;
  z: number;
}

/**
 * Convert a PlacedBox (in engine pallet coords) to its centered Three.js position
 * relative to the pallet's center-bottom origin (0, 0, 0).
 */
export function placedBoxToThreeCenter(
  box: PlacedBox,
  extraZOffset = 0,
): PalletWorldPosition {
  return {
    x: box.x + box.width * 0.5 - PALLET_WIDTH * 0.5,
    y: PALLET_BASE_HEIGHT + extraZOffset + box.z + box.height * 0.5,
    z: PALLET_LENGTH * 0.5 - (box.y + box.length * 0.5),
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  } else if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return { r: 71, g: 85, b: 105 };
}

function shiftColor(hex: string, delta: number): string {
  const { r, g, b } = parseHexColor(hex);
  return `rgb(${clampByte(r + delta)}, ${clampByte(g + delta)}, ${clampByte(b + delta)})`;
}

function rgbaColor(hex: string, alpha: number): string {
  const { r, g, b } = parseHexColor(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isDarkHex(hex: string): boolean {
  const { r, g, b } = parseHexColor(hex);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 128;
}

function drawSurfacePattern(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  primaryColor: string,
  surfacePattern: BoxSurfacePattern,
  isTopFace: boolean,
): void {
  const dark = isDarkHex(primaryColor);

  if (surfacePattern === 'corrugated-cardboard') {
    // Subtle kraft grain + horizontal corrugated flute ribs
    ctx.fillStyle = shiftColor(primaryColor, isTopFace ? 14 : 0);
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? 'rgba(60, 32, 10, 0.09)' : 'rgba(255, 240, 215, 0.06)';
      ctx.fillRect(0, y, w, 4);
    }

    // Fine speckled kraft paper noise
    ctx.fillStyle = 'rgba(72, 40, 15, 0.08)';
    for (let i = 0; i < 160; i++) {
      const rx = (i * 73) % w;
      const ry = (i * 137) % h;
      ctx.fillRect(rx, ry, 3, 2);
    }

    if (isTopFace) {
      // Center carton flap seam + translucent kraft packing tape strip
      ctx.fillStyle = 'rgba(235, 208, 168, 0.42)';
      ctx.fillRect(0, h * 0.43, w, h * 0.14);
      ctx.strokeStyle = 'rgba(92, 52, 20, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();
    }
    return;
  }

  if (surfacePattern === 'reinforced-ribs') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, shiftColor(primaryColor, isTopFace ? 22 : 14));
    grad.addColorStop(1, shiftColor(primaryColor, isTopFace ? 4 : -14));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Molded vertical reinforcement ribs
    const ribCount = 7;
    const step = w / ribCount;
    for (let i = 1; i < ribCount; i++) {
      const x = i * step;
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(x - 3, h * 0.12, 3, h * 0.76);
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.fillRect(x, h * 0.12, 4, h * 0.76);
    }

    // Horizontal mid stiffening rail
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.fillRect(0, h * 0.48, w, 6);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.24)';
    ctx.fillRect(0, h * 0.48 - 3, w, 3);
    return;
  }

  // 'smooth-plastic'
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, shiftColor(primaryColor, isTopFace ? 24 : 16));
  grad.addColorStop(0.5, primaryColor);
  grad.addColorStop(1, shiftColor(primaryColor, -14));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle satin diagonal highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.55, 0);
  ctx.lineTo(w * 0.2, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
}

function drawShapeDetails(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  primaryColor: string,
  shapeStyle: BoxShapeStyle,
  isTopFace: boolean,
): void {
  const borderCol = shiftColor(primaryColor, -34);
  const rimHighlight = isDarkHex(primaryColor)
    ? 'rgba(255,255,255,0.16)'
    : 'rgba(255,255,255,0.34)';

  // Outer perimeter bevel
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  if (isTopFace) {
    // Stacking lip / recessed top deck frame
    ctx.strokeStyle = rimHighlight;
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    return;
  }

  // Top reinforced collar rim on side faces
  ctx.fillStyle = shiftColor(primaryColor, 18);
  ctx.fillRect(8, 8, w - 16, h * 0.1);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(8, 8 + h * 0.1, w - 16, 4);

  if (shapeStyle === 'handle-cutout') {
    // Ergonomic recessed handhold slot near top-center
    const slotW = w * 0.34;
    const slotH = h * 0.13;
    const sx = (w - slotW) * 0.5;
    const sy = h * 0.15;
    const r = slotH * 0.45;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx + r, sy);
    ctx.lineTo(sx + slotW - r, sy);
    ctx.quadraticCurveTo(sx + slotW, sy, sx + slotW, sy + r);
    ctx.lineTo(sx + slotW, sy + slotH - r);
    ctx.quadraticCurveTo(sx + slotW, sy + slotH, sx + slotW - r, sy + slotH);
    ctx.lineTo(sx + r, sy + slotH);
    ctx.quadraticCurveTo(sx, sy + slotH, sx, sy + slotH - r);
    ctx.lineTo(sx, sy + r);
    ctx.quadraticCurveTo(sx, sy, sx + r, sy);
    ctx.closePath();

    ctx.fillStyle = '#090d16';
    ctx.fill();
    ctx.strokeStyle = rimHighlight;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  } else if (shapeStyle === 'ribbed-crate') {
    // Industrial ventilated slatted crate cutouts in lower-mid panels
    const cols = 6;
    const marginX = w * 0.09;
    const usableW = w - marginX * 2;
    const gap = 8;
    const slotW = (usableW - gap * (cols - 1)) / cols;
    const slotY = h * 0.26;
    const slotH = h * 0.52;

    for (let i = 0; i < cols; i++) {
      const sx = marginX + i * (slotW + gap);
      // Dark vented recess
      ctx.fillStyle = 'rgba(7, 11, 20, 0.52)';
      ctx.fillRect(sx, slotY, slotW, slotH);
      ctx.strokeStyle = rimHighlight;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, slotY, slotW, slotH);
    }

    // Horizontal cross brace across slats
    ctx.fillStyle = shiftColor(primaryColor, 10);
    ctx.fillRect(marginX - 4, slotY + slotH * 0.45, usableW + 8, h * 0.08);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(
      marginX - 4,
      slotY + slotH * 0.45 + h * 0.08,
      usableW + 8,
      3,
    );
  } else {
    // 'solid' clean panel inset
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, h * 0.16, w - 36, h * 0.74);
  }
}

function drawBarcodeLabelOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  category: BoxCategory,
  sku: string,
  accentColor: string,
  showLabelBand: boolean,
  fromNextCycle: boolean,
): void {
  if (showLabelBand) {
    // Colored industrial accent band along lower portion of the front/label face
    ctx.fillStyle = accentColor;
    ctx.fillRect(8, h * 0.84, w - 16, h * 0.1);
  }

  // Crisp white shipping/barcode sticker centered on the outward labelEdge face
  const cardW = w * 0.72;
  const cardH = h * 0.52;
  const cx = (w - cardW) * 0.5;
  const cy = h * 0.25;

  // Soft shadow behind sticker
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(cx + 4, cy + 5, cardW, cardH);

  // Sticker body
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx, cy, cardW, cardH);
  ctx.strokeStyle = fromNextCycle ? '#d97706' : '#0f172a';
  ctx.lineWidth = fromNextCycle ? 6 : 4;
  ctx.strokeRect(cx, cy, cardW, cardH);

  // Top sticker header bar with accent color
  const headH = cardH * 0.28;
  ctx.fillStyle = fromNextCycle ? '#f59e0b' : accentColor;
  ctx.fillRect(cx + 2, cy + 2, cardW - 4, headH);

  // Category & FRONT badge text
  ctx.fillStyle = isDarkHex(fromNextCycle ? '#f59e0b' : accentColor)
    ? '#ffffff'
    : '#0f172a';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(category, cx + 12, cy + headH * 0.54);

  ctx.textAlign = 'right';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(
    fromNextCycle ? '★ NEXT CYCLE' : '▲ FRONT LABEL',
    cx + cardW - 10,
    cy + headH * 0.54,
  );

  // SKU text
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 22px "JetBrains Mono", monospace';
  const displaySku = sku.length > 14 ? `${sku.slice(0, 13)}…` : sku;
  ctx.fillText(displaySku, cx + cardW * 0.5, cy + headH + cardH * 0.22);

  // Barcode stripes
  const barAreaX = cx + 18;
  const barAreaW = cardW - 36;
  const barY = cy + headH + cardH * 0.36;
  const barH = cardH * 0.3;
  const pattern = [3, 1, 2, 1, 4, 2, 1, 3, 1, 2, 3, 1, 2, 4, 1, 2, 1, 3, 2];
  const totalUnits = pattern.reduce((a, b) => a + b, 0);
  const unitW = barAreaW / totalUnits;
  let cursor = barAreaX;
  for (let i = 0; i < pattern.length; i++) {
    const bw = pattern[i] * unitW;
    if (i % 2 === 0) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cursor, barY, Math.max(1.5, bw), barH);
    }
    cursor += bw;
  }
}

function drawNextCycleCornerFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 10;
  ctx.setLineDash([18, 12]);
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.restore();
}

export interface BoxMaterialOptions {
  category: BoxCategory;
  sku: string;
  labelEdge: LabelEdge;
  appearance: BoxAppearanceConfig;
  fromNextCycle?: boolean;
  dimmed?: boolean;
  highlighted?: boolean;
}

export class BoxTextureFactory {
  private readonly proceduralCache = new Map<string, THREE.CanvasTexture>();
  private readonly imageTextureCache = new Map<string, THREE.Texture>();
  private readonly failedUrls = new Set<string>();
  private readonly materialPool: THREE.Material[] = [];
  private readonly onTextureLoaded?: () => void;
  private disposed = false;

  constructor(onTextureLoaded?: () => void) {
    this.onTextureLoaded = onTextureLoaded;
  }

  private getProceduralTexture(
    key: string,
    drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ): THREE.CanvasTexture {
    const existing = this.proceduralCache.get(key);
    if (existing) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFn(ctx, canvas.width, canvas.height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;

    this.proceduralCache.set(key, texture);
    return texture;
  }

  /**
   * Loads an image URL onto a CanvasTexture seeded with a procedural fallback.
   * When the image finishes loading asynchronously, it draws onto the canvas
   * (preserving crisp frame/Next-Cycle accent), sets `needsUpdate = true`, and
   * notifies the scene via `onTextureLoaded`. If loading fails, it cleanly
   * keeps the procedural fallback without throwing or leaving black faces.
   */
  private getPhotoBackedTexture(
    rawUrl: string,
    fallbackKey: string,
    drawFallback: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    fromNextCycle: boolean,
    isFrontLabelFace: boolean,
    accentColor: string,
    showLabelBand: boolean,
  ): THREE.Texture {
    const resolved = resolveAssetUrl(rawUrl);
    if (!resolved || this.failedUrls.has(resolved)) {
      return this.getProceduralTexture(fallbackKey, drawFallback);
    }

    const cacheKey = `${resolved}|${fromNextCycle ? 'n' : 'c'}|${isFrontLabelFace ? 'f' : 's'}|${showLabelBand ? accentColor : 'nb'}`;
    const existing = this.imageTextureCache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFallback(ctx, canvas.width, canvas.height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    this.imageTextureCache.set(cacheKey, texture);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      const drawCtx = canvas.getContext('2d');
      if (!drawCtx) return;

      drawCtx.clearRect(0, 0, canvas.width, canvas.height);
      // Draw real photo filling the face cleanly
      drawCtx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // Subtle industrial edge border so stacked adjacent boxes stay crisp
      drawCtx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      drawCtx.lineWidth = 6;
      drawCtx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

      if (isFrontLabelFace && showLabelBand) {
        drawCtx.fillStyle = rgbaColor(accentColor, 0.85);
        drawCtx.fillRect(6, canvas.height - 24, canvas.width - 12, 18);
      }

      if (fromNextCycle) {
        drawNextCycleCornerFrame(drawCtx, canvas.width, canvas.height);
      }

      texture.needsUpdate = true;
      this.onTextureLoaded?.();
    };
    img.onerror = () => {
      this.failedUrls.add(resolved);
    };
    img.src = resolved;

    return texture;
  }

  /**
   * Create the 6-element MeshStandardMaterial array for THREE.BoxGeometry(w, h, l),
   * placing the Front/Label photo (or procedural barcode label) on the exact
   * outward `labelEdge` face and Side/Body photo (or procedural texture) on
   * the remaining side faces.
   */
  public createBoxMaterials(
    options: BoxMaterialOptions,
  ): THREE.MeshStandardMaterial[] {
    const {
      category,
      sku,
      labelEdge,
      appearance,
      fromNextCycle = false,
      dimmed = false,
      highlighted = false,
    } = options;

    const {
      primaryColor,
      accentColor,
      showLabelBand,
      shapeStyle,
      surfacePattern,
      frontImageUrl,
      sideImageUrl,
    } = appearance;

    const roughness =
      surfacePattern === 'corrugated-cardboard'
        ? 0.88
        : surfacePattern === 'reinforced-ribs'
          ? 0.62
          : 0.42;

    const drawSideFallback = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
    ) => {
      drawSurfacePattern(ctx, w, h, primaryColor, surfacePattern, false);
      drawShapeDetails(ctx, w, h, primaryColor, shapeStyle, false);
      if (showLabelBand) {
        ctx.fillStyle = rgbaColor(accentColor, 0.55);
        ctx.fillRect(8, h * 0.86, w - 16, h * 0.06);
      }
      if (fromNextCycle) {
        drawNextCycleCornerFrame(ctx, w, h);
      }
    };

    const drawFrontFallback = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
    ) => {
      drawSurfacePattern(ctx, w, h, primaryColor, surfacePattern, false);
      drawShapeDetails(ctx, w, h, primaryColor, shapeStyle, false);
      drawBarcodeLabelOverlay(
        ctx,
        w,
        h,
        category,
        sku,
        accentColor,
        showLabelBand,
        fromNextCycle,
      );
      if (fromNextCycle) {
        drawNextCycleCornerFrame(ctx, w, h);
      }
    };

    const drawTopFace = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
    ) => {
      drawSurfacePattern(ctx, w, h, primaryColor, surfacePattern, true);
      drawShapeDetails(ctx, w, h, primaryColor, shapeStyle, true);
      if (fromNextCycle) {
        drawNextCycleCornerFrame(ctx, w, h);
      }
    };

    const sideKey = `side|${primaryColor}|${accentColor}|${showLabelBand}|${shapeStyle}|${surfacePattern}|${fromNextCycle}`;
    const frontKey = `front|${category}|${sku}|${primaryColor}|${accentColor}|${showLabelBand}|${shapeStyle}|${surfacePattern}|${fromNextCycle}`;
    const topKey = `top|${primaryColor}|${shapeStyle}|${surfacePattern}|${fromNextCycle}`;

    const frontTex: THREE.Texture = frontImageUrl
      ? this.getPhotoBackedTexture(
          frontImageUrl,
          frontKey,
          drawFrontFallback,
          fromNextCycle,
          true,
          accentColor,
          showLabelBand,
        )
      : this.getProceduralTexture(frontKey, drawFrontFallback);

    const sideTex: THREE.Texture = sideImageUrl
      ? this.getPhotoBackedTexture(
          sideImageUrl,
          sideKey,
          drawSideFallback,
          fromNextCycle,
          false,
          accentColor,
          false,
        )
      : this.getProceduralTexture(sideKey, drawSideFallback);

    const topTex = this.getProceduralTexture(topKey, drawTopFace);

    const commonProps = {
      roughness,
      metalness: surfacePattern === 'smooth-plastic' ? 0.08 : 0.03,
      transparent: dimmed,
      opacity: dimmed ? 0.22 : 1,
      emissive: highlighted
        ? new THREE.Color('#38bdf8')
        : fromNextCycle
          ? new THREE.Color('#78350f')
          : new THREE.Color('#000000'),
      emissiveIntensity: highlighted ? 0.28 : fromNextCycle ? 0.08 : 0,
    };

    const frontMat = new THREE.MeshStandardMaterial({
      ...commonProps,
      map: frontTex,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      ...commonProps,
      map: sideTex,
    });
    const topMat = new THREE.MeshStandardMaterial({
      ...commonProps,
      map: topTex,
    });
    const bottomMat = new THREE.MeshStandardMaterial({
      ...commonProps,
      color: shiftColor(primaryColor, -28),
    });

    this.materialPool.push(frontMat, sideMat, topMat, bottomMat);

    const labelFaceIndex = LABEL_EDGE_TO_FACE_INDEX[labelEdge];

    // Order: [0: +X right, 1: -X left, 2: +Y top, 3: -Y bottom, 4: +Z front, 5: -Z back]
    const materials: THREE.MeshStandardMaterial[] = [
      sideMat,
      sideMat,
      topMat,
      bottomMat,
      sideMat,
      sideMat,
    ];
    materials[labelFaceIndex] = frontMat;
    return materials;
  }

  public createMaterialsForPlacedBox(
    box: PlacedBox,
    appearanceStore?: BoxAppearanceStore,
    opts?: { dimmed?: boolean; highlighted?: boolean },
  ): THREE.MeshStandardMaterial[] {
    const appearance = resolveBoxAppearance(
      box.category,
      box.sku,
      appearanceStore,
    );
    return this.createBoxMaterials({
      category: box.category,
      sku: box.sku,
      labelEdge: box.labelEdge,
      appearance,
      fromNextCycle: Boolean(box.fromNextCycle),
      dimmed: opts?.dimmed ?? false,
      highlighted: opts?.highlighted ?? false,
    });
  }

  /**
   * Build a realistic 0.13m tall 4-way wooden/composite industrial pallet base
   * centered at (0, 0, 0) spanning X:[-0.55..0.55], Y:[0..0.13], Z:[-0.60..0.60].
   */
  public createPalletBaseMesh(): THREE.Group {
    const group = new THREE.Group();
    const deckWood = new THREE.MeshStandardMaterial({
      color: '#c48f52',
      roughness: 0.85,
      metalness: 0.02,
    });
    const blockWood = new THREE.MeshStandardMaterial({
      color: '#8f5f2e',
      roughness: 0.9,
      metalness: 0.02,
    });
    this.materialPool.push(deckWood, blockWood);

    const deckH = 0.024;
    const runnerH = 0.022;
    const blockH = PALLET_BASE_HEIGHT - deckH - runnerH; // ~0.084m

    // 6 top deck planks along X (spaced along Z)
    const plankCount = 6;
    const plankDepth = 0.15;
    const plankGeo = new THREE.BoxGeometry(PALLET_WIDTH, deckH, plankDepth);
    for (let i = 0; i < plankCount; i++) {
      const z =
        -PALLET_LENGTH * 0.5 +
        plankDepth * 0.5 +
        (i / (plankCount - 1)) * (PALLET_LENGTH - plankDepth);
      const plank = new THREE.Mesh(plankGeo, deckWood);
      plank.position.set(0, PALLET_BASE_HEIGHT - deckH * 0.5, z);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }

    // 3 bottom runners along Z (at left, center, right X)
    const runnerWidth = 0.13;
    const runnerGeo = new THREE.BoxGeometry(runnerWidth, runnerH, PALLET_LENGTH);
    const xPositions = [
      -PALLET_WIDTH * 0.5 + runnerWidth * 0.5,
      0,
      PALLET_WIDTH * 0.5 - runnerWidth * 0.5,
    ];
    for (const rx of xPositions) {
      const runner = new THREE.Mesh(runnerGeo, blockWood);
      runner.position.set(rx, runnerH * 0.5, 0);
      runner.castShadow = true;
      runner.receiveShadow = true;
      group.add(runner);
    }

    // 9 support blocks (3 x 3 grid creating 4-way forklift entry pockets)
    const blockGeo = new THREE.BoxGeometry(runnerWidth, blockH, 0.14);
    const zPositions = [
      -PALLET_LENGTH * 0.5 + 0.07,
      0,
      PALLET_LENGTH * 0.5 - 0.07,
    ];
    for (const bx of xPositions) {
      for (const bz of zPositions) {
        const block = new THREE.Mesh(blockGeo, blockWood);
        block.position.set(bx, runnerH + blockH * 0.5, bz);
        block.castShadow = true;
        block.receiveShadow = true;
        group.add(block);
      }
    }

    return group;
  }

  public dispose(): void {
    this.disposed = true;
    for (const tex of this.proceduralCache.values()) {
      tex.dispose();
    }
    this.proceduralCache.clear();
    for (const tex of this.imageTextureCache.values()) {
      tex.dispose();
    }
    this.imageTextureCache.clear();
    for (const mat of this.materialPool) {
      mat.dispose();
    }
    this.materialPool.length = 0;
  }
}

/**
 * Helper to recursively dispose geometries inside a Three.js Object3D subtree.
 */
export function disposeObjectGeometries(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      const geo = obj.geometry;
      if (geo && !disposedGeos.has(geo)) {
        geo.dispose();
        disposedGeos.add(geo);
      }
    }
  });
}
