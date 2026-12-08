import * as THREE from 'three';
import type {
  BoxAppearanceConfig,
  BoxAppearanceStore,
  BoxShapeStyle,
  BoxSurfacePattern,
  BoxVisualModel,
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
  BOX_CATEGORY_META,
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
 *   0: +X (Right  -> face dim: length × height -> labelEdge === 'right')
 *   1: -X (Left   -> face dim: length × height -> labelEdge === 'left')
 *   2: +Y (Top    -> face dim: width  × length -> upright top face)
 *   3: -Y (Bottom -> face dim: width  × length -> resting face)
 *   4: +Z (Front  -> face dim: width  × height -> labelEdge === 'front')
 *   5: -Z (Back   -> face dim: width  × height -> labelEdge === 'back')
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
  return 0.299 * r + 0.587 * g + 0.114 * b < 130;
}

/**
 * Compute proportional canvas pixel dimensions for a physical face (in meters)
 * so ribs, labels, and uploaded photos NEVER stretch on flat (SN1 0.09m) or wide boxes.
 * Base resolution ~600 px/m, keeping exact physical aspect ratio with crisp bounds.
 */
function computeFacePixelSize(
  faceWidthM: number,
  faceHeightM: number,
): { pxW: number; pxH: number } {
  const safeW = Math.max(0.05, faceWidthM);
  const safeH = Math.max(0.05, faceHeightM);
  const maxDim = Math.max(safeW, safeH);
  const targetMaxPx = Math.max(256, Math.min(768, Math.round(maxDim * 640)));
  const scale = targetMaxPx / maxDim;

  const snap8 = (v: number) => Math.max(96, Math.min(768, Math.round(v / 8) * 8));
  return {
    pxW: snap8(safeW * scale),
    pxH: snap8(safeH * scale),
  };
}

/**
 * Draw an image onto the canvas using aspect-preserving object-cover crop
 * so custom photos scale cleanly to ANY box W x L x H without warping.
 */
function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (iw <= 0 || ih <= 0) return;

  const imgRatio = iw / ih;
  const canvasRatio = canvasW / canvasH;

  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (imgRatio > canvasRatio) {
    sw = ih * canvasRatio;
    sx = (iw - sw) * 0.5;
  } else {
    sh = iw / canvasRatio;
    sy = (ih - sh) * 0.5;
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvasW, canvasH);
}

function drawNextCycleCornerFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const lw = Math.max(4, Math.round(Math.min(w, h) * 0.035));
  ctx.save();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = lw;
  ctx.setLineDash([lw * 2, lw * 1.4]);
  ctx.strokeRect(lw * 0.5, lw * 0.5, w - lw, h - lw);
  ctx.restore();
}

function drawBarcodeStripes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const pattern = [3, 1, 2, 1, 4, 2, 1, 3, 1, 2, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 3];
  const totalUnits = pattern.reduce((a, b) => a + b, 0);
  const unitW = w / totalUnits;
  let cursor = x;
  ctx.fillStyle = '#0f172a';
  for (let i = 0; i < pattern.length; i++) {
    const bw = pattern[i] * unitW;
    if (i % 2 === 0) {
      ctx.fillRect(cursor, y, Math.max(1.2, bw), h);
    }
    cursor += bw;
  }
}

function drawMiniQrBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  const cells = 7;
  const cell = size / cells;
  const matrix = [
    [1, 1, 1, 0, 1, 1, 1],
    [1, 0, 1, 1, 1, 0, 1],
    [1, 1, 1, 0, 1, 1, 1],
    [0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 1, 0, 1, 1],
    [1, 0, 1, 0, 1, 0, 1],
    [1, 1, 1, 0, 1, 1, 0],
  ];
  ctx.fillStyle = '#0f172a';
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      if (matrix[r][c] === 1) {
        ctx.fillRect(x + c * cell, y + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

function resolveVisualModel(
  category: BoxCategory,
  appearance: BoxAppearanceConfig,
): BoxVisualModel {
  if (appearance.visualModel) return appearance.visualModel;
  switch (category) {
    case 'BLACK':
      return 'tp-box';
    case 'CB1':
      return 'cb1-carton';
    case 'SN1':
      return 'sn1-tray';
    case 'FB1':
    case 'FC1':
    case 'FV1':
    case 'FZ1':
      return 'folding-crate';
  }
}

/**
 * ============================================================================
 * MODEL 1: TP-Box (BLACK / Photo 3)
 * Dark charcoal ribbed industrial returnable crate with recessed handholds,
 * clean label recess on labelEdge, and dark open-top interior on +Y.
 * ============================================================================
 */
function drawTpBoxFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  appearance: BoxAppearanceConfig,
  sku: string,
  role: 'front' | 'side' | 'top',
  fromNextCycle: boolean,
): void {
  const primary = appearance.primaryColor || '#3f434a';
  const rim = appearance.rimColor || shiftColor(primary, 14);
  const dark = shiftColor(primary, -22);
  const light = shiftColor(primary, 20);

  if (role === 'top') {
    // Open-top dark recessed interior with thick molded lip
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, h);

    const wall = Math.max(12, Math.round(Math.min(w, h) * 0.085));
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // Inner recessed cavity
    const grad = ctx.createLinearGradient(wall, wall, w - wall, h - wall);
    grad.addColorStop(0, shiftColor(primary, -34));
    grad.addColorStop(1, shiftColor(primary, -18));
    ctx.fillStyle = grad;
    ctx.fillRect(wall, wall, w - wall * 2, h - wall * 2);

    // Subtle interior bottom reinforcement grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    const step = Math.max(20, Math.round(Math.min(w, h) / 7));
    for (let x = wall + step; x < w - wall; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, wall);
      ctx.lineTo(x, h - wall);
      ctx.stroke();
    }
    for (let y = wall + step; y < h - wall; y += step) {
      ctx.beginPath();
      ctx.moveTo(wall, y);
      ctx.lineTo(w - wall, y);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 4;
    ctx.strokeRect(wall, wall, w - wall * 2, h - wall * 2);
    if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
    return;
  }

  // Side / Front faces of TP-Box
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, shiftColor(primary, 10));
  grad.addColorStop(1, shiftColor(primary, -14));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Top collar rim
  const rimH = Math.max(12, Math.round(h * 0.12));
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, w, rimH);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(0, rimH, w, Math.max(3, Math.round(h * 0.025)));

  // Bottom reinforcement lip
  const botH = Math.max(8, Math.round(h * 0.08));
  ctx.fillStyle = dark;
  ctx.fillRect(0, h - botH, w, botH);

  // Molded external vertical + horizontal structural ribs
  const ribCols = Math.max(5, Math.min(10, Math.round(w / 46)));
  const colStep = w / ribCols;
  for (let i = 1; i < ribCols; i++) {
    const rx = i * colStep;
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(rx - 3, rimH + 4, 3, h - rimH - botH - 8);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(rx, rimH + 4, 4, h - rimH - botH - 8);
  }
  // Mid horizontal belt rib
  const midY = Math.round(h * 0.52);
  ctx.fillStyle = light;
  ctx.fillRect(6, midY - 3, w - 12, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(6, midY + 1, w - 12, 4);

  // Recessed handhold cutout near top-center (honoring shapeStyle)
  if (appearance.shapeStyle !== 'solid') {
    const slotW = w * 0.28;
    const slotH = Math.max(10, h * 0.11);
    const sx = (w - slotW) * 0.5;
    const sy = rimH + Math.max(6, h * 0.05);
    ctx.fillStyle = '#0c0f14';
    ctx.fillRect(sx, sy, slotW, slotH);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, sy, slotW, slotH);
  }

  // Outer perimeter bevel
  ctx.strokeStyle = dark;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Label recess on front/labelEdge face
  if (role === 'front') {
    if (appearance.showLabelBand) {
      ctx.fillStyle = appearance.accentColor;
      ctx.fillRect(6, h - botH - Math.max(6, h * 0.05), w - 12, Math.max(5, h * 0.045));
    }
    const lw = Math.min(w * 0.62, Math.max(110, w * 0.56));
    const lh = Math.max(46, h * 0.42);
    const lx = (w - lw) * 0.5;
    const ly = h * 0.34;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = fromNextCycle ? '#d97706' : '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ly, lw, lh);

    const fontSize = Math.max(10, Math.min(18, Math.round(lh * 0.24)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('TP-Box', lx + 6, ly + 4);

    ctx.textAlign = 'right';
    ctx.fillStyle = fromNextCycle ? '#b45309' : '#1e40af';
    ctx.fillText(
      fromNextCycle ? 'NEXT' : sku.slice(0, 12),
      lx + lw - 6,
      ly + 4,
    );

    drawBarcodeStripes(
      ctx,
      lx + 8,
      ly + fontSize + 10,
      lw - 16,
      Math.max(12, lh - fontSize - 16),
    );
  }

  if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
}

/**
 * ============================================================================
 * MODEL 2: CB1 Corrugated Carton (Photo 4)
 * Closed kraft cardboard box with flute grain, top center sealing tape (+Y),
 * and EXACT dual white stickers on labelEdge (wide barcode label left-center
 * + smaller square QR/lot sticker upper-right).
 * ============================================================================
 */
function drawCb1CartonFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  appearance: BoxAppearanceConfig,
  sku: string,
  role: 'front' | 'side' | 'top',
  fromNextCycle: boolean,
): void {
  const kraft = appearance.primaryColor || '#b98b4f';

  ctx.fillStyle = shiftColor(kraft, role === 'top' ? 12 : 0);
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal corrugated kraft flute lines
  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle =
      y % 12 === 0 ? 'rgba(65, 36, 10, 0.08)' : 'rgba(255, 244, 224, 0.06)';
    ctx.fillRect(0, y, w, 3);
  }

  // Subtle organic paper speckles
  ctx.fillStyle = 'rgba(72, 40, 12, 0.09)';
  for (let i = 0; i < 140; i++) {
    ctx.fillRect((i * 67) % w, (i * 113) % h, 2, 2);
  }

  // Crisp cardboard corner creases
  ctx.strokeStyle = shiftColor(kraft, -30);
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  if (role === 'top') {
    // Closed carton flaps + center kraft/translucent packing tape
    const tapeH = Math.max(18, Math.round(h * 0.16));
    ctx.fillStyle = 'rgba(232, 206, 162, 0.56)';
    ctx.fillRect(0, (h - tapeH) * 0.5, w, tapeH);
    ctx.strokeStyle = 'rgba(92, 54, 20, 0.58)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    // Subtle printed handling icon corner
    ctx.strokeStyle = 'rgba(62, 34, 12, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, 26, 22);
    if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
    return;
  }

  // Top tape fold-over tab on side/front faces
  const tabW = Math.max(22, Math.round(w * 0.16));
  const tabH = Math.max(12, Math.round(h * 0.14));
  ctx.fillStyle = 'rgba(232, 206, 162, 0.45)';
  ctx.fillRect((w - tabW) * 0.5, 0, tabW, tabH);

  if (role === 'front') {
    // EXACT DUAL WHITE STICKERS matching Photo 4:
    // 1) Wide rectangular main shipping/barcode label on left-center
    const mainW = w * 0.54;
    const mainH = Math.max(46, h * 0.44);
    const mainX = w * 0.08;
    const mainY = h * 0.28;

    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(mainX + 2, mainY + 2, mainW, mainH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mainX, mainY, mainW, mainH);
    ctx.strokeStyle = fromNextCycle ? '#d97706' : '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(mainX, mainY, mainW, mainH);

    const fontPx = Math.max(10, Math.min(16, Math.round(mainH * 0.2)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`CB1  ${sku.slice(0, 10)}`, mainX + 6, mainY + 5);

    ctx.fillStyle = '#475569';
    ctx.font = `600 ${Math.max(8, fontPx - 3)}px sans-serif`;
    ctx.fillText(
      fromNextCycle ? '★ NEXT CYCLE PULL' : 'MILK RUN • TOP ONLY',
      mainX + 6,
      mainY + fontPx + 8,
    );

    drawBarcodeStripes(
      ctx,
      mainX + 6,
      mainY + fontPx * 2 + 12,
      mainW - 12,
      Math.max(12, mainH - fontPx * 2 - 18),
    );

    // 2) Smaller square QR / lot sticker on upper-right (matching Photo 4)
    const qrBoxSize = Math.max(36, Math.min(w * 0.24, h * 0.36));
    const qrX = w - qrBoxSize - w * 0.08;
    const qrY = h * 0.16;

    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(qrX + 2, qrY + 2, qrBoxSize, qrBoxSize);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX, qrY, qrBoxSize, qrBoxSize);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(qrX, qrY, qrBoxSize, qrBoxSize);

    const qrPad = Math.max(4, Math.round(qrBoxSize * 0.14));
    drawMiniQrBlock(
      ctx,
      qrX + qrPad,
      qrY + qrPad,
      qrBoxSize - qrPad * 2,
    );

    if (appearance.showLabelBand) {
      ctx.fillStyle = appearance.accentColor;
      ctx.fillRect(6, h - Math.max(8, h * 0.07), w - 12, Math.max(5, h * 0.045));
    }
  }

  if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
}

