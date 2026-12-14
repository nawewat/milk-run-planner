import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  ChevronsUpDown,
  Eye,
  Layers,
  Lock,
  PanelRightOpen,
  RotateCcw,
  Truck,
} from '../icons';
import type { Lang } from '../../i18n/translations';
import { createT } from '../../i18n/translations';
import type {
  PalletPlan,
  PalletSettings,
  Truck4WSettings,
} from '../../types/milkrun';
import { compute6WDeckGrid, getMaxPalletsPerTruck } from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
  getEffectiveSettingsForPlan,
  placedBoxToThreeCenter,
} from './textureFactory';
import { TruckLayoutView } from './TruckLayoutView';

export interface Truck3DViewProps {
  pallets: PalletPlan[];
  trucksUsed: number;
  settings: PalletSettings;
  selectedPalletNumber: number | null;
  onSelectPallet: (palletNumber: number) => void;
  /** Opens the pallet detail page; without it the button only selects the pallet. */
  onOpenInspector?: (palletNumber: number) => void;
  lang: Lang;
  highlightedSupplier?: string | null;
  highlightedDeliveryPoint?: string | null;
  darkMode?: boolean;
}

type CameraPresetKey = 'side' | 'iso' | 'top' | 'rear';

const DECK_Y_6W = 1.04;
const DECK_Y_4W = 0.78;
const OPEN_WING_ANGLE = (80 * Math.PI) / 180;

interface TruckGeometryMetrics {
  bayCols: number;
  bayStepX: number;
  bayStepZ: number;
  cargoLength: number;
  cargoWidth: number;
  bayRows: number;
  rotatedDeck: boolean;
  cargoHeight: number;
  deckY: number;
}

function computeTruckMetrics(settings: PalletSettings): TruckGeometryMetrics {
  if (settings.vehicleType === '4w') {
    const w = Math.max(1.0, settings.truck4W.width);
    const l = Math.max(1.5, settings.truck4W.length);
    const h = Math.max(1.0, settings.truck4W.height);
    return {
      bayCols: 1,
      bayStepX: l,
      bayStepZ: w,
      cargoLength: l + 0.14,
      cargoWidth: w + 0.14,
      bayRows: 1,
      rotatedDeck: false,
      cargoHeight: h + 0.08,
      deckY: DECK_Y_4W,
    };
  }

  const deck = compute6WDeckGrid(settings.truck6W, settings.palletWidth, settings.palletLength);
  const floorBays = Math.min(settings.floorBays, deck.rows * deck.columns);
  const bayRows = Math.max(1, Math.min(deck.rows, floorBays));
  return {
    bayCols: Math.max(1, Math.ceil(floorBays / bayRows)),
    bayRows,
    bayStepX: deck.length,
    bayStepZ: deck.width,
    rotatedDeck: deck.rotated,
    cargoLength: settings.truck6W.length,
    cargoWidth: settings.truck6W.width,
    cargoHeight: settings.truck6W.height,
    deckY: DECK_Y_6W,
  };
}

function getBayCenter(
  bayNumber: number,
  metrics: TruckGeometryMetrics,
  maxBays: number,
): { x: number; z: number } {
  const clamped = Math.max(1, Math.min(maxBays, bayNumber)) - 1;
  const col = Math.floor(clamped / metrics.bayRows);
  const row = clamped % metrics.bayRows;
  const startX = (metrics.bayStepX - metrics.cargoLength) * 0.5;
  return {
    x: startX + col * metrics.bayStepX,
    z: (row - (metrics.bayRows - 1) * 0.5) * metrics.bayStepZ,
  };
}

function createBayFloorTexture(
  metrics: TruckGeometryMetrics,
  floorBays: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < canvas.height; y += 16) {
      ctx.fillRect(0, y, canvas.width, 6);
    }

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    const cellW = metrics.bayStepX / metrics.cargoLength * canvas.width;
    const cellH = metrics.bayStepZ / metrics.cargoWidth * canvas.height;
    for (let bay = 1; bay <= floorBays; bay++) {
      const bayNum = bay;
      const center = getBayCenter(bay, metrics, floorBays);
      const x = (center.x / metrics.cargoLength + 0.5) * canvas.width - cellW / 2;
      const y = (center.z / metrics.cargoWidth + 0.5) * canvas.height - cellH / 2;

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(x + 8, y + 8, cellW - 16, cellH - 16);
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.font = 'bold 44px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`B${bayNum}`, x + cellW * 0.5, y + cellH * 0.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function create4WFloorTexture(truck4W: Truck4WSettings): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle steel floor grid
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= canvas.width; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.font = 'bold 40px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `4W FLOOR ${truck4W.width.toFixed(2)} × ${truck4W.length.toFixed(2)} m`,
      canvas.width * 0.5,
      canvas.height * 0.5,
    );
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

interface WingStrutBinding {
  mesh: THREE.Mesh;
  baseAnchor: THREE.Vector3;
  wingPivot: THREE.Group;
  wingLocalAnchor: THREE.Vector3;
}

interface BuiltTruckShell {
  group: THREE.Group;
  updateOpenRatio: (openRatio: number) => void;
  dispose: () => void;
}

/**
 * 6-Wheel Forklift Wing-Body Truck (Left & Right roof-hinged wings + 4 hydraulic struts)
 */
