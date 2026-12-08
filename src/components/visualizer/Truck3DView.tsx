import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Eye,
  FastForward,
  Layers,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Truck,
} from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import { createT } from '../../i18n/translations';
import type { PalletPlan, PalletSettings } from '../../types/milkrun';
import { getMaxPalletsPerTruck } from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
  placedBoxToThreeCenter,
} from './textureFactory';
import { TruckLayoutView } from './TruckLayoutView';

export interface Truck3DViewProps {
  pallets: PalletPlan[];
  trucksUsed: number;
  settings: PalletSettings;
  selectedPalletNumber: number | null;
  onSelectPallet: (palletNumber: number) => void;
  lang: Lang;
}

type CameraPresetKey = 'side' | 'iso' | 'top' | 'rear';

const DECK_Y = 1.04;
const OPEN_WING_ANGLE = (80 * Math.PI) / 180; // ~80 deg gull-wing open for Forklift

interface TruckGeometryMetrics {
  bayCols: number;
  bayStepX: number;
  bayStepZ: number;
  cargoLength: number;
  cargoWidth: number;
  tierStepY: number;
  cargoHeight: number;
}

function computeTruckMetrics(settings: PalletSettings): TruckGeometryMetrics {
  const floorBays = Math.max(1, Math.floor(settings.floorBays));
  const tiers = Math.max(1, Math.floor(settings.palletTiers));
  const bayCols = Math.max(1, Math.ceil(floorBays / 2));
  const bayStepX = settings.palletLength + 0.08;
  const bayStepZ = settings.palletWidth + 0.08;
  const cargoLength = bayCols * bayStepX + 0.34;
  const cargoWidth = bayStepZ * 2 + 0.16;
  const tierStepY = settings.palletMaxTotalHeight + 0.06;
  const cargoHeight = Math.max(1.55, tiers * tierStepY + 0.18);
  return {
    bayCols,
    bayStepX,
    bayStepZ,
    cargoLength,
    cargoWidth,
    tierStepY,
    cargoHeight,
  };
}

function getBayCenter(
  bayNumber: number,
  metrics: TruckGeometryMetrics,
  maxBays: number,
): { x: number; z: number } {
  const clamped = Math.max(1, Math.min(maxBays, bayNumber)) - 1;
  const col = Math.floor(clamped / 2);
  const row = clamped % 2; // 0 = left (-Z), 1 = right (+Z)
  const startX = -((metrics.bayCols - 1) * metrics.bayStepX) * 0.5;
  return {
    x: startX + col * metrics.bayStepX,
    z: row === 0 ? -metrics.bayStepZ * 0.5 : metrics.bayStepZ * 0.5,
  };
}

