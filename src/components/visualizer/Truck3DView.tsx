import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  FastForward,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Truck,
} from 'lucide-react';
import type { BoxAppearanceStore } from '../../types/appearance';
import {
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_WIDTH,
  PalletPlan,
  TRUCK_FLOOR_BAYS,
  TRUCK_MAX_PALLETS,
} from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
  placedBoxToThreeCenter,
} from './textureFactory';
import { TruckLayoutView } from './TruckLayoutView';

export interface Truck3DViewProps {
  pallets: PalletPlan[];
  trucksUsed: number;
  selectedPalletNumber: number | null;
  onSelectPallet: (palletNumber: number) => void;
  appearanceStore?: BoxAppearanceStore;
}

type CameraPresetKey = 'iso' | 'side' | 'rear' | 'top';
type TierFilterMode = 'all' | 1 | 2;

const BAY_COLS = 5; // 5 cols x 2 rows = 10 floor bays
const BAY_STEP_X = 1.28; // along truck length (pallet 1.20m + 0.08m gap)
const BAY_STEP_Z = 1.18; // across truck width (pallet 1.10m + 0.08m center aisle)
const CARGO_LENGTH = BAY_COLS * BAY_STEP_X + 0.32; // 6.72m
const CARGO_WIDTH = 2.5;
const TIER_2_OFFSET_Y = 1.28; // vertical pitch between Tier 1 (0) and Tier 2 (+1.28m)
const CARGO_HEIGHT = 2.74;
const DECK_Y = 1.05;

const CAMERA_PRESETS: Record<
  CameraPresetKey,
  {
    label: string;
    labelTh: string;
    pos: [number, number, number];
    target: [number, number, number];
  }
> = {
  iso: {
    label: 'Isometric',
    labelTh: 'Isometric',
    pos: [6.8, 5.2, 6.9],
    target: [-0.3, 2.15, 0],
  },
  side: {
    label: 'Side',
    labelTh: 'Side',
    pos: [-0.3, 2.35, 10.2],
    target: [-0.3, 2.15, 0],
  },
  rear: {
    label: 'Rear',
    labelTh: 'Rear',
    pos: [9.2, 2.55, 2.1],
    target: [0.6, 2.15, 0],
  },
  top: {
    label: 'Top',
    labelTh: 'Top',
    pos: [-0.3, 12.2, 0.01],
    target: [-0.3, 1.8, 0],
  },
};

function getBayCenter(bayNumber: number): { x: number; z: number } {
  const clamped = Math.max(1, Math.min(TRUCK_FLOOR_BAYS, bayNumber)) - 1;
  const col = Math.floor(clamped / 2); // 0..4 (front to rear)
  const row = clamped % 2; // 0 = left (-Z), 1 = right (+Z)
  const startX = -((BAY_COLS - 1) * BAY_STEP_X) * 0.5;
  return {
    x: startX + col * BAY_STEP_X,
    z: row === 0 ? -BAY_STEP_Z * 0.5 : BAY_STEP_Z * 0.5,
  };
}