function build6WWingBodyTruck(
  settings: PalletSettings,
  metrics: TruckGeometryMetrics,
): BuiltTruckShell {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const { cargoLength, cargoWidth, cargoHeight, deckY } = metrics;

  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.72,
    metalness: 0.35,
  });
  const cabBodyMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.35,
    metalness: 0.14,
  });
  const cabAccentMat = new THREE.MeshStandardMaterial({
    color: '#4f46e5',
    roughness: 0.4,
    metalness: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0c4a6e',
    roughness: 0.15,
    metalness: 0.65,
    transparent: true,
    opacity: 0.85,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.35,
    metalness: 0.7,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.48,
    metalness: 0.52,
  });
  const wingOuterMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.42,
    metalness: 0.32,
  });
  const wingRibMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.5,
    metalness: 0.4,
  });
  const strutMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.35,
    metalness: 0.75,
  });
  const rearDoorMat = new THREE.MeshStandardMaterial({
    color: '#dbe4ef',
    roughness: 0.48,
    metalness: 0.25,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 0.7,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.55,
  });
  const floorTex = createBayFloorTexture(
    metrics,
    Math.min(metrics.bayCols * metrics.bayRows, Math.max(1, Math.floor(settings.floorBays))),
  );
  textures.push(floorTex);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.82,
    metalness: 0.1,
  });

  materials.push(
    chassisMat,
    cabBodyMat,
    cabAccentMat,
    glassMat,
    tireMat,
    rimMat,
    frameMat,
    wingOuterMat,
    wingRibMat,
    strutMat,
    rearDoorMat,
    headlightMat,
    taillightMat,
    floorMat,
  );

  // Cargo deck platform
  const deckMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength, 0.16, cargoWidth),
    [chassisMat, chassisMat, floorMat, chassisMat, chassisMat, chassisMat],
  );
  deckMesh.position.set(0, deckY - 0.08, 0);
  deckMesh.receiveShadow = true;
  deckMesh.castShadow = true;
  group.add(deckMesh);

  // Chassis beams
  const beamGeo = new THREE.BoxGeometry(cargoLength + 2.25, 0.24, 0.14);
  for (const zOff of [-0.64, 0.64]) {
    const beam = new THREE.Mesh(beamGeo, chassisMat);
    beam.position.set(-1.05, deckY - 0.28, zOff);
    beam.castShadow = true;
    group.add(beam);
  }

  // Front bulkhead (-X)
  const bulkhead = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, cargoHeight, cargoWidth),
    frameMat,
  );
  bulkhead.position.set(
    -cargoLength * 0.5 - 0.06,
    deckY + cargoHeight * 0.5,
    0,
  );
  bulkhead.castShadow = true;
  group.add(bulkhead);

  // Closed & framed Rear Doors (+X)
  const rearX = cargoLength * 0.5 + 0.04;
  const rearFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, cargoHeight, cargoWidth),
    rearDoorMat,
  );
  rearFrame.position.set(rearX, deckY + cargoHeight * 0.5, 0);
  rearFrame.castShadow = true;
  group.add(rearFrame);

  const lockRodGeo = new THREE.CylinderGeometry(
    0.018,
    0.018,
    cargoHeight - 0.18,
    8,
  );
  for (const rz of [-0.34, 0.34]) {
    const rod = new THREE.Mesh(lockRodGeo, frameMat);
    rod.position.set(rearX + 0.06, deckY + cargoHeight * 0.5, rz);
    group.add(rod);
  }
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, cargoWidth - 0.08),
    chassisMat,
  );
  rearBumper.position.set(rearX + 0.04, deckY - 0.24, 0);
  group.add(rearBumper);

  const tailGeo = new THREE.BoxGeometry(0.06, 0.14, 0.3);
  for (const tz of [-cargoWidth * 0.36, cargoWidth * 0.36]) {
    const tail = new THREE.Mesh(tailGeo, taillightMat);
    tail.position.set(rearX + 0.11, deckY - 0.24, tz);
    group.add(tail);
  }

  // Central roof spine beam
  const spineW = 0.28;
  const spineBeam = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength + 0.16, 0.09, spineW),
    frameMat,
  );
  spineBeam.position.set(0, deckY + cargoHeight + 0.02, 0);
  spineBeam.castShadow = true;
  group.add(spineBeam);

  // Left & Right Side Wings
  const halfSpanZ = cargoWidth * 0.5 - spineW * 0.5;
  const sideDropH = cargoHeight - 0.08;
  const wingThickness = 0.055;

  const buildWingAssembly = (sideSign: 1 | -1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(0, deckY + cargoHeight, sideSign * (spineW * 0.5));

    const roofPanel = new THREE.Mesh(
      new THREE.BoxGeometry(cargoLength - 0.04, wingThickness, halfSpanZ),
      wingOuterMat,
    );
    roofPanel.position.set(0, 0, sideSign * (halfSpanZ * 0.5));
    roofPanel.castShadow = true;
    pivot.add(roofPanel);

    const sidePanel = new THREE.Mesh(
      new THREE.BoxGeometry(cargoLength - 0.04, sideDropH, wingThickness),
      wingOuterMat,
    );
    sidePanel.position.set(
      0,
      -sideDropH * 0.5,
      sideSign * (halfSpanZ - wingThickness * 0.5),
    );
    sidePanel.castShadow = true;
    pivot.add(sidePanel);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(cargoLength - 0.02, 0.24, wingThickness + 0.015),
      cabAccentMat,
    );
    stripe.position.set(
      0,
      -sideDropH * 0.55,
      sideSign * (halfSpanZ - wingThickness * 0.5),
    );
    pivot.add(stripe);

    const ribGeo = new THREE.BoxGeometry(0.05, sideDropH - 0.12, 0.03);
    for (let i = 0; i <= 4; i++) {
      const rx = -cargoLength * 0.45 + (i / 4) * (cargoLength * 0.9);
      const rib = new THREE.Mesh(ribGeo, wingRibMat);
      rib.position.set(
        rx,
        -sideDropH * 0.5,
        sideSign * (halfSpanZ - wingThickness - 0.015),
      );
      pivot.add(rib);
    }

    return pivot;
  };

  const rightWingPivot = buildWingAssembly(1);
  const leftWingPivot = buildWingAssembly(-1);
  group.add(rightWingPivot);
  group.add(leftWingPivot);

  // 4 Hydraulic Lift Struts flush-mounted with brackets
  const struts: WingStrutBinding[] = [];
  const strutGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, 10);
  const bracketGeo = new THREE.BoxGeometry(0.06, 0.07, 0.07);
  const strutXPositions = [-cargoLength * 0.5 + 0.03, cargoLength * 0.5 - 0.02];

  for (const sx of strutXPositions) {
    const rBase = new THREE.Vector3(sx, deckY + cargoHeight - 0.58, 0.24);
    const rWingLocal = new THREE.Vector3(
      sx,
      -wingThickness * 0.5,
      halfSpanZ * 0.62,
    );
    const rBaseBracket = new THREE.Mesh(bracketGeo, frameMat);
    rBaseBracket.position.copy(rBase);
    group.add(rBaseBracket);

    const rTopBracket = new THREE.Mesh(bracketGeo, frameMat);
    rTopBracket.position.copy(rWingLocal);
    rightWingPivot.add(rTopBracket);

    const rMesh = new THREE.Mesh(strutGeo, strutMat);
    group.add(rMesh);
    struts.push({
      mesh: rMesh,
      baseAnchor: rBase,
      wingPivot: rightWingPivot,
      wingLocalAnchor: rWingLocal,
    });

    const lBase = new THREE.Vector3(sx, deckY + cargoHeight - 0.58, -0.24);
    const lWingLocal = new THREE.Vector3(
      sx,
      -wingThickness * 0.5,
      -halfSpanZ * 0.62,
    );
    const lBaseBracket = new THREE.Mesh(bracketGeo, frameMat);
    lBaseBracket.position.copy(lBase);
    group.add(lBaseBracket);

    const lTopBracket = new THREE.Mesh(bracketGeo, frameMat);
    lTopBracket.position.copy(lWingLocal);
    leftWingPivot.add(lTopBracket);

    const lMesh = new THREE.Mesh(strutGeo, strutMat);
    group.add(lMesh);
    struts.push({
      mesh: lMesh,
      baseAnchor: lBase,
      wingPivot: leftWingPivot,
      wingLocalAnchor: lWingLocal,
    });
  }

  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpEnd = new THREE.Vector3();
  const tmpDiff = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();

  const updateOpenRatio = (openRatio: number) => {
    const angleRad = openRatio * OPEN_WING_ANGLE;
    rightWingPivot.rotation.x = -angleRad;
    leftWingPivot.rotation.x = angleRad;

    rightWingPivot.updateMatrix();
    leftWingPivot.updateMatrix();
    rightWingPivot.updateMatrixWorld(true);
    leftWingPivot.updateMatrixWorld(true);

    for (const s of struts) {
      tmpEnd.copy(s.wingLocalAnchor).applyMatrix4(s.wingPivot.matrix);
      tmpDiff.subVectors(tmpEnd, s.baseAnchor);
      const len = Math.max(0.05, tmpDiff.length());
      tmpMid.addVectors(s.baseAnchor, tmpEnd).multiplyScalar(0.5);
      s.mesh.position.copy(tmpMid);
      s.mesh.scale.set(1, len, 1);
      s.mesh.quaternion.setFromUnitVectors(upVec, tmpDiff.normalize());
    }
  };

  // Truck Cab (-X)
  const cabCenterX = -cargoLength * 0.5 - 1.28;
  const cabMain = new THREE.Mesh(
    new THREE.BoxGeometry(2.12, 2.32, 2.36),
    cabBodyMat,
  );
  cabMain.position.set(cabCenterX, deckY + 0.78, 0);
  cabMain.castShadow = true;
  cabMain.receiveShadow = true;
  group.add(cabMain);

  const cabStripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.16, 0.34, 2.39),
    cabAccentMat,
  );
  cabStripe.position.set(cabCenterX, deckY + 0.24, 0);
  group.add(cabStripe);

  const fairing = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.52, 2.24),
    cabAccentMat,
  );
  fairing.position.set(cabCenterX + 0.24, deckY + 2.18, 0);
  group.add(fairing);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.88, 2.08),
    glassMat,
  );
  windshield.position.set(cabCenterX - 1.06, deckY + 1.2, 0);
  group.add(windshield);

  const sideWinGeo = new THREE.BoxGeometry(0.95, 0.72, 0.06);
  for (const zSide of [-1.19, 1.19]) {
    const win = new THREE.Mesh(sideWinGeo, glassMat);
    win.position.set(cabCenterX - 0.34, deckY + 1.2, zSide);
    group.add(win);
  }

  const bumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.34, 2.44),
    chassisMat,
  );
  bumper.position.set(cabCenterX - 1.12, deckY - 0.34, 0);
  group.add(bumper);

  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.46, 1.4),
    chassisMat,
  );
  grille.position.set(cabCenterX - 1.07, deckY + 0.22, 0);
  group.add(grille);

  const lampGeo = new THREE.BoxGeometry(0.08, 0.18, 0.32);
  for (const zLamp of [-0.9, 0.9]) {
    const lamp = new THREE.Mesh(lampGeo, headlightMat);
    lamp.position.set(cabCenterX - 1.08, deckY - 0.08, zLamp);
    group.add(lamp);
  }

  // 6W Wheels (Front axle + Dual rear tandem axles)
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 24);
  wheelGeo.rotateX(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.34, 16);
  hubGeo.rotateX(Math.PI * 0.5);

  const rearAxle1 = Math.max(0.8, cargoLength * 0.5 - 2.15);
  const rearAxle2 = Math.max(1.9, cargoLength * 0.5 - 0.95);
  const axleXs = [cabCenterX - 0.12, rearAxle1, rearAxle2];
  for (const ax of axleXs) {
    for (const wz of [-1.06, 1.06]) {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(ax, 0.48, wz);
      tire.castShadow = true;
      group.add(tire);

      const hub = new THREE.Mesh(hubGeo, rimMat);
      hub.position.set(ax, 0.48, wz);
      group.add(hub);
    }
  }

  updateOpenRatio(1);

  return {
    group,
    updateOpenRatio,
    dispose: () => {
      disposeObjectGeometries(group);
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * 4-Wheel Closed Box Delivery Truck (1.70m W × 3.00m L × 1.70m H direct floor load, 4 wheels)
 * with openable +Z right side wall for unobstructed 3D cargo inspection.
 */
function build4WClosedBoxTruck(
  truck4W: Truck4WSettings,
  metrics: TruckGeometryMetrics,
  useWheelArches: boolean,
): BuiltTruckShell {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const { cargoLength, cargoWidth, cargoHeight, deckY } = metrics;

  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.72,
    metalness: 0.35,
  });
  const cabBodyMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.35,
    metalness: 0.12,
  });
  const cabAccentMat = new THREE.MeshStandardMaterial({
    color: '#4f46e5',
    roughness: 0.4,
    metalness: 0.18,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0c4a6e',
    roughness: 0.15,
    metalness: 0.65,
    transparent: true,
    opacity: 0.85,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.35,
    metalness: 0.7,
  });
  const boxWallMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.45,
    metalness: 0.22,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.5,
    metalness: 0.48,
  });
  const sideInspectWallMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.42,
    metalness: 0.28,
    transparent: true,
    opacity: 0.96,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 0.7,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.55,
  });

  const floorTex = create4WFloorTexture(truck4W);
  textures.push(floorTex);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.84,
    metalness: 0.08,
  });

  materials.push(
    chassisMat,
    cabBodyMat,
    cabAccentMat,
    glassMat,
    tireMat,
    rimMat,
    boxWallMat,
    frameMat,
    sideInspectWallMat,
    headlightMat,
    taillightMat,
    floorMat,
  );

  // Cargo Floor Platform
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength, 0.14, cargoWidth),
    [chassisMat, chassisMat, floorMat, chassisMat, chassisMat, chassisMat],
  );
  deck.position.set(0, deckY - 0.07, 0);
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  // Chassis rails
  const railGeo = new THREE.BoxGeometry(cargoLength + 1.55, 0.18, 0.12);
  for (const zOff of [-0.46, 0.46]) {
    const rail = new THREE.Mesh(railGeo, chassisMat);
    rail.position.set(-0.72, deckY - 0.22, zOff);
    group.add(rail);
  }

  // Solid aluminum closed box walls: Front (-X), Left (-Z), Roof (+Y), Rear (+X)
  const wallT = 0.06;
  const frontWall = new THREE.Mesh(
    new THREE.BoxGeometry(wallT, cargoHeight, cargoWidth),
    boxWallMat,
  );
  frontWall.position.set(-cargoLength * 0.5, deckY + cargoHeight * 0.5, 0);
  frontWall.castShadow = true;
  group.add(frontWall);

  const leftWall = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength, cargoHeight, wallT),
    boxWallMat,
  );
  leftWall.position.set(0, deckY + cargoHeight * 0.5, -cargoWidth * 0.5);
  leftWall.castShadow = true;
  group.add(leftWall);

  const roofPanel = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength + 0.04, wallT, cargoWidth + 0.04),
    boxWallMat,
  );
  roofPanel.position.set(0, deckY + cargoHeight + wallT * 0.5, 0);
  roofPanel.castShadow = true;
  group.add(roofPanel);

  // Closed rear twin doors (+X) with vertical locks + rear bumper & taillights
  const rearWall = new THREE.Mesh(
    new THREE.BoxGeometry(wallT, cargoHeight, cargoWidth),
    boxWallMat,
  );
  rearWall.position.set(cargoLength * 0.5, deckY + cargoHeight * 0.5, 0);
  rearWall.castShadow = true;
  group.add(rearWall);

  const lockRodGeo = new THREE.CylinderGeometry(
    0.015,
    0.015,
    cargoHeight - 0.14,
    8,
  );
  for (const rz of [-0.24, 0.24]) {
    const rod = new THREE.Mesh(lockRodGeo, frameMat);
    rod.position.set(cargoLength * 0.5 + 0.04, deckY + cargoHeight * 0.5, rz);
    group.add(rod);
  }

  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.18, cargoWidth - 0.06),
    chassisMat,
  );
  rearBumper.position.set(cargoLength * 0.5 + 0.02, deckY - 0.18, 0);
  group.add(rearBumper);

  const tailGeo = new THREE.BoxGeometry(0.05, 0.12, 0.24);
  for (const tz of [-cargoWidth * 0.36, cargoWidth * 0.36]) {
    const tail = new THREE.Mesh(tailGeo, taillightMat);
    tail.position.set(cargoLength * 0.5 + 0.08, deckY - 0.18, tz);
    group.add(tail);
  }

  // Openable +Z right inspection side wall (hinged along top +Z roof edge)
  const rightSidePivot = new THREE.Group();
  rightSidePivot.position.set(0, deckY + cargoHeight, cargoWidth * 0.5);

  const rightSideWall = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength - 0.04, cargoHeight - 0.02, wallT),
    sideInspectWallMat,
  );
  rightSideWall.position.set(0, -cargoHeight * 0.5, 0);
  rightSidePivot.add(rightSideWall);

  const rightStripe = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength - 0.02, 0.18, wallT + 0.01),
    cabAccentMat,
  );
  rightStripe.position.set(0, -cargoHeight * 0.55, 0);
  rightSidePivot.add(rightStripe);
  group.add(rightSidePivot);

  // Lower pickup bed skirt + outer wheel-well fender arches (ซุ้มล้อด้านนอก)
  const bedSideH = 0.44;
  const bedSkirtMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.45,
    metalness: 0.15,
  });
  const archMetalMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.65,
    metalness: 0.25,
  });

  // Left & Right Pickup Bed Lower Sides
  for (const zSide of [-cargoWidth * 0.5 - 0.01, cargoWidth * 0.5 + 0.01]) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(cargoLength + 0.04, bedSideH, 0.05),
      bedSkirtMat,
    );
    skirt.position.set(0, deckY + bedSideH * 0.35 - 0.12, zSide);
    skirt.castShadow = true;
    group.add(skirt);
  }

  // Inner Wheel Arches inside Cargo Bed (ซุ้มล้อด้านใน — match palletizer get4WWheelArchZones!)
  const archW = Math.min(0.22, cargoWidth * 0.14);
  const archL = Math.min(0.72, cargoLength * 0.26);
  const archH = 0.24;
  // Note: palletizer Y = [0..cargoLength] maps to Three X = [-cargoLength/2 .. +cargoLength/2]
  const archStartX = -cargoLength * 0.5 + cargoLength * 0.56;
  const archCenterX = archStartX + archL * 0.5;
  const innerArchGeo = new THREE.BoxGeometry(archL, archH, archW);
  for (const zSign of useWheelArches ? [-1, 1] : []) {
    const innerArch = new THREE.Mesh(innerArchGeo, archMetalMat);
    innerArch.position.set(
      archCenterX,
      deckY + archH * 0.5,
      zSign * (cargoWidth * 0.5 - archW * 0.5),
    );
    innerArch.castShadow = true;
    innerArch.receiveShadow = true;
    group.add(innerArch);
  }

  // Pickup Cab (-X) with longer sloped pickup hood + front fender arches
  const cabCenterX = -cargoLength * 0.5 - 0.78;
  const cabW = Math.min(1.74, cargoWidth);
  const cabBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 1.38, cabW),
    cabBodyMat,
  );
  cabBody.position.set(cabCenterX, deckY + 0.36, 0);
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  group.add(cabBody);

  // Distinct pickup front engine hood
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.72, cabW - 0.04),
    cabBodyMat,
  );
  hood.position.set(cabCenterX - 1.05, deckY + 0.02, 0);
  hood.castShadow = true;
  group.add(hood);

  const cabStripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.18, cabW + 0.02),
    cabAccentMat,
  );
  cabStripe.position.set(cabCenterX - 0.42, deckY - 0.04, 0);
  group.add(cabStripe);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.64, cabW - 0.18),
    glassMat,
  );
  windshield.position.set(cabCenterX - 0.64, deckY + 0.72, 0);
  windshield.rotation.z = 0.36;
  group.add(windshield);

  const sideWinGeo = new THREE.BoxGeometry(0.72, 0.52, 0.05);
  for (const zSide of [-cabW * 0.5 - 0.01, cabW * 0.5 + 0.01]) {
    const win = new THREE.Mesh(sideWinGeo, glassMat);
    win.position.set(cabCenterX - 0.12, deckY + 0.68, zSide);
    group.add(win);
  }

  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, cabW + 0.06),
    chassisMat,
  );
  frontBumper.position.set(cabCenterX - 1.52, deckY - 0.24, 0);
  group.add(frontBumper);

  const lampGeo = new THREE.BoxGeometry(0.06, 0.14, 0.26);
  for (const zLamp of [-cabW * 0.36, cabW * 0.36]) {
    const lamp = new THREE.Mesh(lampGeo, headlightMat);
    lamp.position.set(cabCenterX - 1.53, deckY - 0.04, zLamp);
    group.add(lamp);
  }

  // Exactly 4 Wheels + Outer Wheel-Well Fender Flares (ซุ้มล้อหน้า-หลัง)
  const wheelR = 0.35;
  const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 24);
  wheelGeo.rotateX(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 16);
  hubGeo.rotateX(Math.PI * 0.5);
  const outerFlareGeo = new THREE.CylinderGeometry(
    wheelR + 0.11,
    wheelR + 0.11,
    0.1,
    18,
    1,
    false,
    0,
    Math.PI,
  );
  outerFlareGeo.rotateX(Math.PI * 0.5);
  outerFlareGeo.rotateZ(Math.PI * 0.5);

  const axleXs = [cabCenterX - 0.92, archCenterX];
  const wheelZ = Math.max(0.72, cargoWidth * 0.5 - 0.1);
  for (const ax of axleXs) {
    for (const wz of [-wheelZ, wheelZ]) {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(ax, wheelR, wz);
      tire.castShadow = true;
      group.add(tire);

      const hub = new THREE.Mesh(hubGeo, rimMat);
      hub.position.set(ax, wheelR, wz);
      group.add(hub);

      const flare = new THREE.Mesh(outerFlareGeo, archMetalMat);
      flare.position.set(ax, wheelR + 0.06, wz + (wz > 0 ? 0.1 : -0.1));
      group.add(flare);
    }
  }

  const updateOpenRatio = (openRatio: number) => {
    // Lift side wall upward out of the way and fade cleanly when open
    rightSidePivot.rotation.x = -openRatio * ((86 * Math.PI) / 180);
    const closedOpacity = Math.max(0.18, 1 - openRatio * 0.82);
    sideInspectWallMat.opacity = closedOpacity;
    rightSidePivot.visible = openRatio < 0.98;
  };

  updateOpenRatio(1);

  return {
    group,
    updateOpenRatio,
    dispose: () => {
      disposeObjectGeometries(group);
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

export const Truck3DView: React.FC<Truck3DViewProps> = ({
  pallets,
  trucksUsed,
  settings,
  selectedPalletNumber,
  onSelectPallet,
  onOpenInspector,
  lang,
  highlightedSupplier = null,
  highlightedDeliveryPoint = null,
  darkMode = false,
}) => {
  const t = useMemo(() => createT(lang), [lang]);
  const is4W = settings.vehicleType === '4w';
  const truckCount = Math.max(1, trucksUsed);
  const maxPalletsPerTruck = is4W ? 1 : getMaxPalletsPerTruck(settings);
  const metrics = useMemo(() => computeTruckMetrics(settings), [settings]);

  const [activeTruck, setActiveTruck] = useState<number>(1);
  const [tierFilter, setTierFilter] = useState<'all' | number>('all');
  const [wallOpen, setWallOpen] = useState<boolean>(true);
  const [webglError, setWebglError] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('side');

  const truckPallets = useMemo(
    () =>
      pallets
        .filter((p) => p.truckNumber === activeTruck)
        .sort((a, b) => {
          if (a.tier !== b.tier) return a.tier - b.tier;
          if (a.bayNumber !== b.bayNumber) return a.bayNumber - b.bayNumber;
          return a.palletNumber - b.palletNumber;
        }),
    [pallets, activeTruck],
  );

  useEffect(() => {
    if (activeTruck > truckCount) setActiveTruck(1);
  }, [activeTruck, truckCount]);

  useEffect(() => {
    if (
      typeof tierFilter === 'number' &&
      (is4W || tierFilter > Math.max(1, Math.floor(settings.palletTiers)))
    ) {
      setTierFilter('all');
    }
  }, [tierFilter, is4W, settings.palletTiers]);

  const prevSelectedPalletRef = useRef<number | null>(selectedPalletNumber);
  useEffect(() => {
    if (
      selectedPalletNumber !== null &&
      selectedPalletNumber !== prevSelectedPalletRef.current
    ) {
      const found = pallets.find((p) => p.palletNumber === selectedPalletNumber);
      if (found && found.truckNumber !== activeTruck) {
        setActiveTruck(found.truckNumber);
      }
    }
    prevSelectedPalletRef.current = selectedPalletNumber;
  }, [selectedPalletNumber, pallets, activeTruck]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const groundMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const truckShellRef = useRef<BuiltTruckShell | null>(null);
  const palletsRootRef = useRef<THREE.Group | null>(null);
  const palletEntriesRef = useRef<
    Map<
      number,
      {
        tier: number;
        group: THREE.Group;
        selectionRing: THREE.LineSegments;
      }
    >
  >(new Map());
  const textureFactoryRef = useRef<BoxTextureFactory | null>(null);

  const wallOpenRef = useRef<boolean>(wallOpen);
  wallOpenRef.current = wallOpen;
  const currentOpenRatioRef = useRef<number>(1);
  const onSelectPalletRef = useRef(onSelectPallet);
  onSelectPalletRef.current = onSelectPallet;
  const selectedPalletNumberRef = useRef(selectedPalletNumber);
  selectedPalletNumberRef.current = selectedPalletNumber;
  const tierFilterRef = useRef<'all' | number>(tierFilter);
  tierFilterRef.current = tierFilter;

  const getCameraPresetCoords = useCallback(
    (
      preset: CameraPresetKey,
    ): { pos: [number, number, number]; target: [number, number, number] } => {
      const span = Math.max(is4W ? 4.2 : 6.5, metrics.cargoLength);
      const midY = metrics.deckY + metrics.cargoHeight * 0.45;
      switch (preset) {
        case 'side':
          return {
            pos: [span * 0.42, midY + (is4W ? 1.05 : 1.55), span * 1.18],
            target: [-0.25, midY, 0],
          };
        case 'iso':
          return {
            pos: [span * 1.02, midY + (is4W ? 2.1 : 3.1), span * 1.05],
            target: [-0.3, midY, 0],
          };
        case 'top':
          return {
            pos: [-0.25, metrics.deckY + metrics.cargoHeight + span * 1.25, 0.01],
            target: [-0.25, midY, 0],
          };
        case 'rear':
          return {
            pos: [span * 1.32, midY + 0.9, 2.2],
            target: [0.3, midY, 0],
          };
      }
    },
    [metrics, is4W],
  );

  const applyCameraPreset = useCallback(
    (preset: CameraPresetKey) => {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      const cfg = getCameraPresetCoords(preset);
      cam.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      ctrl.target.set(cfg.target[0], cfg.target[1], cfg.target[2]);
      ctrl.update();
      setActivePreset(preset);
    },
    [getCameraPresetCoords],
  );

  // Initialize persistent Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container || webglError) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkMode ? '#0f172a' : '#f1f5f9');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(39, width / height, 0.1, 120);
    camera.position.set(2.9, 3.85, 8.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.4;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(-0.25, 2.0, 0);
    controls.update();
    controlsRef.current = controls;

    const hemiLight = new THREE.HemisphereLight('#ffffff', '#94a3b8', 0.95);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#ffffff', 1.15);
    dirLight.position.set(8, 15, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 42;
    dirLight.shadow.camera.left = -11;
    dirLight.shadow.camera.right = 11;
    dirLight.shadow.camera.top = 11;
    dirLight.shadow.camera.bottom = -11;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.45);
    fillLight.position.set(-8, 7, -8);
    scene.add(fillLight);

    const groundGeo = new THREE.PlaneGeometry(50, 50);
    const groundMat = new THREE.MeshStandardMaterial({
      color: darkMode ? '#1e293b' : '#e2e8f0',
      roughness: 0.95,
      metalness: 0.02,
    });
    groundMatRef.current = groundMat;
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI * 0.5;
    ground.receiveShadow = true;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(
      28,
      28,
      darkMode ? '#334155' : '#94a3b8',
      darkMode ? '#1e293b' : '#cbd5e1',
    );
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);
    gridRef.current = gridHelper;

    const palletsRoot = new THREE.Group();
    scene.add(palletsRoot);
    palletsRootRef.current = palletsRoot;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const isChainVisible = (node: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = node;
      while (cur && cur !== palletsRoot) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(palletsRoot.children, true);
      for (const hit of hits) {
        if (!(hit.object instanceof THREE.Mesh)) continue;
        if (!isChainVisible(hit.object)) continue;
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (typeof obj.userData?.palletNumber === 'number') {
            onSelectPalletRef.current(obj.userData.palletNumber);
            return;
          }
          obj = obj.parent;
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(palletsRoot.children, true);
      const hitVisible = hits.some((h) => {
        if (!(h.object instanceof THREE.Mesh)) return false;
        if (!isChainVisible(h.object)) return false;
        let obj: THREE.Object3D | null = h.object;
        while (obj) {
          if (typeof obj.userData?.palletNumber === 'number') {
            return true;
          }
          obj = obj.parent;
        }
        return false;
      });
      renderer.domElement.style.cursor = hitVisible ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(320, container.clientWidth);
      const nh = Math.max(320, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let animId = 0;
    const animate = () => {
      animId = window.requestAnimationFrame(animate);

      const targetRatio = wallOpenRef.current ? 1 : 0;
      const diff = targetRatio - currentOpenRatioRef.current;
      if (Math.abs(diff) > 0.004) {
        currentOpenRatioRef.current += diff * 0.14;
        truckShellRef.current?.updateOpenRatio(currentOpenRatioRef.current);
      } else if (currentOpenRatioRef.current !== targetRatio) {
        currentOpenRatioRef.current = targetRatio;
        truckShellRef.current?.updateOpenRatio(targetRatio);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      controls.dispose();
      truckShellRef.current?.dispose();
      truckShellRef.current = null;
      if (palletsRootRef.current) {
        disposeObjectGeometries(palletsRootRef.current);
      }
      textureFactoryRef.current?.dispose();
      textureFactoryRef.current = null;
      groundGeo.dispose();
      groundMat.dispose();
      groundMatRef.current = null;
      if (gridRef.current) {
        gridRef.current.geometry.dispose();
        gridRef.current = null;
      }
      sceneRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  // Dynamically switch canvas background/ground/grid on darkMode toggle
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.background = new THREE.Color(darkMode ? '#0f172a' : '#f1f5f9');
    if (groundMatRef.current) {
      groundMatRef.current.color.set(darkMode ? '#1e293b' : '#e2e8f0');
    }
    if (gridRef.current) {
      scene.remove(gridRef.current);
      gridRef.current.geometry.dispose();
      const nextGrid = new THREE.GridHelper(
        28,
        28,
        darkMode ? '#334155' : '#94a3b8',
        darkMode ? '#1e293b' : '#cbd5e1',
      );
      nextGrid.position.y = 0.005;
      scene.add(nextGrid);
      gridRef.current = nextGrid;
    }
  }, [darkMode]);

  // Rebuild Truck Shell (6W Wing-Body or 4W Closed Box) when settings change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || webglError) return;

    if (truckShellRef.current) {
      scene.remove(truckShellRef.current.group);
      truckShellRef.current.dispose();
    }

    const built =
      settings.vehicleType === '4w'
        ? build4WClosedBoxTruck(settings.truck4W, metrics, settings.floorWheelArches !== false)
        : build6WWingBodyTruck(settings, metrics);
    built.updateOpenRatio(currentOpenRatioRef.current);
    scene.add(built.group);
    truckShellRef.current = built;

    applyCameraPreset('side');
  }, [settings, metrics, webglError, applyCameraPreset]);

  // Rebuild 3D pallets/cargo (with flush Tier-2 stacking & supplier highlight)
  useEffect(() => {
    const root = palletsRootRef.current;
    if (!root || webglError) return;

    disposeObjectGeometries(root);
    root.clear();
    palletEntriesRef.current.clear();
    textureFactoryRef.current?.dispose();

    const factory = new BoxTextureFactory();
    textureFactoryRef.current = factory;

    const selLineMat = new THREE.LineBasicMaterial({ color: '#4f46e5' });
    const dockLineMaterials = {
      '7D': new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.8 }),
      '7E': new THREE.LineBasicMaterial({ color: '#c084fc', transparent: true, opacity: 0.8 }),
    };
    const maxBays = Math.max(1, Math.floor(settings.floorBays));
    const baseH6W = settings.usePalletBase
      ? Math.max(0, settings.palletBaseHeight)
      : 0;

    // Group by bayNumber sorted ascending by tier so Tier 2+ sits 100% flush on Tier 1
    const palletsByBay = new Map<number, PalletPlan[]>();
    for (const pallet of truckPallets) {
      const list = palletsByBay.get(pallet.bayNumber);
      if (list) list.push(pallet);
      else palletsByBay.set(pallet.bayNumber, [pallet]);
    }

    const palletYBaseMap = new Map<number, { yBase: number; actualH: number }>();
    palletsByBay.forEach((bayList) => {
      bayList.sort((a, b) => a.tier - b.tier || a.palletNumber - b.palletNumber);
      let cumulativeHeight = 0;
      for (const p of bayList) {
        const effBaseH = p.isFloorZone || is4W ? 0 : baseH6W;
        let maxBoxTop = 0;
        for (const layer of p.layers) {
          for (const box of layer.boxes) {
            const top = box.z + box.height;
            if (top > maxBoxTop) maxBoxTop = top;
          }
        }
        const renderedHeight =
          maxBoxTop > 0
            ? effBaseH + maxBoxTop
            : p.totalHeightWithBase > 0
              ? p.totalHeightWithBase
              : p.usedHeight + effBaseH;

        palletYBaseMap.set(p.palletNumber, {
          yBase: metrics.deckY + cumulativeHeight,
          actualH: renderedHeight,
        });
        cumulativeHeight += renderedHeight;
      }
    });

    truckPallets.forEach((pallet) => {
      const effSettings = getEffectiveSettingsForPlan(pallet, settings);
      const isFloor = Boolean(pallet.isFloorZone || is4W);
      const bay = isFloor
        ? { x: 0, z: 0 }
        : getBayCenter(pallet.bayNumber, metrics, maxBays);
      const posInfo = palletYBaseMap.get(pallet.palletNumber);
      const yBase = posInfo ? posInfo.yBase : metrics.deckY;
      const actualH = posInfo ? posInfo.actualH : pallet.totalHeightWithBase;

      const palletGroup = new THREE.Group();
      palletGroup.position.set(bay.x, yBase, bay.z);
      palletGroup.rotation.y = isFloor || !metrics.rotatedDeck ? Math.PI * 0.5 : 0;
      palletGroup.userData = { palletNumber: pallet.palletNumber };

      if (!isFloor && effSettings.usePalletBase) {
        palletGroup.add(factory.createPalletBaseMesh(effSettings));
      }

      for (const layer of pallet.layers) {
        for (const box of layer.boxes) {
          const isDimmedByFilter = Boolean(
            (highlightedSupplier && box.supplier !== highlightedSupplier) ||
              (highlightedDeliveryPoint &&
                box.deliveryPoint !== highlightedDeliveryPoint),
          );
          const mesh = factory.createPlacedLoadModel(box, isDimmedByFilter);
          const center = placedBoxToThreeCenter(box, effSettings);
          mesh.position.set(center.x, center.y, center.z);
          mesh.traverse((part) => {
            if (!(part instanceof THREE.Mesh)) return;
            part.castShadow = !isDimmedByFilter;
            part.receiveShadow = true;
            part.userData = { palletNumber: pallet.palletNumber, boxId: box.id };
          });
          palletGroup.add(mesh);
        }
      }

      const dock = pallet.deliveryPoint.trim().toUpperCase();
      const dockMaterial = dock === '7D' || dock === '7E' ? dockLineMaterials[dock] : undefined;
      if (!isFloor && dockMaterial) {
        const halfWidth = effSettings.palletWidth * 0.5 + 0.003;
        const halfLength = effSettings.palletLength * 0.5 + 0.003;
        const y = Math.max(0.006, baseH6W + 0.005);
        const outline = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-halfWidth, y, -halfLength),
          new THREE.Vector3(halfWidth, y, -halfLength),
          new THREE.Vector3(halfWidth, y, halfLength),
          new THREE.Vector3(-halfWidth, y, halfLength),
        ]);
        palletGroup.add(new THREE.LineLoop(outline, dockMaterial));
      }

      const boxH = Math.max(0.2, actualH + 0.02);
      const selEdges = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(
          effSettings.palletWidth + 0.04,
          boxH,
          effSettings.palletLength + 0.04,
        ),
      );
      const selectionRing = new THREE.LineSegments(selEdges, selLineMat);
      selectionRing.position.set(0, boxH * 0.5, 0);
      selectionRing.visible =
        pallet.palletNumber === selectedPalletNumberRef.current;
      palletGroup.add(selectionRing);

      const matchesTier =
        isFloor ||
        tierFilterRef.current === 'all' ||
        pallet.tier === tierFilterRef.current;
      palletGroup.visible = matchesTier;

      root.add(palletGroup);
      palletEntriesRef.current.set(pallet.palletNumber, {
        tier: pallet.tier,
        group: palletGroup,
        selectionRing,
      });
    });

    return () => {
      selLineMat.dispose();
      Object.values(dockLineMaterials).forEach((material) => material.dispose());
    };
  }, [
    truckPallets,
    settings,
    metrics,
    is4W,
    highlightedSupplier,
    highlightedDeliveryPoint,
    webglError,
  ]);

  // Instant tier & selection updates
  useEffect(() => {
    palletEntriesRef.current.forEach((entry, palletNumber) => {
      const matchesTier =
        is4W || tierFilter === 'all' || entry.tier === tierFilter;
      entry.group.visible = matchesTier;
      entry.selectionRing.visible =
        matchesTier && palletNumber === selectedPalletNumber;
    });
  }, [tierFilter, selectedPalletNumber, is4W]);

  if (webglError) {
    return (
      <TruckLayoutView
        pallets={pallets}
        trucksUsed={trucksUsed}
        settings={settings}
        selectedPalletNumber={selectedPalletNumber}
        onSelectPallet={onSelectPallet}
        lang={lang}
        highlightedSupplier={highlightedSupplier}
        darkMode={darkMode}
      />
    );
  }

  const tierList = is4W || truckPallets.some(load => load.isFloorZone)
    ? []
    : Array.from(
        { length: Math.max(1, Math.floor(settings.palletTiers)) },
        (_, i) => i + 1,
      );
  const selectedPalletObj =
    pallets.find((p) => p.palletNumber === selectedPalletNumber) ?? null;

  const wallToggleLabel = is4W
    ? wallOpen
      ? t('closeSideWall')
      : t('openSideWall')
    : wallOpen
      ? lang === 'th'
        ? 'ปิดปีกนก'
        : 'Close Wings'
      : lang === 'th'
        ? 'เปิดปีกนก'
        : 'Open Wings';

  return (
    <section className="panel-card overflow-hidden">
      {/* Compact NexERP Toolbar (ZERO Play / Load Step controls!) */}
      <div className="panel-header flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            {settings.vehicleName ?? (is4W ? t('vehicle4W') : t('view3DTruck'))} (
            {is4W
              ? `${settings.truck4W.width.toFixed(2)}×${settings.truck4W.length.toFixed(2)}×${settings.truck4W.height.toFixed(2)}m`
              : truckPallets.some(load => load.isFloorZone)
                ? t('floorZone')
                : `${truckPallets.length}/${maxPalletsPerTruck}`}
            )
          </span>
          {!is4W && <span className="inline-flex gap-2 text-[10px] font-semibold">
            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800 dark:bg-sky-950 dark:text-sky-300">7D</span>
            <span className="rounded bg-purple-100 px-1.5 py-0.5 text-purple-800 dark:bg-purple-950 dark:text-purple-300">7E</span>
          </span>}
          {!is4W && !settings.usePalletBase && (
            <span className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 rounded-md">
              {t('floorZone')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Multi-truck switcher */}
          {truckCount > 1 && (
            <div className="inline-flex items-center gap-1">
              {Array.from({ length: truckCount }, (_, i) => {
                const tn = i + 1;
                const cnt = pallets.filter((p) => p.truckNumber === tn).length;
                return (
                  <button
                    key={tn}
                    type="button"
                    onClick={() => setActiveTruck(tn)}
                    className={
                      activeTruck === tn ? 'btn-primary py-1' : 'btn-flat py-1'
                    }
                  >
                    #{tn} {!is4W ? `(${cnt})` : ''}
                  </button>
                );
              })}
            </div>
          )}

          {/* Open / Close Wings (6W) or Side Wall (4W) */}
          <button
            type="button"
            onClick={() => setWallOpen((v) => !v)}
            className={wallOpen ? 'btn-primary py-1' : 'btn-flat py-1'}
          >
            {is4W ? (
              <PanelRightOpen className="h-3.5 w-3.5" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5" />
            )}
            <span>{wallToggleLabel}</span>
          </button>

          {/* Dynamic Tier Filter (6W multi-tier only) */}
          {tierList.length > 1 && (
            <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 rounded-lg">
              <Layers className="mx-1 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <button
                type="button"
                onClick={() => setTierFilter('all')}
                className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                  tierFilter === 'all'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                }`}
              >
                {t('allTiers')}
              </button>
              {tierList.map((tierNum) => (
                <button
                  key={tierNum}
                  type="button"
                  onClick={() => setTierFilter(tierNum)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                    tierFilter === tierNum
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                  }`}
                >
                  T{tierNum}
                </button>
              ))}
            </div>
          )}

          {/* Camera Presets */}
          <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 rounded-lg">
            <Camera className="mx-1 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            {(
              [
                ['side', t('camSide')],
                ['iso', t('camIso')],
                ['top', t('camTop')],
                ['rear', t('camRear')],
              ] as Array<[CameraPresetKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyCameraPreset(key)}
                className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                  activePreset === key
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyCameraPreset('side')}
              className="p-1 text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 rounded-md cursor-pointer"
              title={t('resetView')}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3D Viewport */}
      <div className="relative h-[430px] w-full bg-slate-100 dark:bg-slate-900 sm:h-[470px]">
        <div ref={mountRef} className="h-full w-full" />

        {/* Selected Pallet Pill */}
        {selectedPalletObj && (
          <div className="absolute right-3 top-3 flex items-center gap-2.5 border border-teal-200 dark:border-teal-700 bg-white/95 dark:bg-slate-800/95 px-3 py-2 text-[11px] rounded-xl shadow-sm">
            <div>
              <div className="flex items-center gap-1 font-bold text-slate-900 dark:text-slate-100">
                {selectedPalletObj.isFloorZone
                  ? `Truck #${selectedPalletObj.truckNumber} • ${t('floorZone')}`
                  : `P#${selectedPalletObj.palletNumber} • ${t('bayLabel')} #${selectedPalletObj.bayNumber} • ${t('tierLabel')} ${selectedPalletObj.tier}`}
                {selectedPalletObj.noPalletStack && !selectedPalletObj.isFloorZone && (
                  <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                )}
              </div>
              <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                {selectedPalletObj.boxCount} {t('simpleBoxes')} •{' '}
                {t('simpleHeight')}{' '}
                {selectedPalletObj.totalHeightWithBase.toFixed(2)}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => (onOpenInspector ?? onSelectPallet)(selectedPalletObj.palletNumber)}
              className="btn-primary py-1 px-2.5 text-[11px]"
            >
              <Eye className="h-3 w-3" />
              {t('palletInspector')}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