/**
 * ============================================================================
 * MODEL 3: Folding Crate (FB1, FC1, FV1, FZ1 — Photos 5–8)
 * - Thick black bottom base strip (~14% height) on all 4 sides
 * - Yellow folding lock bar + handhold on front/back (`rimColor`)
 * - Side top rail (`sideRimColor`: yellow on FB1/FC1/FV1, black on FZ1!)
 * - Ribbed corner pillars & vertical folding side wall grooves
 * - Frosted-white U-shaped card/label holder pocket on labelEdge
 * - Open-top dark-floored crate interior with colored inner walls on +Y
 * ============================================================================
 */
function drawFoldingCrateFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  category: BoxCategory,
  appearance: BoxAppearanceConfig,
  sku: string,
  role: 'front' | 'side' | 'top',
  isLabelAxisFace: boolean,
  fromNextCycle: boolean,
): void {
  const wallColor = appearance.primaryColor || '#5b1a7a';
  const baseColor = appearance.baseColor || '#1a1b1f';
  const frontRimColor = appearance.rimColor || '#f2d01e';
  const sideRimColor = appearance.sideRimColor || frontRimColor;

  if (role === 'top') {
    // Open-top dark-floored crate interior with colored inner walls + top rails
    const railT = Math.max(10, Math.round(Math.min(w, h) * 0.075));
    const innerWallT = Math.max(12, Math.round(Math.min(w, h) * 0.095));

    // Base fill: dark floor
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, w, h);

    // Inner floor grid pattern
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    const step = Math.max(16, Math.round(Math.min(w, h) / 8));
    for (let x = railT + innerWallT; x < w - railT - innerWallT; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, railT + innerWallT);
      ctx.lineTo(x, h - railT - innerWallT);
      ctx.stroke();
    }
    for (let y = railT + innerWallT; y < h - railT - innerWallT; y += step) {
      ctx.beginPath();
      ctx.moveTo(railT + innerWallT, y);
      ctx.lineTo(w - railT - innerWallT, y);
      ctx.stroke();
    }

    // Slanted colored inner walls framing the dark bottom floor
    ctx.strokeStyle = shiftColor(wallColor, -14);
    ctx.lineWidth = innerWallT;
    ctx.strokeRect(
      railT + innerWallT * 0.5,
      railT + innerWallT * 0.5,
      w - railT * 2 - innerWallT,
      h - railT * 2 - innerWallT,
    );

    // Outer top perimeter rails: front/back edges use frontRimColor, left/right use sideRimColor
    // Front & back top rails
    ctx.fillStyle = frontRimColor;
    ctx.fillRect(0, 0, w, railT);
    ctx.fillRect(0, h - railT, w, railT);
    // Left & right top rails
    ctx.fillStyle = sideRimColor;
    ctx.fillRect(0, railT, railT, h - railT * 2);
    ctx.fillRect(w - railT, railT, railT, h - railT * 2);

    // Crisp rim outline
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.strokeRect(railT, railT, w - railT * 2, h - railT * 2);

    if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
    return;
  }

  // Side / Front faces of Folding Crate
  const baseH = Math.max(14, Math.round(h * 0.15));
  const rimH = Math.max(14, Math.round(h * 0.14));
  const activeRim = isLabelAxisFace ? frontRimColor : sideRimColor;

  // Main colored crate wall
  const grad = ctx.createLinearGradient(0, rimH, 0, h - baseH);
  grad.addColorStop(0, shiftColor(wallColor, 14));
  grad.addColorStop(1, shiftColor(wallColor, -12));
  ctx.fillStyle = grad;
  ctx.fillRect(0, rimH, w, h - rimH - baseH);

  // Thick black bottom base strip (~15% height)
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, h - baseH, w, baseH);
  // Subtle molded foot ribs on black base
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let x = 14; x < w - 14; x += Math.max(24, Math.round(w / 8))) {
    ctx.fillRect(x, h - baseH + 3, 4, baseH - 6);
  }

  // Top folding rim bar (yellow on front/back; yellow on FB1/FC1/FV1 sides, black on FZ1 sides!)
  ctx.fillStyle = activeRim;
  ctx.fillRect(0, 0, w, rimH);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, rimH - 3, w, 3);

  // Ribbed corner pillars
  const pillarW = Math.max(12, Math.round(w * 0.08));
  ctx.fillStyle = shiftColor(wallColor, -18);
  ctx.fillRect(0, rimH, pillarW, h - rimH - baseH);
  ctx.fillRect(w - pillarW, rimH, pillarW, h - rimH - baseH);

  // Vertical folding panel ribs
  const ribCount = Math.max(4, Math.min(8, Math.round(w / 52)));
  const usableW = w - pillarW * 2;
  for (let i = 1; i < ribCount; i++) {
    const rx = pillarW + (i / ribCount) * usableW;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(rx - 2, rimH + 4, 2, h - rimH - baseH - 8);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(rx, rimH + 4, 3, h - rimH - baseH - 8);
  }

  // Ergonomic handhold cutout under top lock bar on front/back faces
  if (isLabelAxisFace || appearance.shapeStyle === 'handle-cutout') {
    const hw = Math.min(w * 0.34, 120);
    const hh = Math.max(10, Math.round(h * 0.1));
    const hx = (w - hw) * 0.5;
    const hy = rimH + Math.max(5, Math.round(h * 0.04));
    ctx.fillStyle = '#0f1218';
    ctx.fillRect(hx, hy, hw, hh);
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx, hy, hw, hh);
  }

  // Translucent frosted-white U-shaped card/label holder pocket on labelEdge face
  if (role === 'front') {
    const pw = Math.min(w * 0.56, Math.max(100, w * 0.5));
    const ph = Math.max(42, h * 0.42);
    const px = (w - pw) * 0.5;
    const py = rimH + Math.max(20, h * 0.2);

    // Frosted translucent pocket frame
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = fromNextCycle ? '#d97706' : '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    // U-shaped thumb cutout at top of pocket
    ctx.fillStyle = wallColor;
    ctx.beginPath();
    ctx.arc(px + pw * 0.5, py, Math.max(6, pw * 0.08), 0, Math.PI);
    ctx.fill();

    // Inner SKU barcode card
    const fontPx = Math.max(10, Math.min(16, Math.round(ph * 0.24)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(category, px + 6, py + 7);

    ctx.textAlign = 'right';
    ctx.fillStyle = fromNextCycle ? '#b45309' : '#334155';
    ctx.fillText(sku.slice(0, 10), px + pw - 6, py + 7);

    drawBarcodeStripes(
      ctx,
      px + 8,
      py + fontPx + 12,
      pw - 16,
      Math.max(10, ph - fontPx - 18),
    );
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
}

/**
 * ============================================================================
 * MODEL 4: SN1 Low-Profile Two-Tone Tray (Photo 9)
 * Split 50/50 between primaryColor (#eab308 yellow) and secondaryColor (#1c1d20 black),
 * thick flared upper lip, molded vertical exterior support ribs, open-top two-tone interior.
 * ============================================================================
 */
function drawSn1TrayFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  appearance: BoxAppearanceConfig,
  sku: string,
  role: 'front' | 'side' | 'top',
  faceIndex: number,
  fromNextCycle: boolean,
): void {
  const yellow = appearance.primaryColor || '#eab308';
  const black = appearance.secondaryColor || '#1c1d20';

  if (role === 'top') {
    // Two-tone open-top recessed tray split 50/50 along Z (front half yellow, back half black)
    const lip = Math.max(12, Math.round(Math.min(w, h) * 0.095));

    // Back half (top of canvas) black, front half (bottom of canvas) yellow
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, w, h * 0.5);
    ctx.fillStyle = yellow;
    ctx.fillRect(0, h * 0.5, w, h * 0.5);

    // Recessed inner tray floor
    ctx.fillStyle = shiftColor(black, 14);
    ctx.fillRect(lip, lip, w - lip * 2, h * 0.5 - lip);
    ctx.fillStyle = shiftColor(yellow, -18);
    ctx.fillRect(lip, h * 0.5, w - lip * 2, h * 0.5 - lip);

    // Center molded joint seam
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, h * 0.5 - 2, w, 4);

    // Inner bevel shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(lip, lip, w - lip * 2, h - lip * 2);

    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
    return;
  }

  // Side / Front faces of SN1:
  // Front (+Z = 4): bright yellow; Back (-Z = 5): matte black; Left/Right (0, 1): 50/50 split!
  const lipH = Math.max(10, Math.round(h * 0.22));
  if (faceIndex === 4) {
    ctx.fillStyle = yellow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = shiftColor(yellow, 18);
    ctx.fillRect(0, 0, w, lipH);
  } else if (faceIndex === 5) {
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = shiftColor(black, 18);
    ctx.fillRect(0, 0, w, lipH);
  } else {
    // 50/50 split matching top face seam
    const leftHalf = faceIndex === 0 ? yellow : black;
    const rightHalf = faceIndex === 0 ? black : yellow;
    ctx.fillStyle = leftHalf;
    ctx.fillRect(0, 0, w * 0.5, h);
    ctx.fillStyle = rightHalf;
    ctx.fillRect(w * 0.5, 0, w * 0.5, h);

    ctx.fillStyle = shiftColor(leftHalf, 16);
    ctx.fillRect(0, 0, w * 0.5, lipH);
    ctx.fillStyle = shiftColor(rightHalf, 16);
    ctx.fillRect(w * 0.5, 0, w * 0.5, lipH);
  }

  // Under-lip shadow line
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(0, lipH, w, Math.max(3, Math.round(h * 0.05)));

  // Molded vertical exterior support ribs
  const ribCount = Math.max(6, Math.round(w / 34));
  for (let i = 1; i < ribCount; i++) {
    const rx = (i / ribCount) * w;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(rx, lipH + 2, 3, h - lipH - 4);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(rx - 2, lipH + 2, 2, h - lipH - 4);
  }

  // Compact high-contrast barcode label strip on outward labelEdge (fits even 0.09m tray!)
  if (role === 'front') {
    const lw = Math.min(w * 0.52, 180);
    const lh = Math.max(24, h * 0.56);
    const lx = (w - lw) * 0.5;
    const ly = lipH + (h - lipH - lh) * 0.5;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = fromNextCycle ? '#d97706' : '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(lx, ly, lw, lh);

    const fontPx = Math.max(9, Math.min(13, Math.round(lh * 0.36)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`SN1 ${sku.slice(0, 8)}`, lx + 5, ly + lh * 0.34);

    drawBarcodeStripes(
      ctx,
      lx + 5,
      ly + lh * 0.56,
      lw - 10,
      Math.max(6, lh * 0.34),
    );
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.38)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(1, 1, w - 2, h - 2);
  if (fromNextCycle) drawNextCycleCornerFrame(ctx, w, h);
}