function createBayFloorTexture(): THREE.CanvasTexture {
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

    // 10 numbered floor bays (5 cols x 2 rows)
    const padX = 28;
    const padY = 24;
    const cellW = (canvas.width - padX * 2) / 5;
    const cellH = (canvas.height - padY * 2) / 2;

    for (let col = 0; col < 5; col++) {
      for (let row = 0; row < 2; row++) {
        const bayNum = col * 2 + row + 1;
        const x = padX + col * cellW;
        const y = padY + row * cellH;

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(x + 8, y + 8, cellW - 16, cellH - 16);
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
        ctx.font = 'bold 48px "JetBrains Mono", monospace';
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

function buildTruckShell(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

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
    color: '#1a5eb8',
    roughness: 0.4,
    metalness: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0c4a6e',
    roughness: 0.16,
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
    roughness: 0.5,
    metalness: 0.5,
  });
  const tierRackMat = new THREE.MeshStandardMaterial({
    color: '#3b82f6',
    roughness: 0.45,
    metalness: 0.55,
    transparent: true,
    opacity: 0.78,
  });
  const tierDeckSheetMat = new THREE.MeshPhysicalMaterial({
    color: '#93c5fd',
    roughness: 0.3,
    metalness: 0.1,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const translucentWallMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.55,
    metalness: 0.2,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 0.7,
  });
  const floorTex = createBayFloorTexture();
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
    tierRackMat,
    tierDeckSheetMat,
    translucentWallMat,
    doorMat,
    headlightMat,
    floorMat,
  );

  // Cargo deck platform (Tier 1 floor)
  const deckGeo = new THREE.BoxGeometry(CARGO_LENGTH, 0.16, CARGO_WIDTH);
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

  // Steel 2-tier mezzanine rack divider at Y = DECK_Y + TIER_2_OFFSET_Y - 0.02
  const rackY = DECK_Y + TIER_2_OFFSET_Y - 0.025;
  const sideRailGeo = new THREE.BoxGeometry(CARGO_LENGTH - 0.12, 0.045, 0.05);
  for (const zPos of [-CARGO_WIDTH * 0.5 + 0.04, 0, CARGO_WIDTH * 0.5 - 0.04]) {
    const rail = new THREE.Mesh(sideRailGeo, tierRackMat);
    rail.position.set(0, rackY, zPos);
    group.add(rail);
  }
  const crossBeamGeo = new THREE.BoxGeometry(0.045, 0.045, CARGO_WIDTH - 0.08);
  for (let col = 0; col <= BAY_COLS; col++) {
    const xPos = -BAY_COLS * BAY_STEP_X * 0.5 + col * BAY_STEP_X;
    const beam = new THREE.Mesh(crossBeamGeo, tierRackMat);
    beam.position.set(xPos, rackY, 0);
    group.add(beam);
  }
  // Subtle translucent Tier 2 floor plane
  const tier2Sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(CARGO_LENGTH - 0.16, CARGO_WIDTH - 0.12),
    tierDeckSheetMat,
  );
  tier2Sheet.rotation.x = -Math.PI * 0.5;
  tier2Sheet.position.set(0, rackY + 0.023, 0);
  group.add(tier2Sheet);

  // Chassis longitudinal steel beams
  const beamGeo = new THREE.BoxGeometry(CARGO_LENGTH + 2.3, 0.24, 0.14);
  for (const zOff of [-0.62, 0.62]) {
    const beam = new THREE.Mesh(beamGeo, chassisMat);
    beam.position.set(-1.05, DECK_Y - 0.28, zOff);
    beam.castShadow = true;
    group.add(beam);
  }

  // Front bulkhead solid wall
  const bulkhead = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, CARGO_HEIGHT, CARGO_WIDTH),
    frameMat,
  );
  bulkhead.position.set(
    -CARGO_LENGTH * 0.5 - 0.04,
    DECK_Y + CARGO_HEIGHT * 0.5,
    0,
  );
  bulkhead.castShadow = true;
  group.add(bulkhead);

  // Translucent cargo side walls & roof
  const sideWallGeo = new THREE.PlaneGeometry(CARGO_LENGTH, CARGO_HEIGHT);
  for (const zSide of [-CARGO_WIDTH * 0.5, CARGO_WIDTH * 0.5]) {
    const wall = new THREE.Mesh(sideWallGeo, translucentWallMat);
    wall.position.set(0, DECK_Y + CARGO_HEIGHT * 0.5, zSide);
    group.add(wall);
  }
  const roof = new THREE.Mesh(
    new THREE.PlaneGeometry(CARGO_LENGTH, CARGO_WIDTH),
    translucentWallMat,
  );
  roof.rotation.x = -Math.PI * 0.5;
  roof.position.set(0, DECK_Y + CARGO_HEIGHT, 0);
  group.add(roof);

  // Structural corner/top rails & vertical side posts
  const topRailGeo = new THREE.BoxGeometry(CARGO_LENGTH + 0.12, 0.07, 0.07);
  for (const zSide of [-CARGO_WIDTH * 0.5, CARGO_WIDTH * 0.5]) {
    const rail = new THREE.Mesh(topRailGeo, frameMat);
    rail.position.set(0, DECK_Y + CARGO_HEIGHT, zSide);
    group.add(rail);
  }
  const postGeo = new THREE.BoxGeometry(0.06, CARGO_HEIGHT, 0.06);
  for (let i = 0; i <= BAY_COLS; i++) {
    const px = -CARGO_LENGTH * 0.5 + (i / BAY_COLS) * CARGO_LENGTH;
    for (const zSide of [-CARGO_WIDTH * 0.5, CARGO_WIDTH * 0.5]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(px, DECK_Y + CARGO_HEIGHT * 0.5, zSide);
      group.add(post);
    }
  }
  const rearCrossBeam = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, CARGO_WIDTH + 0.06),
    frameMat,
  );
  rearCrossBeam.position.set(CARGO_LENGTH * 0.5, DECK_Y + CARGO_HEIGHT, 0);
  group.add(rearCrossBeam);

  // Open rear loading doors swung wide open at +X
  const doorW = CARGO_WIDTH * 0.49;
  const doorGeo = new THREE.BoxGeometry(0.07, CARGO_HEIGHT - 0.04, doorW);
  const leftDoorPivot = new THREE.Group();
  leftDoorPivot.position.set(
    CARGO_LENGTH * 0.5,
    DECK_Y + CARGO_HEIGHT * 0.5,
    -CARGO_WIDTH * 0.5,
  );
  const leftDoorMesh = new THREE.Mesh(doorGeo, doorMat);
  leftDoorMesh.position.set(0, 0, doorW * 0.5);
  leftDoorPivot.add(leftDoorMesh);
  leftDoorPivot.rotation.y = -Math.PI * 0.68;
  group.add(leftDoorPivot);

  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(
    CARGO_LENGTH * 0.5,
    DECK_Y + CARGO_HEIGHT * 0.5,
    CARGO_WIDTH * 0.5,
  );
  const rightDoorMesh = new THREE.Mesh(doorGeo, doorMat);
  rightDoorMesh.position.set(0, 0, -doorW * 0.5);
  rightDoorPivot.add(rightDoorMesh);
  rightDoorPivot.rotation.y = Math.PI * 0.68;
  group.add(rightDoorPivot);

  // Truck Cab on the left (-X front)
  const cabCenterX = -CARGO_LENGTH * 0.5 - 1.3;
  const cabMain = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 2.35, 2.36),
    cabBodyMat,
  );
  cabMain.position.set(cabCenterX, DECK_Y + 0.78, 0);
  cabMain.castShadow = true;
  cabMain.receiveShadow = true;
  group.add(cabMain);

  const cabStripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.19, 0.36, 2.39),
    cabAccentMat,
  );
  cabStripe.position.set(cabCenterX, DECK_Y + 0.24, 0);
  group.add(cabStripe);

  const fairing = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.56, 2.24),
    cabAccentMat,
  );
  fairing.position.set(cabCenterX + 0.25, DECK_Y + 2.22, 0);
  group.add(fairing);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.88, 2.08),
    glassMat,
  );
  windshield.position.set(cabCenterX - 1.07, DECK_Y + 1.2, 0);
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
  bumper.position.set(cabCenterX - 1.13, DECK_Y - 0.34, 0);
  group.add(bumper);

  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.48, 1.42),
    chassisMat,
  );
  grille.position.set(cabCenterX - 1.08, DECK_Y + 0.22, 0);
  group.add(grille);

  const lampGeo = new THREE.BoxGeometry(0.08, 0.18, 0.32);
  for (const zLamp of [-0.9, 0.9]) {
    const lamp = new THREE.Mesh(lampGeo, headlightMat);
    lamp.position.set(cabCenterX - 1.09, DECK_Y - 0.08, zLamp);
    group.add(lamp);
  }

  // Wheels (Front steer axle + Dual rear tandem axles)
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 24);
  wheelGeo.rotateX(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.34, 16);
  hubGeo.rotateX(Math.PI * 0.5);

  const axleXs = [cabCenterX - 0.12, 1.25, 2.42];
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
  selectedPalletNumber,
  onSelectPallet,
  appearanceStore,
}) => {
  const truckCount = Math.max(1, trucksUsed);
  const [activeTruck, setActiveTruck] = useState<number>(1);
  const [tierFilter, setTierFilter] = useState<TierFilterMode>('all');
  const [webglError, setWebglError] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('iso');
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
    if (activeTruck > truckCount) {
      setActiveTruck(1);
    }
  }, [activeTruck, truckCount]);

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
    }, 550);

    return () => window.clearInterval(timer);
  }, [isPlaying, truckPallets.length]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const palletsRootRef = useRef<THREE.Group | null>(null);
  const palletEntriesRef = useRef<
    Map<
      number,
      {
        orderIndex: number;
        tier: 1 | 2;
        group: THREE.Group;
        selectionRing: THREE.LineSegments;
        loadingRing: THREE.LineSegments;
      }
    >
  >(new Map());
  const textureFactoryRef = useRef<BoxTextureFactory | null>(null);
  const onSelectPalletRef = useRef(onSelectPallet);
  onSelectPalletRef.current = onSelectPallet;
  const selectedPalletNumberRef = useRef(selectedPalletNumber);
  selectedPalletNumberRef.current = selectedPalletNumber;
  const visibleCountRef = useRef(visibleCount);
  visibleCountRef.current = visibleCount;
  const tierFilterRef = useRef<TierFilterMode>(tierFilter);
  tierFilterRef.current = tierFilter;

  const applyCameraPreset = useCallback((preset: CameraPresetKey) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const cfg = CAMERA_PRESETS[preset];
    cam.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    ctrl.target.set(cfg.target[0], cfg.target[1], cfg.target[2]);
    ctrl.update();
    setActivePreset(preset);
  }, []);

  // Initialize Three.js WebGL scene once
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
    scene.background = new THREE.Color('#eef3f8');

    const camera = new THREE.PerspectiveCamera(39, width / height, 0.1, 100);
    const iso = CAMERA_PRESETS.iso;
    camera.position.set(iso.pos[0], iso.pos[1], iso.pos[2]);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.2;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(iso.target[0], iso.target[1], iso.target[2]);
    controls.update();
    controlsRef.current = controls;

    const hemiLight = new THREE.HemisphereLight('#ffffff', '#94a3b8', 0.92);
    hemiLight.position.set(0, 18, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#ffffff', 1.15);
    dirLight.position.set(8, 14, 9);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 36;
    dirLight.shadow.camera.left = -9;
    dirLight.shadow.camera.right = 9;
    dirLight.shadow.camera.top = 9;
    dirLight.shadow.camera.bottom = -9;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.42);
    fillLight.position.set(-8, 7, -7);
    scene.add(fillLight);

    const groundGeo = new THREE.PlaneGeometry(40, 40);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#dfe8f2',
      roughness: 0.95,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI * 0.5;
    ground.receiveShadow = true;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(24, 24, '#94a3b8', '#cbd5e1');
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);

    const truckShell = buildTruckShell();
    scene.add(truckShell.group);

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
      const hitVisiblePallet = hits.some((h) => {
        let obj: THREE.Object3D | null = h.object;
        while (obj) {
          if (typeof obj.userData?.palletNumber === 'number' && obj.visible) {
            return true;
          }
          obj = obj.parent;
        }
        return false;
      });
      renderer.domElement.style.cursor = hitVisiblePallet ? 'pointer' : 'grab';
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
      truckShell.dispose();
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

  // Rebuild 3D pallets strictly by bayNumber (1..10) & tier (1 | 2)
  useEffect(() => {
    const root = palletsRootRef.current;
    if (!root || webglError) return;

    disposeObjectGeometries(root);
    root.clear();
    palletEntriesRef.current.clear();
    textureFactoryRef.current?.dispose();

    const factory = new BoxTextureFactory();
    textureFactoryRef.current = factory;

    const selLineMat = new THREE.LineBasicMaterial({ color: '#0ea5e9' });
    const loadLineMat = new THREE.LineBasicMaterial({ color: '#10b981' });

    truckPallets.forEach((pallet, orderIdx) => {
      const bay = getBayCenter(pallet.bayNumber);
      const yBase = DECK_Y + (pallet.tier === 2 ? TIER_2_OFFSET_Y : 0);

      const palletGroup = new THREE.Group();
      palletGroup.position.set(bay.x, yBase, bay.z);
      // Rotate 90 deg so 1.20m aligns along truck X and 1.10m aligns across truck Z
      palletGroup.rotation.y = Math.PI * 0.5;
      palletGroup.userData = { palletNumber: pallet.palletNumber };

      palletGroup.add(factory.createPalletBaseMesh());

      for (const layer of pallet.layers) {
        for (const box of layer.boxes) {
          const geo = new THREE.BoxGeometry(box.width, box.height, box.length);
          const mats = factory.createMaterialsForPlacedBox(box, appearanceStore);
          const mesh = new THREE.Mesh(geo, mats);
          const center = placedBoxToThreeCenter(box);
          mesh.position.set(center.x, center.y, center.z);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData = { palletNumber: pallet.palletNumber, boxId: box.id };
          palletGroup.add(mesh);
        }
      }

      const boxH = Math.max(0.3, pallet.totalHeightWithBase + 0.03);
      const selEdges = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(PALLET_WIDTH + 0.05, boxH, PALLET_LENGTH + 0.05),
      );
      const selectionRing = new THREE.LineSegments(selEdges, selLineMat);
      selectionRing.position.set(0, boxH * 0.5, 0);
      selectionRing.visible =
        pallet.palletNumber === selectedPalletNumberRef.current;
      palletGroup.add(selectionRing);

      const loadEdges = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(
          PALLET_WIDTH + 0.07,
          PALLET_MAX_TOTAL_HEIGHT,
          PALLET_LENGTH + 0.07,
        ),
      );
      const loadingRing = new THREE.LineSegments(loadEdges, loadLineMat);
      loadingRing.position.set(0, PALLET_MAX_TOTAL_HEIGHT * 0.5, 0);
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
  }, [truckPallets, appearanceStore, webglError]);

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
        selectedPalletNumber={selectedPalletNumber}
        onSelectPallet={onSelectPallet}
        appearanceStore={appearanceStore}
      />
    );
  }

  const activeLoadingPallet =
    visibleCount > 0 ? truckPallets[visibleCount - 1] ?? null : null;
  const selectedPalletObj =
    pallets.find((p) => p.palletNumber === selectedPalletNumber) ?? null;

  const tier1Count = truckPallets.filter((p) => p.tier === 1).length;
  const tier2Count = truckPallets.filter((p) => p.tier === 2).length;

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

  return (
    <section className="erp-panel overflow-hidden">
      {/* Crisp ERP Header Toolbar */}
      <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-[#153e75]" />
          <span>
            3D Truck Simulator — 10 Bays × 2 Tiers ({truckPallets.length}/
            {TRUCK_MAX_PALLETS} Pallets)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Truck Switcher */}
          {truckCount > 1 && (
            <div className="inline-flex items-center gap-1">
              {Array.from({ length: truckCount }, (_, idx) => {
                const tNum = idx + 1;
                const count = pallets.filter((p) => p.truckNumber === tNum).length;
                return (
                  <button
                    key={tNum}
                    type="button"
                    onClick={() => setActiveTruck(tNum)}
                    className={
                      activeTruck === tNum ? 'erp-btn-primary' : 'erp-btn'
                    }
                  >
                    Truck #{tNum} ({count}/20)
                  </button>
                );
              })}
            </div>
          )}

          {/* Tier Filter Toggle */}
          <div className="inline-flex items-center gap-0.5 border border-[#9ab6d8] bg-white p-0.5 rounded-[2px]">
            <Layers className="mx-1 h-3.5 w-3.5 text-[#153e75]" />
            <button
              type="button"
              onClick={() => setTierFilter('all')}
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
                tierFilter === 'all'
                  ? 'bg-[#1a5eb8] text-white'
                  : 'text-[#153e75] hover:bg-[#e8f1fb]'
              }`}
            >
              All 20 ({truckPallets.length})
            </button>
            <button
              type="button"
              onClick={() => setTierFilter(1)}
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
                tierFilter === 1
                  ? 'bg-[#1a5eb8] text-white'
                  : 'text-[#153e75] hover:bg-[#e8f1fb]'
              }`}
            >
              Tier 1 ล่าง ({tier1Count})
            </button>
            <button
              type="button"
              onClick={() => setTierFilter(2)}
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
                tierFilter === 2
                  ? 'bg-[#1a5eb8] text-white'
                  : 'text-[#153e75] hover:bg-[#e8f1fb]'
              }`}
            >
              Tier 2 บน ({tier2Count})
            </button>
          </div>

          {/* Camera Presets */}
          <div className="inline-flex items-center gap-0.5 border border-[#9ab6d8] bg-white p-0.5 rounded-[2px]">
            <Camera className="mx-1 h-3.5 w-3.5 text-[#153e75]" />
            {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyCameraPreset(key)}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
                  activePreset === key
                    ? 'bg-[#1a5eb8] text-white'
                    : 'text-[#153e75] hover:bg-[#e8f1fb]'
                }`}
              >
                {CAMERA_PRESETS[key].labelTh}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyCameraPreset('iso')}
              className="p-1 text-[#153e75] hover:bg-[#e8f1fb] rounded-[2px] cursor-pointer"
              title="Reset View"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3D Canvas */}
      <div className="relative h-[420px] w-full bg-[#eef3f8] sm:h-[460px]">
        <div ref={mountRef} className="h-full w-full" />

        {/* Compact Status Tag */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
          <div className="border border-[#b8cce4] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#153e75] rounded-[2px]">
            Truck #{activeTruck} | {visibleCount}/{truckPallets.length} Pallets
            (T1: {tier1Count}, T2: {tier2Count})
          </div>
          {activeLoadingPallet && visibleCount < truckPallets.length && (
            <div className="border border-emerald-400 bg-emerald-50/95 px-2.5 py-1 text-[11px] font-bold text-emerald-800 rounded-[2px]">
              Loading P#{activeLoadingPallet.palletNumber} (Bay #
              {activeLoadingPallet.bayNumber} • T{activeLoadingPallet.tier})
            </div>
          )}
        </div>

        {/* Selected Pallet Quick Jump */}
        {selectedPalletObj && (
          <div className="absolute right-2.5 top-2.5 flex items-center gap-2 border border-[#1a5eb8] bg-white/95 px-2.5 py-1.5 text-[11px] shadow-xs rounded-[2px]">
            <div>
              <div className="flex items-center gap-1 font-bold text-[#153e75]">
                P#{selectedPalletObj.palletNumber} • Bay #
                {selectedPalletObj.bayNumber} • Tier {selectedPalletObj.tier}
                {selectedPalletObj.hasNextCycleItems && (
                  <Sparkles className="h-3 w-3 text-amber-500" />
                )}
              </div>
              <div className="font-mono text-[10px] text-slate-600">
                {selectedPalletObj.layers.length}L • {selectedPalletObj.boxCount}{' '}
                boxes • {selectedPalletObj.totalHeightWithBase.toFixed(2)}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectPallet(selectedPalletObj.palletNumber)}
              className="erp-btn-primary text-[11px] py-1 px-2"
            >
              <Eye className="h-3 w-3" />
              Inspect
            </button>
          </div>
        )}
      </div>

      {/* Step-by-Step Loading Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#b8cce4] bg-[#f4f8fc] px-3 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={truckPallets.length === 0}
            className={isPlaying ? 'erp-btn' : 'erp-btn-primary'}
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Play Load</span>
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
            className="erp-btn px-2"
            title="Step Back"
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
            className="erp-btn px-2"
            title="Step Forward"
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
            className="erp-btn"
          >
            <FastForward className="h-3.5 w-3.5" />
            <span>Load All</span>
          </button>
        </div>

        <div className="flex flex-1 min-w-[200px] items-center gap-2.5">
          <span className="text-[11px] font-semibold text-[#153e75] whitespace-nowrap">
            Step:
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
            aria-label="Step-by-step truck pallet loading slider"
            className="h-1.5 flex-1 cursor-pointer accent-[#1a5eb8]"
          />
          <span className="min-w-[110px] text-right font-mono text-[11px] font-bold text-[#153e75]">
            {visibleCount}/{truckPallets.length} Pallets
          </span>
        </div>
      </div>
    </section>
  );
};