function createBayFloorTexture(
  bayCols: number,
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

    const padX = 28;
    const padY = 24;
    const cellW = (canvas.width - padX * 2) / bayCols;
    const cellH = (canvas.height - padY * 2) / 2;

    for (let col = 0; col < bayCols; col++) {
      for (let row = 0; row < 2; row++) {
        const bayNum = col * 2 + row + 1;
        if (bayNum > floorBays) continue;
        const x = padX + col * cellW;
        const y = padY + row * cellH;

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

interface BuiltWingTruck {
  group: THREE.Group;
  rightWingPivot: THREE.Group;
  leftWingPivot: THREE.Group;
  struts: WingStrutBinding[];
  updateWingAngle: (angleRad: number) => void;
  dispose: () => void;
}

function buildWingBodyTruck(
  settings: PalletSettings,
  metrics: TruckGeometryMetrics,
): BuiltWingTruck {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const { cargoLength, cargoWidth, cargoHeight, bayCols } = metrics;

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
    bayCols,
    Math.max(1, Math.floor(settings.floorBays)),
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
  const deckGeo = new THREE.BoxGeometry(cargoLength, 0.16, cargoWidth);
  const deckMesh = new THREE.Mesh(deckGeo, [
    chassisMat,
    chassisMat,
    floorMat,
    chassisMat,
    chassisMat,
    chassisMat,
  ]);
  deckMesh.position.set(0, DECK_Y - 0.08, 0);
  deckMesh.receiveShadow = true;
  deckMesh.castShadow = true;
  group.add(deckMesh);

  // Chassis beams
  const beamGeo = new THREE.BoxGeometry(cargoLength + 2.25, 0.24, 0.14);
  for (const zOff of [-0.64, 0.64]) {
    const beam = new THREE.Mesh(beamGeo, chassisMat);
    beam.position.set(-1.05, DECK_Y - 0.28, zOff);
    beam.castShadow = true;
    group.add(beam);
  }

  // Front solid bulkhead (-X)
  const bulkhead = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, cargoHeight, cargoWidth),
    frameMat,
  );
  bulkhead.position.set(
    -cargoLength * 0.5 - 0.04,
    DECK_Y + cargoHeight * 0.5,
    0,
  );
  bulkhead.castShadow = true;
  group.add(bulkhead);

  // Closed & framed Rear Doors (+X — side loading via Forklift!)
  const rearX = cargoLength * 0.5 + 0.04;
  const rearFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, cargoHeight, cargoWidth),
    rearDoorMat,
  );
  rearFrame.position.set(rearX, DECK_Y + cargoHeight * 0.5, 0);
  rearFrame.castShadow = true;
  group.add(rearFrame);

  // Rear door center seam + stainless cam-lock rods + bumper & taillights
  const lockRodGeo = new THREE.CylinderGeometry(0.018, 0.018, cargoHeight - 0.18, 8);
  for (const rz of [-0.34, 0.34]) {
    const rod = new THREE.Mesh(lockRodGeo, frameMat);
    rod.position.set(rearX + 0.06, DECK_Y + cargoHeight * 0.5, rz);
    group.add(rod);
  }
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, cargoWidth - 0.08),
    chassisMat,
  );
  rearBumper.position.set(rearX + 0.04, DECK_Y - 0.24, 0);
  group.add(rearBumper);

  const tailGeo = new THREE.BoxGeometry(0.06, 0.14, 0.3);
  for (const tz of [-cargoWidth * 0.36, cargoWidth * 0.36]) {
    const tail = new THREE.Mesh(tailGeo, taillightMat);
    tail.position.set(rearX + 0.11, DECK_Y - 0.24, tz);
    group.add(tail);
  }

  // Central roof spine beam (hinge rail for both wings)
  const spineW = 0.28;
  const spineBeam = new THREE.Mesh(
    new THREE.BoxGeometry(cargoLength + 0.16, 0.09, spineW),
    frameMat,
  );
  spineBeam.position.set(0, DECK_Y + cargoHeight + 0.02, 0);
  spineBeam.castShadow = true;
  group.add(spineBeam);

  // =========================================================================
  // LEFT & RIGHT SIDE WINGS (Hinged at top roof spine for Forklift loading!)
  // =========================================================================
  const halfSpanZ = cargoWidth * 0.5 - spineW * 0.5;
  const sideDropH = cargoHeight - 0.08;
  const wingThickness = 0.055;

  const buildWingAssembly = (sideSign: 1 | -1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(0, DECK_Y + cargoHeight, sideSign * (spineW * 0.5));

    // Upper roof flap of L-shaped wing
    const roofPanel = new THREE.Mesh(
      new THREE.BoxGeometry(cargoLength - 0.04, wingThickness, halfSpanZ),
      wingOuterMat,
    );
    roofPanel.position.set(0, 0, sideSign * (halfSpanZ * 0.5));
    roofPanel.castShadow = true;
    pivot.add(roofPanel);

    // Side wing door panel hanging down from outer roof edge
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

    // Horizontal aluminum corrugation ribs + blue logistics livery stripe on side panel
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

  const rightWingPivot = buildWingAssembly(1); // +Z side
  const leftWingPivot = buildWingAssembly(-1); // -Z side
  group.add(rightWingPivot);
  group.add(leftWingPivot);

  // 4 Hydraulic Lift Struts anchored flush to front bulkhead & rear door frame
  const struts: WingStrutBinding[] = [];
  const strutGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, 10);
  const bracketGeo = new THREE.BoxGeometry(0.06, 0.07, 0.07);
  const strutXPositions = [-cargoLength * 0.5 + 0.03, cargoLength * 0.5 - 0.02];

  for (const sx of strutXPositions) {
    // Right wing strut (+Z)
    const rBase = new THREE.Vector3(sx, DECK_Y + cargoHeight - 0.58, 0.24);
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

    // Left wing strut (-Z)
    const lBase = new THREE.Vector3(sx, DECK_Y + cargoHeight - 0.58, -0.24);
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

  const updateWingAngle = (angleRad: number) => {
    // +Z right wing rotates negative around X to lift upward & outward
    rightWingPivot.rotation.x = -angleRad;
    // -Z left wing rotates positive around X to lift upward & outward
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

  updateWingAngle(OPEN_WING_ANGLE);

  // Truck Cab (-X front)
  const cabCenterX = -cargoLength * 0.5 - 1.28;
  const cabMain = new THREE.Mesh(
    new THREE.BoxGeometry(2.12, 2.32, 2.36),
    cabBodyMat,
  );
  cabMain.position.set(cabCenterX, DECK_Y + 0.78, 0);
  cabMain.castShadow = true;
  cabMain.receiveShadow = true;
  group.add(cabMain);

  const cabStripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.16, 0.34, 2.39),
    cabAccentMat,
  );
  cabStripe.position.set(cabCenterX, DECK_Y + 0.24, 0);
  group.add(cabStripe);

  const fairing = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.52, 2.24),
    cabAccentMat,
  );
  fairing.position.set(cabCenterX + 0.24, DECK_Y + 2.18, 0);
  group.add(fairing);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.88, 2.08),
    glassMat,
  );
  windshield.position.set(cabCenterX - 1.06, DECK_Y + 1.2, 0);
  group.add(windshield);

  const sideWinGeo = new THREE.BoxGeometry(0.95, 0.72, 0.06);
  for (const zSide of [-1.19, 1.19]) {
    const win = new THREE.Mesh(sideWinGeo, glassMat);
    win.position.set(cabCenterX - 0.34, DECK_Y + 1.2, zSide);
    group.add(win);
  }

  const bumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.34, 2.44),
    chassisMat,
  );
  bumper.position.set(cabCenterX - 1.12, DECK_Y - 0.34, 0);
  group.add(bumper);

  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.46, 1.4),
    chassisMat,
  );
  grille.position.set(cabCenterX - 1.07, DECK_Y + 0.22, 0);
  group.add(grille);

  const lampGeo = new THREE.BoxGeometry(0.08, 0.18, 0.32);
  for (const zLamp of [-0.9, 0.9]) {
    const lamp = new THREE.Mesh(lampGeo, headlightMat);
    lamp.position.set(cabCenterX - 1.08, DECK_Y - 0.08, zLamp);
    group.add(lamp);
  }

  // Wheels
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

  return {
    group,
    rightWingPivot,
    leftWingPivot,
    struts,
    updateWingAngle,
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
  lang,
}) => {
  const t = useMemo(() => createT(lang), [lang]);
  const truckCount = Math.max(1, trucksUsed);
  const maxPalletsPerTruck = getMaxPalletsPerTruck(settings);
  const metrics = useMemo(() => computeTruckMetrics(settings), [settings]);

  const [activeTruck, setActiveTruck] = useState<number>(1);
  const [tierFilter, setTierFilter] = useState<'all' | number>('all');
  const [wingsOpen, setWingsOpen] = useState<boolean>(true);
  const [webglError, setWebglError] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('side');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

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

  const [visibleCount, setVisibleCount] = useState<number>(truckPallets.length);

  useEffect(() => {
    if (activeTruck > truckCount) setActiveTruck(1);
  }, [activeTruck, truckCount]);

  useEffect(() => {
    if (
      typeof tierFilter === 'number' &&
      tierFilter > Math.max(1, Math.floor(settings.palletTiers))
    ) {
      setTierFilter('all');
    }
  }, [tierFilter, settings.palletTiers]);

  useEffect(() => {
    if (selectedPalletNumber !== null) {
      const found = pallets.find((p) => p.palletNumber === selectedPalletNumber);
      if (found && found.truckNumber !== activeTruck) {
        setActiveTruck(found.truckNumber);
      }
    }
  }, [selectedPalletNumber, pallets, activeTruck]);

  useEffect(() => {
    setVisibleCount(truckPallets.length);
    setIsPlaying(false);
  }, [activeTruck, truckPallets.length]);

  useEffect(() => {
    if (!isPlaying) return;
    if (truckPallets.length === 0) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= truckPallets.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 520);
    return () => window.clearInterval(timer);
  }, [isPlaying, truckPallets.length]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const truckShellRef = useRef<BuiltWingTruck | null>(null);
  const palletsRootRef = useRef<THREE.Group | null>(null);
  const palletEntriesRef = useRef<
    Map<
      number,
      {
        orderIndex: number;
        tier: number;
        group: THREE.Group;
        selectionRing: THREE.LineSegments;
        loadingRing: THREE.LineSegments;
      }
    >
  >(new Map());
  const textureFactoryRef = useRef<BoxTextureFactory | null>(null);

  const wingsOpenRef = useRef<boolean>(wingsOpen);
  wingsOpenRef.current = wingsOpen;
  const currentWingAngleRef = useRef<number>(OPEN_WING_ANGLE);
  const onSelectPalletRef = useRef(onSelectPallet);
  onSelectPalletRef.current = onSelectPallet;
  const selectedPalletNumberRef = useRef(selectedPalletNumber);
  selectedPalletNumberRef.current = selectedPalletNumber;
  const visibleCountRef = useRef(visibleCount);
  visibleCountRef.current = visibleCount;
  const tierFilterRef = useRef<'all' | number>(tierFilter);
  tierFilterRef.current = tierFilter;

  const getCameraPresetCoords = useCallback(
    (preset: CameraPresetKey): { pos: [number, number, number]; target: [number, number, number] } => {
      const span = Math.max(6.5, metrics.cargoLength);
      const midY = DECK_Y + metrics.cargoHeight * 0.45;
      switch (preset) {
        case 'side':
          // Default 3/4 Forklift Side View looking straight into open +Z wing
          return {
            pos: [span * 0.42, midY + 1.55, span * 1.18],
            target: [-0.25, midY, 0],
          };
        case 'iso':
          return {
            pos: [span * 1.02, midY + 3.1, span * 1.05],
            target: [-0.35, midY, 0],
          };
        case 'top':
          return {
            pos: [-0.25, DECK_Y + metrics.cargoHeight + span * 1.25, 0.01],
            target: [-0.25, midY, 0],
          };
        case 'rear':
          return {
            pos: [span * 1.32, midY + 1.1, 2.5],
            target: [0.4, midY, 0],
          };
      }
    },
    [metrics],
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
    scene.background = new THREE.Color('#f1f5f9');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(39, width / height, 0.1, 120);
    camera.position.set(2.9, 3.85, 8.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.2;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(-0.25, 2.25, 0);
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
      color: '#e2e8f0',
      roughness: 0.95,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI * 0.5;
    ground.receiveShadow = true;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(28, 28, '#94a3b8', '#cbd5e1');
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);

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

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(palletsRoot.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (typeof obj.userData?.palletNumber === 'number' && obj.visible) {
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
        let obj: THREE.Object3D | null = h.object;
        while (obj) {
          if (typeof obj.userData?.palletNumber === 'number' && obj.visible) {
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

      // Smoothly animate side wing gull-wing doors open/closed
      const targetAngle = wingsOpenRef.current ? OPEN_WING_ANGLE : 0;
      const diff = targetAngle - currentWingAngleRef.current;
      if (Math.abs(diff) > 0.002) {
        currentWingAngleRef.current += diff * 0.14;
        truckShellRef.current?.updateWingAngle(currentWingAngleRef.current);
      } else if (currentWingAngleRef.current !== targetAngle) {
        currentWingAngleRef.current = targetAngle;
        truckShellRef.current?.updateWingAngle(targetAngle);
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
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  // Rebuild Wing-Body Truck shell dynamically when settings change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || webglError) return;

    if (truckShellRef.current) {
      scene.remove(truckShellRef.current.group);
      truckShellRef.current.dispose();
    }

    const built = buildWingBodyTruck(settings, metrics);
    built.updateWingAngle(currentWingAngleRef.current);
    scene.add(built.group);
    truckShellRef.current = built;

    applyCameraPreset('side');
  }, [settings, metrics, webglError, applyCameraPreset]);

  // Rebuild 3D pallets when truckPallets or settings change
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
    const loadLineMat = new THREE.LineBasicMaterial({ color: '#10b981' });

    const maxBays = Math.max(1, Math.floor(settings.floorBays));
    const baseH = settings.usePalletBase ? Math.max(0, settings.palletBaseHeight) : 0;

    // Group pallets by bayNumber sorted ascending by tier so every Tier 2+ pallet
    // sits 100% flush directly on top of the Tier 1 boxes beneath it (ZERO air gap!)
    const palletsByBay = new Map<number, PalletPlan[]>();
    for (const pallet of truckPallets) {
      const list = palletsByBay.get(pallet.bayNumber);
      if (list) {
        list.push(pallet);
      } else {
        palletsByBay.set(pallet.bayNumber, [pallet]);
      }
    }

    const palletYBaseMap = new Map<number, { yBase: number; actualH: number }>();
    palletsByBay.forEach((bayList) => {
      bayList.sort((a, b) => a.tier - b.tier || a.palletNumber - b.palletNumber);
      let cumulativeHeight = 0;
      for (const p of bayList) {
        // Compute exact top of rendered boxes + base height so zero gap can ever appear
        let maxBoxTop = 0;
        for (const layer of p.layers) {
          for (const box of layer.boxes) {
            const top = box.z + box.height;
            if (top > maxBoxTop) maxBoxTop = top;
          }
        }
        const renderedHeight =
          maxBoxTop > 0
            ? baseH + maxBoxTop
            : p.totalHeightWithBase > 0
              ? p.totalHeightWithBase
              : p.usedHeight + baseH;

        palletYBaseMap.set(p.palletNumber, {
          yBase: DECK_Y + cumulativeHeight,
          actualH: renderedHeight,
        });
        cumulativeHeight += renderedHeight;
      }
    });

    truckPallets.forEach((pallet, orderIdx) => {
      const bay = getBayCenter(pallet.bayNumber, metrics, maxBays);
      const posInfo = palletYBaseMap.get(pallet.palletNumber);
      const yBase = posInfo ? posInfo.yBase : DECK_Y;
      const actualH = posInfo ? posInfo.actualH : pallet.totalHeightWithBase;

      const palletGroup = new THREE.Group();
      palletGroup.position.set(bay.x, yBase, bay.z);
      // Rotate 90 deg so palletLength aligns along truck X and palletWidth across truck Z
      palletGroup.rotation.y = Math.PI * 0.5;
      palletGroup.userData = { palletNumber: pallet.palletNumber };

      // Render wooden pallet base ONLY when settings.usePalletBase === true
      if (settings.usePalletBase) {
        palletGroup.add(factory.createPalletBaseMesh(settings));
      }

      for (const layer of pallet.layers) {
        for (const box of layer.boxes) {
          const geo = new THREE.BoxGeometry(box.width, box.height, box.length);
          const mats = factory.createMaterialsForPlacedBox(box);
          const mesh = new THREE.Mesh(geo, mats);
          const center = placedBoxToThreeCenter(box, settings);
          mesh.position.set(center.x, center.y, center.z);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData = { palletNumber: pallet.palletNumber, boxId: box.id };
          palletGroup.add(mesh);
        }
      }

      const boxH = Math.max(0.2, actualH + 0.02);
      const selEdges = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(
          settings.palletWidth + 0.04,
          boxH,
          settings.palletLength + 0.04,
        ),
      );
      const selectionRing = new THREE.LineSegments(selEdges, selLineMat);
      selectionRing.position.set(0, boxH * 0.5, 0);
      selectionRing.visible =
        pallet.palletNumber === selectedPalletNumberRef.current;
      palletGroup.add(selectionRing);

      const loadEdges = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(
          settings.palletWidth + 0.06,
          boxH + 0.02,
          settings.palletLength + 0.06,
        ),
      );
      const loadingRing = new THREE.LineSegments(loadEdges, loadLineMat);
      loadingRing.position.set(0, boxH * 0.5, 0);
      loadingRing.visible = false;
      palletGroup.add(loadingRing);

      const matchesTier =
        tierFilterRef.current === 'all' ||
        pallet.tier === tierFilterRef.current;
      palletGroup.visible = orderIdx < visibleCountRef.current && matchesTier;

      root.add(palletGroup);
      palletEntriesRef.current.set(pallet.palletNumber, {
        orderIndex: orderIdx,
        tier: pallet.tier,
        group: palletGroup,
        selectionRing,
        loadingRing,
      });
    });

    return () => {
      selLineMat.dispose();
      loadLineMat.dispose();
    };
  }, [truckPallets, settings, metrics, webglError]);

  // Update visibility & highlights instantaneously
  useEffect(() => {
    palletEntriesRef.current.forEach((entry, palletNumber) => {
      const matchesTier = tierFilter === 'all' || entry.tier === tierFilter;
      const isVisible = entry.orderIndex < visibleCount && matchesTier;
      entry.group.visible = isVisible;
      entry.selectionRing.visible =
        isVisible && palletNumber === selectedPalletNumber;
      entry.loadingRing.visible =
        isVisible &&
        visibleCount > 0 &&
        visibleCount < truckPallets.length &&
        entry.orderIndex === visibleCount - 1;
    });
  }, [visibleCount, tierFilter, selectedPalletNumber, truckPallets.length]);

  if (webglError) {
    return (
      <TruckLayoutView
        pallets={pallets}
        trucksUsed={trucksUsed}
        settings={settings}
        selectedPalletNumber={selectedPalletNumber}
        onSelectPallet={onSelectPallet}
        lang={lang}
      />
    );
  }

  const tierList = Array.from(
    { length: Math.max(1, Math.floor(settings.palletTiers)) },
    (_, i) => i + 1,
  );
  const selectedPalletObj =
    pallets.find((p) => p.palletNumber === selectedPalletNumber) ?? null;

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (visibleCount >= truckPallets.length) {
      setVisibleCount(0);
    }
    setIsPlaying(true);
  };

  const wingsLabel = wingsOpen
    ? lang === 'th'
      ? 'ปิดปีกนก'
      : 'Close Wings'
    : lang === 'th'
      ? 'เปิดปีกนก'
      : 'Open Wings';

  return (
    <section className="panel-card overflow-hidden">
      {/* Compact NexERP Toolbar */}
      <div className="panel-header flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-indigo-600" />
          <span className="font-semibold text-slate-800">
            {t('view3DTruck')} ({truckPallets.length}/{maxPalletsPerTruck})
          </span>
          {!settings.usePalletBase && (
            <span className="border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 rounded-md">
              Floor Load (0m)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Multi-truck tabs */}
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
                    className={activeTruck === tn ? 'btn-primary py-1' : 'btn-flat py-1'}
                  >
                    #{tn} ({cnt})
                  </button>
                );
              })}
            </div>
          )}

          {/* Open / Close Side Wings Toggle */}
          <button
            type="button"
            onClick={() => setWingsOpen((v) => !v)}
            className={wingsOpen ? 'btn-primary py-1' : 'btn-flat py-1'}
          >
            <ChevronsUpDown className="h-3.5 w-3.5" />
            <span>{wingsLabel}</span>
          </button>

          {/* Dynamic Tier Filter */}
          {tierList.length > 1 && (
            <div className="inline-flex items-center gap-0.5 border border-slate-200 bg-slate-50 p-0.5 rounded-lg">
              <Layers className="mx-1 h-3.5 w-3.5 text-slate-500" />
              <button
                type="button"
                onClick={() => setTierFilter('all')}
                className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                  tierFilter === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-white'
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
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  T{tierNum}
                </button>
              ))}
            </div>
          )}

          {/* Camera Presets */}
          <div className="inline-flex items-center gap-0.5 border border-slate-200 bg-slate-50 p-0.5 rounded-lg">
            <Camera className="mx-1 h-3.5 w-3.5 text-slate-500" />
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
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyCameraPreset('side')}
              className="p-1 text-slate-500 hover:bg-white rounded-md cursor-pointer"
              title={t('resetView')}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3D Viewport */}
      <div className="relative h-[420px] w-full bg-[#f1f5f9] sm:h-[460px]">
        <div ref={mountRef} className="h-full w-full" />

        {/* Selected Pallet Pill */}
        {selectedPalletObj && (
          <div className="absolute right-3 top-3 flex items-center gap-2.5 border border-indigo-200 bg-white/95 px-3 py-2 text-[11px] rounded-xl shadow-sm">
            <div>
              <div className="flex items-center gap-1 font-bold text-slate-900">
                P#{selectedPalletObj.palletNumber} • {t('bayLabel')} #
                {selectedPalletObj.bayNumber} • {t('tierLabel')}{' '}
                {selectedPalletObj.tier}
                {selectedPalletObj.noPalletStack && (
                  <Lock className="h-3 w-3 text-amber-600" />
                )}
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                {selectedPalletObj.primaryBoxType} •{' '}
                {selectedPalletObj.boxCount} {t('boxesUnit')} •{' '}
                {selectedPalletObj.totalHeightWithBase.toFixed(2)}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectPallet(selectedPalletObj.palletNumber)}
              className="btn-primary py-1 px-2.5 text-[11px]"
            >
              <Eye className="h-3 w-3" />
              {t('palletInspector')}
            </button>
          </div>
        )}
      </div>

      {/* Step-by-Step Loading Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={truckPallets.length === 0}
            className={isPlaying ? 'btn-flat py-1' : 'btn-primary py-1'}
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>{t('pause')}</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>{t('play')}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={visibleCount <= 0}
            onClick={() => {
              setIsPlaying(false);
              setVisibleCount((c) => Math.max(0, c - 1));
            }}
            className="btn-flat px-2 py-1"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={visibleCount >= truckPallets.length}
            onClick={() => {
              setIsPlaying(false);
              setVisibleCount((c) => Math.min(truckPallets.length, c + 1));
            }}
            className="btn-flat px-2 py-1"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={visibleCount === truckPallets.length}
            onClick={() => {
              setIsPlaying(false);
              setVisibleCount(truckPallets.length);
            }}
            className="btn-flat py-1"
          >
            <FastForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-1 min-w-[180px] items-center gap-2.5">
          <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
            {t('loadStep')}:
          </span>
          <input
            type="range"
            min={0}
            max={truckPallets.length}
            value={visibleCount}
            onChange={(e) => {
              setIsPlaying(false);
              setVisibleCount(Number(e.target.value));
            }}
            aria-label={t('loadStep')}
            className="h-1.5 flex-1 cursor-pointer accent-indigo-600"
          />
          <span className="min-w-[88px] text-right font-mono text-[11px] font-bold text-slate-800">
            {visibleCount}/{truckPallets.length}
          </span>
        </div>
      </div>
    </section>
  );
};
