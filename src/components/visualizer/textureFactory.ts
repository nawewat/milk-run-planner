import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rackColors, rackFrame } from './rackModel';
import { isRackType } from '../../types/rack';
import { getVehicleFloorSettings, PLASTIC_PALLET_COLOR } from '../../types/milkrun';
import type {
  LabelEdge,
  PalletPlan,
  PalletSettings,
  PlacedBox,
} from '../../types/milkrun';

/**
 * ============================================================================
 * PHASE 6 THREE.JS COORDINATE & 6-FACE MAPPING CONTRACT
 * ============================================================================
 * Pallet / Floor-Zone Engine Coordinates:
 *   - pallet x ∈ [0, palletWidth]   -> left: x = 0,          right: x + width = palletWidth
 *   - pallet y ∈ [0, palletLength]  -> front: y = 0,         back: y + length = palletLength
 *   - pallet z ∈ [0, netHeight]     -> upright height above baseY (0.13m or 0m floor-load)
 *
 * Three.js Right-Handed World Space (+X right, +Y up, +Z toward viewer):
 *   - Three X = pallet_x - palletWidth / 2
 *   - Three Y = baseY + pallet_z
 *   - Three Z = palletLength / 2 - pallet_y
 *
 * For THREE.BoxGeometry(box.width, box.height, box.length):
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

/**
 * Returns the effective PalletSettings for a specific PalletPlan:
 * for 4W direct floor-load plans (isFloorZone === true), maps to truck4W dims with 0m base.
 */
export function getEffectiveSettingsForPlan(
  pallet: PalletPlan | null | undefined,
  settings: PalletSettings,
): PalletSettings {
  if (pallet?.isFloorZone || settings.vehicleType === '4w') return getVehicleFloorSettings(settings);
  return settings;
}

export function getEffectiveBaseHeight(settings: PalletSettings): number {
  return settings.usePalletBase ? Math.max(0, settings.palletBaseHeight) : 0;
}

export function placedBoxToThreeCenter(
  box: PlacedBox,
  settings: PalletSettings,
  extraZOffset = 0,
): PalletWorldPosition {
  const baseH = getEffectiveBaseHeight(settings);
  return {
    x: box.x + box.width * 0.5 - settings.palletWidth * 0.5,
    y: baseH + extraZOffset + box.z + box.height * 0.5,
    z: settings.palletLength * 0.5 - (box.y + box.length * 0.5),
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

export function getContrastTextColor(hex: string): string {
  const { r, g, b } = parseHexColor(hex);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum < 145 ? '#ffffff' : '#0f172a';
}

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

function drawMovedAccentFrame(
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
        ctx.fillRect(
          x + c * cell,
          y + r * cell,
          Math.ceil(cell),
          Math.ceil(cell),
        );
      }
    }
  }
}

type ProceduralStyleKind = 'carton' | 'returnable' | 'crate' | 'pp';

function inferStyleKind(
  boxType: string,
  noPalletStack: boolean,
): ProceduralStyleKind {
  const upper = boxType.trim().toUpperCase();
  // PP-Box: light-blue corrugated plastic box with taped edges.
  if (upper.includes('PP')) return 'pp';
  if (upper.includes('CB') || upper.includes('CARTON')) {
    return 'carton';
  }
  if (upper.includes('TP') || !noPalletStack) {
    return 'returnable';
  }
  return 'crate';
}

function drawCartonFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  rimColor: string | undefined,
  baseColor: string | undefined,
  boxNo: string,
  fgCode: string,
  role: 'front' | 'side' | 'top',
  isMoved: boolean,
): void {
  ctx.fillStyle = shiftColor(color, role === 'top' ? 12 : 0);
  ctx.fillRect(0, 0, w, h);

  // Corrugated horizontal flute texture
  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle =
      y % 12 === 0 ? 'rgba(65, 36, 10, 0.08)' : 'rgba(255, 244, 224, 0.06)';
    ctx.fillRect(0, y, w, 3);
  }
  ctx.fillStyle = 'rgba(72, 40, 12, 0.08)';
  for (let i = 0; i < 120; i++) {
    ctx.fillRect((i * 67) % w, (i * 113) % h, 2, 2);
  }

  if (role !== 'top') {
    if (rimColor) {
      const topStrip = Math.max(8, Math.round(h * 0.09));
      ctx.fillStyle = rimColor;
      ctx.fillRect(0, 0, w, topStrip);
    }
    if (baseColor) {
      const botStrip = Math.max(8, Math.round(h * 0.09));
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, h - botStrip, w, botStrip);
    }
  }

  ctx.strokeStyle = shiftColor(color, -32);
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  if (role === 'top') {
    if (rimColor) {
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = Math.max(6, Math.round(Math.min(w, h) * 0.04));
      ctx.strokeRect(3, 3, w - 6, h - 6);
    }
    const tapeH = Math.max(16, Math.round(h * 0.16));
    ctx.fillStyle = 'rgba(232, 206, 162, 0.56)';
    ctx.fillRect(0, (h - tapeH) * 0.5, w, tapeH);
    ctx.strokeStyle = 'rgba(92, 54, 20, 0.58)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();
    if (isMoved) drawMovedAccentFrame(ctx, w, h);
    return;
  }

  // Sealing tape folded over the top edge, running the full width of each side.
  const tapeH = Math.max(10, Math.round(h * 0.17));
  ctx.fillStyle = 'rgba(240, 222, 190, 0.78)';
  ctx.fillRect(0, 0, w, tapeH);
  ctx.fillStyle = 'rgba(92, 54, 20, 0.22)';
  ctx.fillRect(0, tapeH, w, 2);

  if (role === 'front') {
    // Large shipping label on the left, small square label on the right.
    const mainW = w * 0.5;
    const mainH = Math.max(40, h * 0.44);
    const mainX = w * 0.08;
    const mainY = Math.max(tapeH + 6, h * 0.4);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mainX, mainY, mainW, mainH);
    ctx.strokeStyle = isMoved ? '#d97706' : '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(mainX, mainY, mainW, mainH);

    const fontPx = Math.max(10, Math.min(16, Math.round(mainH * 0.22)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(boxNo.slice(0, 12), mainX + 6, mainY + 4);

    ctx.fillStyle = '#475569';
    ctx.font = `600 ${Math.max(8, fontPx - 2)}px "JetBrains Mono", monospace`;
    ctx.fillText(fgCode.slice(0, 14), mainX + 6, mainY + fontPx + 6);

    drawBarcodeStripes(
      ctx,
      mainX + 6,
      mainY + fontPx * 2 + 10,
      mainW - 12,
      Math.max(10, mainH - fontPx * 2 - 15),
    );

    const qrSize = Math.max(28, Math.min(w * 0.2, h * 0.32));
    const qrX = w - qrSize - w * 0.12;
    const qrY = mainY + (mainH - qrSize) * 0.5;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX, qrY, qrSize, qrSize);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(qrX, qrY, qrSize, qrSize);

    const pad = Math.max(4, Math.round(qrSize * 0.14));
    drawMiniQrBlock(ctx, qrX + pad, qrY + pad, qrSize - pad * 2);
  }

  if (isMoved) drawMovedAccentFrame(ctx, w, h);
}

function drawReturnablePlasticFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  rimColor: string | undefined,
  baseColor: string | undefined,
  boxNo: string,
  fgCode: string,
  role: 'front' | 'side' | 'top',
  isMoved: boolean,
  isShortEnd = false,
): void {
  const rim = rimColor || shiftColor(color, 16);
  const dark = baseColor || shiftColor(color, -24);
  const light = shiftColor(color, 20);

  if (role === 'top') {
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, h);

    const wall = Math.max(12, Math.round(Math.min(w, h) * 0.085));
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    const grad = ctx.createLinearGradient(wall, wall, w - wall, h - wall);
    grad.addColorStop(0, shiftColor(color, -34));
    grad.addColorStop(1, shiftColor(color, -18));
    ctx.fillStyle = grad;
    ctx.fillRect(wall, wall, w - wall * 2, h - wall * 2);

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

    ctx.strokeStyle = 'rgba(0,0,0,0.48)';
    ctx.lineWidth = 4;
    ctx.strokeRect(wall, wall, w - wall * 2, h - wall * 2);
    if (isMoved) drawMovedAccentFrame(ctx, w, h);
    return;
  }

  // Open-top plastic tote: thick stacking lip, recessed wall panels between ribs,
  // a foot band, and a hand hole on the short ends.
  ctx.fillStyle = shiftColor(color, -6);
  ctx.fillRect(0, 0, w, h);

  const rimH = Math.max(10, Math.round(h * 0.14));
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, w, rimH);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, 0, w, Math.max(2, Math.round(rimH * 0.25)));
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, rimH, w, Math.max(3, Math.round(h * 0.03)));

  const botH = Math.max(8, Math.round(h * 0.1));
  ctx.fillStyle = dark;
  ctx.fillRect(0, h - botH, w, botH);

  const ribCols = Math.max(4, Math.min(10, Math.round(w / 52)));
  const rows = 2;
  const rib = Math.max(4, Math.round(w * 0.012));
  const panelTop = rimH + Math.max(4, Math.round(h * 0.04));
  const panelBottom = h - botH - rib;
  const panelW = (w - rib * (ribCols + 1)) / ribCols;
  const panelH = (panelBottom - panelTop - rib * (rows - 1)) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < ribCols; c++) {
      const px = rib + c * (panelW + rib);
      const py = panelTop + r * (panelH + rib);
      ctx.fillStyle = shiftColor(color, -20);
      ctx.fillRect(px, py, panelW, panelH);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(px, py, panelW, 3);
      ctx.fillRect(px, py, 3, panelH);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(px, py + panelH - 2, panelW, 2);
      ctx.fillRect(px + panelW - 2, py, 2, panelH);
    }
  }
  ctx.fillStyle = light;
  ctx.globalAlpha = 0.35;
  for (let c = 0; c <= ribCols; c++) {
    ctx.fillRect(c * (panelW + rib), panelTop, Math.max(1, rib / 3), panelBottom - panelTop);
  }
  ctx.globalAlpha = 1;

  if (isShortEnd) {
    const slotW = w * 0.34;
    const slotH = Math.max(9, h * 0.12);
    const sx = (w - slotW) * 0.5;
    const sy = rimH + Math.max(4, h * 0.05);
    const radius = slotH / 2;
    ctx.fillStyle = '#07090c';
    ctx.beginPath();
    ctx.moveTo(sx + radius, sy);
    ctx.lineTo(sx + slotW - radius, sy);
    ctx.arc(sx + slotW - radius, sy + radius, radius, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(sx + radius, sy + slotH);
    ctx.arc(sx + radius, sy + radius, radius, Math.PI / 2, (3 * Math.PI) / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.strokeStyle = dark;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  if (role === 'front') {
    const lw = Math.min(w * 0.64, Math.max(110, w * 0.56));
    const lh = Math.max(42, h * 0.42);
    const lx = (w - lw) * 0.5;
    const ly = h * 0.36;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = isMoved ? '#d97706' : '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ly, lw, lh);

    const fontPx = Math.max(10, Math.min(17, Math.round(lh * 0.24)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(boxNo.slice(0, 10), lx + 6, ly + 4);

    ctx.textAlign = 'right';
    ctx.fillStyle = isMoved ? '#b45309' : '#4f46e5';
    ctx.fillText(fgCode.slice(0, 11), lx + lw - 6, ly + 4);

    drawBarcodeStripes(
      ctx,
      lx + 8,
      ly + fontPx + 9,
      lw - 16,
      Math.max(10, lh - fontPx - 14),
    );
  }

  if (isMoved) drawMovedAccentFrame(ctx, w, h);
}

/** Body of a PP-Box: light-blue corrugated polypropylene, whatever the master color. */
const PP_BODY = '#8fbbe8';
/** Edge binding tape of a PP-Box when the Box Master sets no rim color. */
const PP_TAPE = '#2f5fae';

function drawPPBoxFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rimColor: string | undefined,
  boxNo: string,
  fgCode: string,
  role: 'front' | 'side' | 'top',
  isMoved: boolean,
): void {
  const tape = rimColor || PP_TAPE;
  ctx.fillStyle = role === 'top' ? shiftColor(PP_BODY, 10) : PP_BODY;
  ctx.fillRect(0, 0, w, h);

  // Twin-wall flutes: faint lines along the sheet.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  if (role === 'top') {
    for (let x = 0; x < w; x += 7) ctx.fillRect(x, 0, 2, h);
  } else {
    for (let y = 0; y < h; y += 7) ctx.fillRect(0, y, w, 2);
  }
  ctx.fillStyle = 'rgba(30, 64, 120, 0.06)';
  for (let i = 0; i < 90; i++) ctx.fillRect((i * 73) % w, (i * 131) % h, 3, 3);

  // Binding tape around every edge.
  const band = Math.max(6, Math.round(Math.min(w, h) * 0.07));
  ctx.fillStyle = tape;
  ctx.fillRect(0, 0, w, band);
  ctx.fillRect(0, h - band, w, band);
  ctx.fillRect(0, 0, band, h);
  ctx.fillRect(w - band, 0, band, h);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(band, band, w - band * 2, 2);

  if (role === 'top') {
    // Lid flaps meet in the middle.
    ctx.strokeStyle = 'rgba(30, 64, 120, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(band, h * 0.5);
    ctx.lineTo(w - band, h * 0.5);
    ctx.stroke();
    if (isMoved) drawMovedAccentFrame(ctx, w, h);
    return;
  }

  if (role === 'front') {
    const lw = Math.min(w * 0.6, Math.max(100, w * 0.5));
    const lh = Math.max(40, h * 0.42);
    const lx = w * 0.1;
    const ly = (h - lh) * 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = isMoved ? '#d97706' : '#1e3a8a';
    ctx.lineWidth = 2;
    ctx.strokeRect(lx, ly, lw, lh);

    const fontPx = Math.max(10, Math.min(16, Math.round(lh * 0.22)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(boxNo.slice(0, 12), lx + 6, ly + 4);
    ctx.fillStyle = '#1e40af';
    ctx.fillText(fgCode.slice(0, 14), lx + 6, ly + fontPx + 6);
    drawBarcodeStripes(ctx, lx + 6, ly + fontPx * 2 + 10, lw - 12, Math.max(8, lh - fontPx * 2 - 15));

    const tag = Math.max(24, Math.min(w * 0.16, h * 0.3));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w - tag - w * 0.12, (h - tag) * 0.5, tag, tag);
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(w - tag - w * 0.12, (h - tag) * 0.5, tag, tag);
  }

  if (isMoved) drawMovedAccentFrame(ctx, w, h);
}

function drawColoredCrateFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  rimColor: string | undefined,
  baseColor: string | undefined,
  boxNo: string,
  fgCode: string,
  role: 'front' | 'side' | 'top',
  isLabelAxisFace: boolean,
  isMoved: boolean,
): void {
  const base = baseColor || '#1a1b1f';
  const rimAccent = rimColor || '#f2d01e';
  const sideRimAccent =
    !rimColor && boxNo.toUpperCase().startsWith('FZ') ? '#1e1f24' : rimAccent;

  if (role === 'top') {
    const railT = Math.max(10, Math.round(Math.min(w, h) * 0.075));
    const innerWallT = Math.max(11, Math.round(Math.min(w, h) * 0.095));

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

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

    ctx.strokeStyle = shiftColor(color, -14);
    ctx.lineWidth = innerWallT;
    ctx.strokeRect(
      railT + innerWallT * 0.5,
      railT + innerWallT * 0.5,
      w - railT * 2 - innerWallT,
      h - railT * 2 - innerWallT,
    );

    ctx.fillStyle = rimAccent;
    ctx.fillRect(0, 0, w, railT);
    ctx.fillRect(0, h - railT, w, railT);
    ctx.fillStyle = sideRimAccent;
    ctx.fillRect(0, railT, railT, h - railT * 2);
    ctx.fillRect(w - railT, railT, railT, h - railT * 2);

    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.strokeRect(railT, railT, w - railT * 2, h - railT * 2);
    if (isMoved) drawMovedAccentFrame(ctx, w, h);
    return;
  }

  const baseH = Math.max(10, Math.round(h * 0.14));
  const rimH = Math.max(10, Math.round(h * 0.14));
  const activeRim = isLabelAxisFace ? rimAccent : sideRimAccent;

  const grad = ctx.createLinearGradient(0, rimH, 0, h - baseH);
  grad.addColorStop(0, shiftColor(color, 12));
  grad.addColorStop(1, shiftColor(color, -12));
  ctx.fillStyle = grad;
  ctx.fillRect(0, rimH, w, h - rimH - baseH);

  ctx.fillStyle = base;
  ctx.fillRect(0, h - baseH, w, baseH);

  ctx.fillStyle = activeRim;
  ctx.fillRect(0, 0, w, rimH);
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.fillRect(0, rimH - 2, w, 2);

  const pillarW = Math.max(10, Math.round(w * 0.08));
  ctx.fillStyle = shiftColor(color, -18);
  ctx.fillRect(0, rimH, pillarW, h - rimH - baseH);
  ctx.fillRect(w - pillarW, rimH, pillarW, h - rimH - baseH);

  const ribCount = Math.max(4, Math.min(8, Math.round(w / 50)));
  const usableW = w - pillarW * 2;
  for (let i = 1; i < ribCount; i++) {
    const rx = pillarW + (i / ribCount) * usableW;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(rx - 2, rimH + 4, 2, h - rimH - baseH - 8);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(rx, rimH + 4, 3, h - rimH - baseH - 8);
  }

  if (role === 'front') {
    const pw = Math.min(w * 0.58, Math.max(96, w * 0.5));
    const ph = Math.max(30, h * 0.46);
    const px = (w - pw) * 0.5;
    const py = rimH + (h - rimH - baseH - ph) * 0.5;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = isMoved ? '#d97706' : '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);

    const fontPx = Math.max(9, Math.min(15, Math.round(ph * 0.28)));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(boxNo.slice(0, 9), px + 5, py + 4);

    ctx.textAlign = 'right';
    ctx.fillStyle = isMoved ? '#b45309' : '#334155';
    ctx.fillText(fgCode.slice(0, 10), px + pw - 5, py + 4);

    drawBarcodeStripes(
      ctx,
      px + 6,
      py + fontPx + 7,
      pw - 12,
      Math.max(8, ph - fontPx - 11),
    );
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  if (isMoved) drawMovedAccentFrame(ctx, w, h);
}

export interface BoxMaterialOptions {
  color: string;
  rimColor?: string;
  baseColor?: string;
  boxNo: string;
  boxType: string;
  fgCode: string;
  noPalletStack: boolean;
  labelEdge: LabelEdge;
  width: number;
  length: number;
  height: number;
  isMoved?: boolean;
  dimmed?: boolean;
  highlighted?: boolean;
}

/** Width of the middle leg on each side of a plastic pallet, which carries the side label. */
const PLASTIC_CENTER_LEG_WIDTH = 0.26;

export class BoxTextureFactory {
  private readonly textureCache = new Map<string, THREE.CanvasTexture>();
  private readonly materialPool: THREE.Material[] = [];

  private getProceduralTexture(
    key: string,
    pxW: number,
    pxH: number,
    drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ): THREE.CanvasTexture {
    const fullKey = `${key}|${pxW}x${pxH}`;
    const existing = this.textureCache.get(fullKey);
    if (existing) return existing;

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

    this.textureCache.set(fullKey, texture);
    return texture;
  }

  public createBoxMaterials(
    options: BoxMaterialOptions,
  ): THREE.MeshStandardMaterial[] {
    const {
      color,
      rimColor,
      baseColor,
      boxNo,
      boxType,
      fgCode,
      noPalletStack,
      labelEdge,
      width,
      length,
      height,
      isMoved = false,
      dimmed = false,
      highlighted = false,
    } = options;

    const styleKind = inferStyleKind(boxType, noPalletStack);
    const labelFaceIndex = LABEL_EDGE_TO_FACE_INDEX[labelEdge];
    const oppositeFaceIndex =
      labelFaceIndex === 0
        ? 1
        : labelFaceIndex === 1
          ? 0
          : labelFaceIndex === 4
            ? 5
            : 4;

    const roughness = styleKind === 'carton' ? 0.88 : styleKind === 'pp' ? 0.5 : 0.56;
    const commonProps = {
      roughness,
      metalness: styleKind === 'carton' ? 0.02 : 0.05,
      transparent: dimmed,
      opacity: dimmed ? 0.22 : 1,
      depthWrite: !dimmed,
      emissive: highlighted
        ? new THREE.Color('#38bdf8')
        : isMoved
          ? new THREE.Color('#78350f')
          : new THREE.Color('#000000'),
      emissiveIntensity: highlighted ? 0.28 : isMoved ? 0.08 : 0,
    };

    const faceDims: Array<[number, number]> = [
      [length, height],
      [length, height],
      [width, length],
      [width, length],
      [width, height],
      [width, height],
    ];

    const styleSig = `${styleKind}|${color}|${rimColor ?? ''}|${baseColor ?? ''}|${boxNo}|${isMoved ? 'm' : 'n'}`;

    const buildFaceTexture = (faceIdx: number): THREE.CanvasTexture => {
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
      const isShortEnd = faceIdx !== 2 && fw <= Math.min(width, length) + 1e-6;

      const cacheKey = `${styleSig}|${role}|${isFront ? fgCode : ''}|${isLabelAxis ? 'la' : 'sa'}|${isShortEnd ? 'se' : 'le'}`;
      return this.getProceduralTexture(cacheKey, pxW, pxH, (ctx, cw, ch) => {
        if (styleKind === 'carton') {
          drawCartonFace(
            ctx,
            cw,
            ch,
            color,
            rimColor,
            baseColor,
            boxNo,
            fgCode,
            role,
            isMoved,
          );
        } else if (styleKind === 'pp') {
          drawPPBoxFace(ctx, cw, ch, rimColor, boxNo, fgCode, role, isMoved);
        } else if (styleKind === 'returnable') {
          drawReturnablePlasticFace(
            ctx,
            cw,
            ch,
            color,
            rimColor,
            baseColor,
            boxNo,
            fgCode,
            role,
            isMoved,
            isShortEnd,
          );
        } else {
          drawColoredCrateFace(
            ctx,
            cw,
            ch,
            color,
            rimColor,
            baseColor,
            boxNo,
            fgCode,
            role,
            isLabelAxis,
            isMoved,
          );
        }
      });
    };

    const bottomMat = new THREE.MeshStandardMaterial({
      ...commonProps,
      color: styleKind === 'pp'
        ? shiftColor(PP_BODY, -24)
        : baseColor || (styleKind === 'crate' ? '#1a1b1f' : shiftColor(color, -28)),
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

  public createLoadModel(options: BoxMaterialOptions): THREE.Object3D {
    const { width, length, height, dimmed, rimColor, baseColor } = options;
    if (!isRackType(options.boxType)) {
      return new THREE.Mesh(
        new THREE.BoxGeometry(width, height, length), this.createBoxMaterials(options),
      );
    }

    const rack = new THREE.Group();
    const { tube, rails, base, core, wheels, casterForks, deckHeight, filmTop } = rackFrame(width, length, height);
    const addParts = (parts: typeof rails, material: THREE.Material) => {
      const geometries = parts.map(part =>
        new THREE.BoxGeometry(part.width, part.height, part.length).translate(part.x, part.y, part.z),
      );
      const geometry = mergeGeometries(geometries);
      geometries.forEach(part => part.dispose());
      rack.add(new THREE.Mesh(geometry, material));
    };
    const steel = (color: string) => {
      const material = new THREE.MeshStandardMaterial({
        color, roughness: 0.55, metalness: 0.05,
        transparent: dimmed, opacity: dimmed ? 0.22 : 1, depthWrite: !dimmed,
      });
      this.materialPool.push(material);
      return material;
    };
    const { frame: frameColor, base: baseTone } = rackColors(rimColor, baseColor);
    const frameMat = steel(frameColor);
    addParts(rails, frameMat);
    addParts(base, steel(baseTone));

    // Dark fork pocket linings, and the caster wheels at the corners.
    const shadowMat = new THREE.MeshStandardMaterial({
      color: '#1d1f22', roughness: 0.9, metalness: 0,
      transparent: dimmed, opacity: dimmed ? 0.15 : 1, depthWrite: !dimmed,
    });
    const rubber = new THREE.MeshStandardMaterial({
      color: '#141517', roughness: 0.85, metalness: 0,
      transparent: dimmed, opacity: dimmed ? 0.15 : 1, depthWrite: !dimmed,
    });
    this.materialPool.push(shadowMat, rubber);
    addParts(core, shadowMat);
    addParts(casterForks, frameMat);
    const wheelGeos = wheels.map((wheel) => new THREE.CylinderGeometry(wheel.radius, wheel.radius, wheel.width, 16)
      .rotateZ(Math.PI / 2).translate(wheel.x, wheel.y, wheel.z));
    rack.add(new THREE.Mesh(mergeGeometries(wheelGeos), rubber));
    wheelGeos.forEach((geo) => geo.dispose());

    // Clear stretch film: mostly see-through with bright wrinkles and dark creases.
    const loadSize = {
      width: width - 1.2 * tube, length: length - 1.2 * tube,
      height: filmTop - (-height / 2 + deckHeight),
    };
    const wrap = this.getProceduralTexture('rack-film-v5', 256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(58, 66, 74, 0.5)';
      ctx.fillRect(0, 0, w, h);
      let seed = 11;
      const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      // Crinkled film: tall soft glare patches and darker folds.
      const patch = (cx: number, cy: number, rx: number, ry: number, rgb: string, alpha: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(rx / ry, 1);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
        g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, ry, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      for (let i = 0; i < 26; i++) {
        patch(rand() * w, rand() * h, 6 + rand() * 18, 30 + rand() * 70, '18, 22, 26', 0.35 + rand() * 0.3);
      }
      for (let i = 0; i < 30; i++) {
        patch(rand() * w, rand() * h, 3 + rand() * 10, 20 + rand() * 60, '235, 242, 246', 0.3 + rand() * 0.45);
      }
      // Sharp crease highlights.
      for (let i = 0; i < 14; i++) {
        const x0 = rand() * w;
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + rand() * 0.4})`;
        ctx.lineWidth = 1 + rand() * 1.5;
        ctx.beginPath();
        ctx.moveTo(x0, rand() * h * 0.5);
        ctx.quadraticCurveTo(x0 + (rand() - 0.5) * 24, h * 0.6, x0 + (rand() - 0.5) * 30, h * (0.6 + rand() * 0.4));
        ctx.stroke();
      }
      // Film bunched up at the bottom.
      const bunch = ctx.createLinearGradient(0, h * 0.86, 0, h);
      bunch.addColorStop(0, 'rgba(220, 228, 232, 0)');
      bunch.addColorStop(1, 'rgba(220, 228, 232, 0.45)');
      ctx.fillStyle = bunch;
      ctx.fillRect(0, h * 0.86, w, h * 0.14);
    });
    wrap.wrapS = THREE.RepeatWrapping;
    const film = new THREE.MeshStandardMaterial({
      map: wrap, color: '#ffffff', roughness: 0.12, metalness: 0,
      transparent: true, opacity: dimmed ? 0.25 : 1, depthWrite: false, side: THREE.DoubleSide,
    });
    this.materialPool.push(film);
    const load = new THREE.Mesh(new THREE.BoxGeometry(loadSize.width, loadSize.height, loadSize.length), film);
    load.position.y = -height / 2 + deckHeight + loadSize.height / 2;
    load.renderOrder = 2;
    rack.add(load);

    const side = options.labelEdge;
    const onX = side === 'left' || side === 'right';
    const sign = side === 'left' || side === 'back' ? -1 : 1;
    const tagWidth = Math.min(0.19, (onX ? loadSize.length : loadSize.width) * 0.48);
    const tagHeight = Math.min(tagWidth * 0.46, height * 0.18);
    const tag = this.getProceduralTexture(`rack-tag|${options.fgCode}`, 256, 116, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(options.fgCode, 12, 40, w - 24);
      drawBarcodeStripes(ctx, 12, 53, w - 24, 48);
    });
    const tagMaterial = new THREE.MeshBasicMaterial({
      map: tag, transparent: dimmed, opacity: dimmed ? 0.22 : 1, depthWrite: !dimmed,
    });
    this.materialPool.push(tagMaterial);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(tagWidth, tagHeight), tagMaterial);
    label.rotation.y = onX ? sign * Math.PI / 2 : sign < 0 ? Math.PI : 0;
    label.position.set(
      onX ? sign * (loadSize.width / 2 + 0.001) : 0, height * 0.11,
      onX ? 0 : sign * (loadSize.length / 2 + 0.001),
    );
    rack.add(label);
    return rack;
  }

  public createPlacedLoadModel(box: PlacedBox, dimmed: boolean): THREE.Object3D {
    return this.createLoadModel({ ...box, isMoved: Boolean(box.movedFromBinTime), dimmed });
  }

  private createPalletSideScreenMaterial(
    text: string,
    screenBgColor: string,
    textColor: string,
    keySuffix: string,
  ): THREE.MeshBasicMaterial {
    const isTransparent = !screenBgColor || screenBgColor === 'transparent';
    const tex = this.getProceduralTexture(
      `pallet-screen-v3-${text}-${screenBgColor}-${textColor}-${keySuffix}`,
      512,
      96,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        if (!isTransparent) {
          ctx.fillStyle = screenBgColor;
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 3;
          ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
        }
        const trimmed = text.trim();
        if (trimmed) {
          ctx.fillStyle = textColor;
          let fontSize = 82;
          ctx.font = `bold ${fontSize}px "JetBrains Mono", Arial, sans-serif`;
          while (fontSize > 22 && ctx.measureText(trimmed).width > w - 28) {
            fontSize -= 4;
            ctx.font = `bold ${fontSize}px "JetBrains Mono", Arial, sans-serif`;
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(trimmed, w / 2, h / 2 + 2);
        }
      },
    );
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      toneMapped: false,
      transparent: isTransparent,
      depthWrite: !isTransparent,
    });
    this.materialPool.push(mat);
    return mat;
  }

  public createPalletBaseMesh(settings: PalletSettings): THREE.Group {
    const group = new THREE.Group();
    const baseH = getEffectiveBaseHeight(settings);
    if (baseH <= 0.005) return group;

    const pW = settings.palletWidth;
    const pL = settings.palletLength;
    const isPlastic = settings.palletStyle === 'plastic';
    const bgColor = settings.palletColor || (isPlastic ? PLASTIC_PALLET_COLOR : '#c48f52');
    const textColor = settings.palletScreenTextColor || '#ffffff';
    const screenBgColor = settings.palletScreenBgColor ?? 'transparent';
    const screen = settings.palletScreen ?? {
      front: '',
      back: '',
      left: '',
      right: '',
    };

    if (isPlastic) {
      // Matte black molded plastic pallet: open grid top deck, solid rim frame and
      // cross beams, 9 legs on bottom runners (4-way forklift entry).
      const mainMat = new THREE.MeshStandardMaterial({
        color: bgColor,
        roughness: 0.92,
        metalness: 0,
      });
      const innerMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(bgColor).multiplyScalar(0.8),
        roughness: 0.95,
        metalness: 0,
      });
      this.materialPool.push(mainMat, innerMat);
      const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      };

      const deckH = Math.min(0.036, baseH * 0.30);
      const runnerH = Math.min(0.022, baseH * 0.18);
      const legH = Math.max(0.01, baseH - deckH - runnerH);
      const deckY = baseH - deckH * 0.5;
      const rim = Math.min(0.06, pW * 0.055);
      const innerW = pW - rim * 2;
      const innerL = pL - rim * 2;

      // See-through lattice deck: ~4 cm square openings with ribs between them.
      const cell = 0.04;
      const cellsX = Math.max(4, Math.round(innerW / cell));
      const cellsZ = Math.max(4, Math.round(innerL / cell));
      const gridTex = this.getProceduralTexture(`pallet-grid-${cellsX}x${cellsZ}`, cellsX * 16, cellsZ * 16, (ctx, w, h) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#000000';
        for (let ix = 0; ix < cellsX; ix++) {
          for (let iz = 0; iz < cellsZ; iz++) ctx.fillRect(ix * 16 + 2, iz * 16 + 2, 12, 12);
        }
      });
      gridTex.colorSpace = THREE.NoColorSpace;
      // Without mipmaps the openings stay crisp instead of blurring shut at a distance.
      gridTex.generateMipmaps = false;
      gridTex.minFilter = THREE.LinearFilter;
      gridTex.magFilter = THREE.LinearFilter;
      const gridMat = new THREE.MeshStandardMaterial({
        color: bgColor,
        roughness: 0.92,
        metalness: 0,
        alphaMap: gridTex,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      });
      this.materialPool.push(gridMat);
      const gridTopH = deckH * 0.45;
      addPart(new THREE.PlaneGeometry(innerW, innerL).rotateX(-Math.PI / 2), gridMat, 0, baseH - 0.0005, 0);
      addPart(new THREE.PlaneGeometry(innerW, innerL).rotateX(-Math.PI / 2), gridMat, 0, baseH - gridTopH, 0);

      // Solid perimeter rim frame
      const fbRimGeo = new THREE.BoxGeometry(pW, deckH, rim);
      for (const rz of [-pL * 0.5 + rim * 0.5, pL * 0.5 - rim * 0.5]) addPart(fbRimGeo, mainMat, 0, deckY, rz);
      const lrRimGeo = new THREE.BoxGeometry(rim, deckH, innerL);
      for (const rx of [-pW * 0.5 + rim * 0.5, pW * 0.5 - rim * 0.5]) addPart(lrRimGeo, mainMat, rx, deckY, 0);

      // Cross beams under the lattice, over the leg rows
      const runnerW = Math.min(0.11, pW * 0.11);
      const legD = Math.min(0.12, pL * 0.12);
      const xPos = [-pW * 0.5 + runnerW * 0.5, 0, pW * 0.5 - runnerW * 0.5];
      const zPos = [-pL * 0.5 + legD * 0.5, 0, pL * 0.5 - legD * 0.5];
      const beamW = 0.045;
      addPart(new THREE.BoxGeometry(beamW, deckH * 0.9, innerL), innerMat, 0, deckY - deckH * 0.05, 0);
      addPart(new THREE.BoxGeometry(innerW, deckH * 0.9, beamW), innerMat, 0, deckY - deckH * 0.05, 0);

      // 9 legs; the middle leg of each side is wider and carries the side label.
      const centerLeg = PLASTIC_CENTER_LEG_WIDTH;
      for (const bx of xPos) {
        for (const bz of zPos) {
          const legGeo = new THREE.BoxGeometry(bx === 0 ? centerLeg : runnerW, legH, bz === 0 ? centerLeg : legD);
          addPart(legGeo, mainMat, bx, runnerH + legH * 0.5, bz);
        }
      }

      // Bottom runners: 3 along the length + front/back cross runners
      const runnerZGeo = new THREE.BoxGeometry(runnerW, runnerH, pL);
      for (const rx of xPos) addPart(runnerZGeo, mainMat, rx, runnerH * 0.5, 0);
      const runnerXGeo = new THREE.BoxGeometry(pW, runnerH, legD * 0.8);
      for (const rz of [-pL * 0.5 + legD * 0.4, pL * 0.5 - legD * 0.4]) addPart(runnerXGeo, mainMat, 0, runnerH * 0.5, rz);
    } else {
      // Standard Wooden Pallet
      const deckWood = new THREE.MeshStandardMaterial({
        color: bgColor,
        roughness: 0.85,
        metalness: 0.02,
      });
      const darkWoodColor = new THREE.Color(bgColor).multiplyScalar(0.74);
      const blockWood = new THREE.MeshStandardMaterial({
        color: darkWoodColor,
        roughness: 0.9,
        metalness: 0.02,
      });
      this.materialPool.push(deckWood, blockWood);

      const deckH = Math.min(0.024, baseH * 0.25);
      const runnerH = Math.min(0.022, baseH * 0.22);
      const blockH = Math.max(0.01, baseH - deckH - runnerH);

      const plankCount = 6;
      const plankDepth = Math.min(0.15, (pL / plankCount) * 0.78);
      const plankGeo = new THREE.BoxGeometry(pW, deckH, plankDepth);
      for (let i = 0; i < plankCount; i++) {
        const z =
          -pL * 0.5 +
          plankDepth * 0.5 +
          (i / (plankCount - 1)) * (pL - plankDepth);
        const plank = new THREE.Mesh(plankGeo, deckWood);
        plank.position.set(0, baseH - deckH * 0.5, z);
        plank.castShadow = true;
        plank.receiveShadow = true;
        group.add(plank);
      }

      const runnerWidth = Math.min(0.13, pW * 0.13);
      const runnerGeo = new THREE.BoxGeometry(runnerWidth, runnerH, pL);
      const xPositions = [
        -pW * 0.5 + runnerWidth * 0.5,
        0,
        pW * 0.5 - runnerWidth * 0.5,
      ];
      for (const rx of xPositions) {
        const runner = new THREE.Mesh(runnerGeo, blockWood);
        runner.position.set(rx, runnerH * 0.5, 0);
        runner.castShadow = true;
        runner.receiveShadow = true;
        group.add(runner);
      }

      const blockDepth = Math.min(0.14, pL * 0.13);
      const blockGeo = new THREE.BoxGeometry(runnerWidth, blockH, blockDepth);
      const zPositions = [
        -pL * 0.5 + blockDepth * 0.5,
        0,
        pL * 0.5 - blockDepth * 0.5,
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
    }

    // Centered side Screen plates (dynamically sized to text length, Front = +Z, Back = -Z, Left = -X, Right = +X)
    // Plastic pallets carry the label halfway up the side on the middle leg, as on site;
    // wooden pallets keep it on the top deck board.
    const deckH = isPlastic ? Math.min(0.036, baseH * 0.30) : Math.min(0.024, baseH * 0.25);
    const plasticRunnerH = Math.min(0.022, baseH * 0.18);
    const plasticLegH = Math.max(0.01, baseH - deckH - plasticRunnerH);
    const plateH = isPlastic
      ? Math.max(0.02, Math.min(plasticLegH * 0.75, 0.052))
      : Math.max(0.028, Math.min(deckH * 1.15, 0.048));
    const plateY = isPlastic ? plasticRunnerH + plasticLegH * 0.5 : baseH - deckH * 0.5;
    const plateThickness = 0.005;
    const calcPlateSpan = (txt: string, maxSpan: number) => isPlastic
      ? PLASTIC_CENTER_LEG_WIDTH * 0.92
      : Math.min(maxSpan * 0.82, Math.max(0.28, txt.trim().length * 0.052 + 0.10));

    if (screen.front?.trim() || screenBgColor !== 'transparent') {
      const mat = this.createPalletSideScreenMaterial(screen.front ?? '', screenBgColor, textColor, 'front');
      const geo = new THREE.BoxGeometry(calcPlateSpan(screen.front ?? '', pW), plateH, plateThickness);
      const plate = new THREE.Mesh(geo, mat);
      plate.position.set(0, plateY, pL * 0.5 + plateThickness * 0.55);
      group.add(plate);
    }
    if (screen.back?.trim() || screenBgColor !== 'transparent') {
      const mat = this.createPalletSideScreenMaterial(screen.back ?? '', screenBgColor, textColor, 'back');
      const geo = new THREE.BoxGeometry(calcPlateSpan(screen.back ?? '', pW), plateH, plateThickness);
      const plate = new THREE.Mesh(geo, mat);
      plate.position.set(0, plateY, -pL * 0.5 - plateThickness * 0.55);
      group.add(plate);
    }
    if (screen.left?.trim() || screenBgColor !== 'transparent') {
      const mat = this.createPalletSideScreenMaterial(screen.left ?? '', screenBgColor, textColor, 'left');
      const geo = new THREE.BoxGeometry(plateThickness, plateH, calcPlateSpan(screen.left ?? '', pL));
      const plate = new THREE.Mesh(geo, mat);
      plate.position.set(-pW * 0.5 - plateThickness * 0.55, plateY, 0);
      group.add(plate);
    }
    if (screen.right?.trim() || screenBgColor !== 'transparent') {
      const mat = this.createPalletSideScreenMaterial(screen.right ?? '', screenBgColor, textColor, 'right');
      const geo = new THREE.BoxGeometry(plateThickness, plateH, calcPlateSpan(screen.right ?? '', pL));
      const plate = new THREE.Mesh(geo, mat);
      plate.position.set(pW * 0.5 + plateThickness * 0.55, plateY, 0);
      group.add(plate);
    }

    return group;
  }

  public dispose(): void {
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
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