/**
 * Overlay subtle surface pattern overrides when user customizes surfacePattern
 * in Appearance Studio away from the model's default.
 */
function applyCustomSurfaceOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  surfacePattern: BoxSurfacePattern,
  shapeStyle: BoxShapeStyle,
  primaryColor: string,
): void {
  if (surfacePattern === 'smooth-plastic') {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.45, 0);
    ctx.lineTo(w * 0.15, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  } else if (shapeStyle === 'ribbed-crate') {
    ctx.strokeStyle = isDarkHex(primaryColor)
      ? 'rgba(255,255,255,0.08)'
      : 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }
}

export interface BoxMaterialOptions {
  category: BoxCategory;
  sku: string;
  labelEdge: LabelEdge;
  appearance: BoxAppearanceConfig;
  width?: number;
  length?: number;
  height?: number;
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
    pxW: number,
    pxH: number,
    drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ): THREE.CanvasTexture {
    const fullKey = `${key}|${pxW}x${pxH}`;
    const existing = this.proceduralCache.get(fullKey);
    if (existing) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFn(ctx, canvas.width, canvas.height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;

    this.proceduralCache.set(fullKey, texture);
    return texture;
  }

  private getPhotoBackedTexture(
    rawUrl: string,
    fallbackKey: string,
    pxW: number,
    pxH: number,
    drawFallback: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    fromNextCycle: boolean,
    isFrontLabelFace: boolean,
    accentColor: string,
    showLabelBand: boolean,
  ): THREE.Texture {
    const resolved = resolveAssetUrl(rawUrl);
    if (!resolved || this.failedUrls.has(resolved)) {
      return this.getProceduralTexture(fallbackKey, pxW, pxH, drawFallback);
    }

    const cacheKey = `${resolved}|${pxW}x${pxH}|${fromNextCycle ? 'n' : 'c'}|${isFrontLabelFace ? 'f' : 's'}|${showLabelBand ? accentColor : 'nb'}`;
    const existing = this.imageTextureCache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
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
      drawImageCover(drawCtx, img, canvas.width, canvas.height);

      drawCtx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      drawCtx.lineWidth = 4;
      drawCtx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

      if (isFrontLabelFace && showLabelBand) {
        const bandH = Math.max(8, Math.round(canvas.height * 0.07));
        drawCtx.fillStyle = rgbaColor(accentColor, 0.85);
        drawCtx.fillRect(4, canvas.height - bandH - 3, canvas.width - 8, bandH);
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

  public createBoxMaterials(
    options: BoxMaterialOptions,
  ): THREE.MeshStandardMaterial[] {
    const {
      category,
      sku,
      labelEdge,
      appearance,
      width = 0.45,
      length = 0.35,
      height = 0.25,
      fromNextCycle = false,
      dimmed = false,
      highlighted = false,
    } = options;

    const model = resolveVisualModel(category, appearance);
    const labelFaceIndex = LABEL_EDGE_TO_FACE_INDEX[labelEdge];
    const oppositeFaceIndex =
      labelFaceIndex === 0
        ? 1
        : labelFaceIndex === 1
          ? 0
          : labelFaceIndex === 4
            ? 5
            : 4;

    const roughness =
      model === 'cb1-carton' || appearance.surfacePattern === 'corrugated-cardboard'
        ? 0.88
        : appearance.surfacePattern === 'reinforced-ribs'
          ? 0.58
          : 0.42;

    const commonProps = {
      roughness,
      metalness: appearance.surfacePattern === 'smooth-plastic' ? 0.08 : 0.03,
      transparent: dimmed,
      opacity: dimmed ? 0.22 : 1,
      emissive: highlighted
        ? new THREE.Color('#38bdf8')
        : fromNextCycle
          ? new THREE.Color('#78350f')
          : new THREE.Color('#000000'),
      emissiveIntensity: highlighted ? 0.28 : fromNextCycle ? 0.08 : 0,
    };

    // Physical dimensions per BoxGeometry face index:
    // 0 (+X right), 1 (-X left): length x height
    // 2 (+Y top), 3 (-Y bottom): width x length
    // 4 (+Z front), 5 (-Z back): width x height
    const faceDims: Array<[number, number]> = [
      [length, height],
      [length, height],
      [width, length],
      [width, length],
      [width, height],
      [width, height],
    ];

    const styleSig = `${model}|${category}|${appearance.primaryColor}|${appearance.accentColor}|${appearance.baseColor ?? ''}|${appearance.rimColor ?? ''}|${appearance.sideRimColor ?? ''}|${appearance.secondaryColor ?? ''}|${appearance.showLabelBand}|${appearance.shapeStyle}|${appearance.surfacePattern}|${fromNextCycle}`;

    const buildFaceTexture = (faceIdx: number): THREE.Texture => {
      const [fw, fh] = faceDims[faceIdx];
      const { pxW, pxH } = computeFacePixelSize(fw, fh);
      const isFront = faceIdx === labelFaceIndex;
      const isTop = faceIdx === 2;
      const role: 'front' | 'side' | 'top' = isTop
        ? 'top'
        : isFront
          ? 'front'
          : 'side';
      const isLabelAxis =
        faceIdx === labelFaceIndex || faceIdx === oppositeFaceIndex;

      const drawProcedural = (
        ctx: CanvasRenderingContext2D,
        cw: number,
        ch: number,
      ) => {
        if (model === 'tp-box') {
          drawTpBoxFace(ctx, cw, ch, appearance, sku, role, fromNextCycle);
        } else if (model === 'cb1-carton') {
          drawCb1CartonFace(ctx, cw, ch, appearance, sku, role, fromNextCycle);
        } else if (model === 'folding-crate') {
          drawFoldingCrateFace(
            ctx,
            cw,
            ch,
            category,
            appearance,
            sku,
            role,
            isLabelAxis,
            fromNextCycle,
          );
        } else {
          drawSn1TrayFace(
            ctx,
            cw,
            ch,
            appearance,
            sku,
            role,
            faceIdx,
            fromNextCycle,
          );
        }
        applyCustomSurfaceOverlay(
          ctx,
          cw,
          ch,
          appearance.surfacePattern,
          appearance.shapeStyle,
          appearance.primaryColor,
        );
      };

      const baseKey = `${styleSig}|${role}|${isFront ? sku : ''}|${model === 'sn1-tray' ? faceIdx : isLabelAxis ? 'la' : 'sa'}`;

      if (isFront && appearance.frontImageUrl) {
        return this.getPhotoBackedTexture(
          appearance.frontImageUrl,
          baseKey,
          pxW,
          pxH,
          drawProcedural,
          fromNextCycle,
          true,
          appearance.accentColor,
          appearance.showLabelBand,
        );
      }

      if (!isTop && !isFront && appearance.sideImageUrl) {
        return this.getPhotoBackedTexture(
          appearance.sideImageUrl,
          baseKey,
          pxW,
          pxH,
          drawProcedural,
          fromNextCycle,
          false,
          appearance.accentColor,
          false,
        );
      }

      return this.getProceduralTexture(baseKey, pxW, pxH, drawProcedural);
    };

    const bottomColor =
      appearance.baseColor ||
      shiftColor(
        appearance.primaryColor || BOX_CATEGORY_META[category].color,
        -28,
      );
    const bottomMat = new THREE.MeshStandardMaterial({
      ...commonProps,
      color: bottomColor,
    });
    this.materialPool.push(bottomMat);

    const materials: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 6; i++) {
      if (i === 3) {
        materials.push(bottomMat);
      } else {
        const mat = new THREE.MeshStandardMaterial({
          ...commonProps,
          map: buildFaceTexture(i),
        });
        this.materialPool.push(mat);
        materials.push(mat);
      }
    }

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
      width: box.width,
      length: box.length,
      height: box.height,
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
    const blockH = PALLET_BASE_HEIGHT - deckH - runnerH;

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
