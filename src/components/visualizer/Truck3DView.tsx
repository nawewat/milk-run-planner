import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  FastForward,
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

const BAY_COLS = 10;
const BAY_STEP_X = 1.26; // along truck length (pallet 1.20m + 0.06m gap)
const BAY_STEP_Z = 1.18; // across truck width (pallet 1.10m + 0.08m aisle)
const CARGO_LENGTH = BAY_COLS * BAY_STEP_X + 0.24; // 12.84m
const CARGO_WIDTH = 2.48;
const CARGO_HEIGHT = 2.15;
const DECK_Y = 1.05;

const CAMERA_PRESETS: Record<
  CameraPresetKey,
  { label: string; labelTh: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: {
    label: 'Isometric',
    labelTh: 'มุมเฉียง 3D',
    pos: [9.8, 6.4, 9.8],
    target: [-0.4, 1.8, 0],
  },
  side: {
    label: 'Side',
    labelTh: 'ด้านข้าง',
    pos: [-0.4, 2.5, 13.8],
    target: [-0.4, 1.8, 0],
  },
  rear: {
    label: 'Rear Door',
    labelTh: 'ประตูท้าย',
    pos: [12.4, 2.7, 2.6],
    target: [1.5, 1.8, 0],
  },
  top: {
    label: 'Top',
    labelTh: 'มุมบน',
    pos: [-0.4, 15.8, 0.01],
    target: [-0.4, 1.5, 0],
  },
};

function getBayCenter(slotIndex: number): { x: number; z: number } {
  const col = Math.floor(slotIndex / 2); // 0..9 (front to rear)
  const row = slotIndex % 2; // 0 = left (-Z), 1 = right (+Z)
  const startX = -((BAY_COLS - 1) * BAY_STEP_X) * 0.5;
  return {
    x: startX + col * BAY_STEP_X,
    z: row === 0 ? -BAY_STEP_Z * 0.5 : BAY_STEP_Z * 0.5,
  };
}

function createBayFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Industrial dark slate truck deck floor
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle steel tread strips
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < canvas.height; y += 16) {
      ctx.fillRect(0, y, canvas.width, 6);
    }

    // Yellow safety border perimeter
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    // 20 numbered pallet bays (10 cols x 2 rows)
    const padX = 28;
    const padY = 24;
    const cellW = (canvas.width - padX * 2) / 10;
    const cellH = (canvas.height - padY * 2) / 2;

    for (let col = 0; col < 10; col++) {
      for (let row = 0; row < 2; row++) {
        const slotNum = col * 2 + row + 1;
        const x = padX + col * cellW;
        const y = padY + row * cellH;

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(x + 6, y + 6, cellW - 12, cellH - 12);
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
        ctx.font = 'bold 46px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`S${slotNum}`, x + cellW * 0.5, y + cellH * 0.5);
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
    roughness: 0.7,
    metalness: 0.35,
  });
  const cabBodyMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.35,
    metalness: 0.15,
  });
  const cabAccentMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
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
    roughness: 0.5,
    metalness: 0.5,
  });
  const translucentWallMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.13,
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
    translucentWallMat,
    doorMat,
    headlightMat,
    floorMat,
  );

  // Cargo deck platform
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

  // Chassis longitudinal steel beams
  const beamGeo = new THREE.BoxGeometry(CARGO_LENGTH + 2.4, 0.24, 0.14);
  for (const zOff of [-0.62, 0.62]) {
    const beam = new THREE.Mesh(beamGeo, chassisMat);
    beam.position.set(-1.1, DECK_Y - 0.28, zOff);
    beam.castShadow = true;
    group.add(beam);
  }

  // Front bulkhead solid wall (separating cab from cargo)
  const bulkheadGeo = new THREE.BoxGeometry(0.12, CARGO_HEIGHT, CARGO_WIDTH);
  const bulkhead = new THREE.Mesh(bulkheadGeo, frameMat);
  bulkhead.position.set(
    -CARGO_LENGTH * 0.5 - 0.04,
    DECK_Y + CARGO_HEIGHT * 0.5,
    0,
  );
  bulkhead.castShadow = true;
  group.add(bulkhead);

  // Translucent cargo side walls & roof so pallets stay crystal-clear
  const sideWallGeo = new THREE.PlaneGeometry(CARGO_LENGTH, CARGO_HEIGHT);
  for (const zSide of [-CARGO_WIDTH * 0.5, CARGO_WIDTH * 0.5]) {
    const wall = new THREE.Mesh(sideWallGeo, translucentWallMat);
    wall.position.set(0, DECK_Y + CARGO_HEIGHT * 0.5, zSide);
    group.add(wall);
  }
  const roofGeo = new THREE.PlaneGeometry(CARGO_LENGTH, CARGO_WIDTH);
  const roof = new THREE.Mesh(roofGeo, translucentWallMat);
  roof.rotation.x = -Math.PI * 0.5;
  roof.position.set(0, DECK_Y + CARGO_HEIGHT, 0);
  group.add(roof);

  // Structural corner/top rails & vertical side ribs
  const topRailGeo = new THREE.BoxGeometry(CARGO_LENGTH + 0.12, 0.07, 0.07);
  for (const zSide of [-CARGO_WIDTH * 0.5, CARGO_WIDTH * 0.5]) {
    const rail = new THREE.Mesh(topRailGeo, frameMat);
    rail.position.set(0, DECK_Y + CARGO_HEIGHT, zSide);
    group.add(rail);
  }
  const postGeo = new THREE.BoxGeometry(0.06, CARGO_HEIGHT, 0.06);
  for (let i = 0; i <= 5; i++) {
    const px = -CARGO_LENGTH * 0.5 + (i / 5) * CARGO_LENGTH;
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
  rearCrossBeam.position.set(
    CARGO_LENGTH * 0.5,
    DECK_Y + CARGO_HEIGHT,
    0,
  );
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
  leftDoorPivot.rotation.y = -Math.PI * 0.68; // open outward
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
  rightDoorPivot.rotation.y = Math.PI * 0.68; // open outward
  group.add(rightDoorPivot);

  // Truck Cab on the left (-X front)
  const cabCenterX = -CARGO_LENGTH * 0.5 - 1.35;
  const cabMain = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 2.25, 2.34),
    cabBodyMat,
  );
  cabMain.position.set(cabCenterX, DECK_Y + 0.72, 0);
  cabMain.castShadow = true;
  cabMain.receiveShadow = true;
  group.add(cabMain);

  // Blue logistics livery stripe on cab
  const cabStripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.24, 0.36, 2.37),
    cabAccentMat,
  );
  cabStripe.position.set(cabCenterX, DECK_Y + 0.22, 0);
  group.add(cabStripe);

  // Aerodynamic roof fairing
  const fairing = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.45, 2.2),
    cabAccentMat,
  );
  fairing.position.set(cabCenterX + 0.25, DECK_Y + 2.02, 0);
  group.add(fairing);

  // Front windshield
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.85, 2.06),
    glassMat,
  );
  windshield.position.set(cabCenterX - 1.1, DECK_Y + 1.15, 0);
  group.add(windshield);

  // Side windows
  const sideWinGeo = new THREE.BoxGeometry(0.95, 0.7, 0.06);
  for (const zSide of [-1.18, 1.18]) {
    const win = new THREE.Mesh(sideWinGeo, glassMat);
    win.position.set(cabCenterX - 0.35, DECK_Y + 1.15, zSide);
    group.add(win);
  }

  // Front bumper + grille + headlights
  const bumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.34, 2.42),
    chassisMat,
  );
  bumper.position.set(cabCenterX - 1.16, DECK_Y - 0.34, 0);
  group.add(bumper);

  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.46, 1.4),
    chassisMat,
  );
  grille.position.set(cabCenterX - 1.11, DECK_Y + 0.22, 0);
  group.add(grille);

  const lampGeo = new THREE.BoxGeometry(0.08, 0.18, 0.32);
  for (const zLamp of [-0.9, 0.9]) {
    const lamp = new THREE.Mesh(lampGeo, headlightMat);
    lamp.position.set(cabCenterX - 1.12, DECK_Y - 0.08, zLamp);
    group.add(lamp);
  }

  // Wheels (Front steer axle + Dual rear tandem axles)
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 24);
  wheelGeo.rotateX(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.34, 16);
  hubGeo.rotateX(Math.PI * 0.5);

  const axleXs = [cabCenterX - 0.15, 3.05, 4.35];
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
  const [webglError, setWebglError] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('iso');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const truckPallets = useMemo(
    () =>
      pallets
        .filter((p) => p.truckNumber === activeTruck)
        .sort((a, b) => a.palletNumber - b.palletNumber),
    [pallets, activeTruck],
  );

  const [visibleCount, setVisibleCount] = useState<number>(truckPallets.length);

  // Sync activeTruck when trucksUsed shrinks or selectedPalletNumber belongs to another truck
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

  // Reset visible count to full when truck changes or pallet count changes
  useEffect(() => {
    setVisibleCount(truckPallets.length);
    setIsPlaying(false);
  }, [activeTruck, truckPallets.length]);

  // Auto-step animation timer (~550ms/pallet)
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

  // Refs for persistent Three.js engine
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const palletsRootRef = useRef<THREE.Group | null>(null);
  const palletEntriesRef = useRef<
    Map<
      number,
      {
        slotIndex: number;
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
    scene.background = new THREE.Color('#eef2f7');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 120);
    const iso = CAMERA_PRESETS.iso;
    camera.position.set(iso.pos[0], iso.pos[1], iso.pos[2]);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.5;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(iso.target[0], iso.target[1], iso.target[2]);
    controls.update();
    controlsRef.current = controls;

    // Industrial warehouse lighting
    const hemiLight = new THREE.HemisphereLight('#ffffff', '#94a3b8', 0.9);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#ffffff', 1.15);
    dirLight.position.set(10, 16, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 45;
    dirLight.shadow.camera.left = -12;
    dirLight.shadow.camera.right = 12;
    dirLight.shadow.camera.top = 12;
    dirLight.shadow.camera.bottom = -12;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.4);
    fillLight.position.set(-10, 8, -8);
    scene.add(fillLight);

    // Warehouse ground plane + subtle grid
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

    const gridHelper = new THREE.GridHelper(32, 32, '#94a3b8', '#cbd5e1');
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);

    // 3D Milk Run Truck Shell
    const truckShell = buildTruckShell();
    scene.add(truckShell.group);

    // Dynamic Pallets Container
    const palletsRoot = new THREE.Group();
    scene.add(palletsRoot);
    palletsRootRef.current = palletsRoot;

    // Raycaster for clicking any 3D pallet
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return; // was orbiting, not clicking

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(palletsRoot.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (
            typeof obj.userData?.palletNumber === 'number' &&
            obj.visible
          ) {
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

    // ResizeObserver for crisp responsiveness
    const ro = new ResizeObserver(() => {
      const nw = Math.max(320, container.clientWidth);
      const nh = Math.max(320, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    // Render loop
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

  // Rebuild 3D pallets inside cargo bay when truckPallets or appearanceStore changes
  useEffect(() => {
    const root = palletsRootRef.current;
    if (!root || webglError) return;

    // Clear previous meshes & dispose GPU memory
    disposeObjectGeometries(root);
    root.clear();
    palletEntriesRef.current.clear();
    textureFactoryRef.current?.dispose();

    const factory = new BoxTextureFactory();
    textureFactoryRef.current = factory;

    const selLineMat = new THREE.LineBasicMaterial({ color: '#0ea5e9' });
    const loadLineMat = new THREE.LineBasicMaterial({ color: '#10b981' });

    truckPallets.forEach((pallet, slotIdx) => {
      const bay = getBayCenter(slotIdx);
      const palletGroup = new THREE.Group();
      // Rotate pallet 90 deg so 1.20m length aligns along Truck X and 1.10m width spans Truck Z
      palletGroup.position.set(bay.x, DECK_Y, bay.z);
      palletGroup.rotation.y = Math.PI * 0.5;
      palletGroup.userData = { palletNumber: pallet.palletNumber };

      // 0.13m 4-way pallet base
      const baseMesh = factory.createPalletBaseMesh();
      palletGroup.add(baseMesh);

      // All stacked boxes with real-time appearanceStore textures
      for (const layer of pallet.layers) {
        for (const box of layer.boxes) {
          const geo = new THREE.BoxGeometry(box.width, box.height, box.length);
          const mats = factory.createMaterialsForPlacedBox(
            box,
            appearanceStore,
          );
          const mesh = new THREE.Mesh(geo, mats);
          const center = placedBoxToThreeCenter(box);
          mesh.position.set(center.x, center.y, center.z);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData = { palletNumber: pallet.palletNumber, boxId: box.id };
          palletGroup.add(mesh);
        }
      }

      // Selection highlight wireframe box
      const boxH = Math.max(0.3, pallet.totalHeightWithBase + 0.03);
      const selEdges = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(PALLET_WIDTH + 0.05, boxH, PALLET_LENGTH + 0.05),
      );
      const selectionRing = new THREE.LineSegments(selEdges, selLineMat);
      selectionRing.position.set(0, boxH * 0.5, 0);
      selectionRing.visible =
        pallet.palletNumber === selectedPalletNumberRef.current;
      palletGroup.add(selectionRing);

      // Currently-loading step wireframe highlight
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

      palletGroup.visible = slotIdx < visibleCountRef.current;

      root.add(palletGroup);
      palletEntriesRef.current.set(pallet.palletNumber, {
        slotIndex: slotIdx,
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

  // Update visibility & highlights instantaneously on step-loading / selection changes
  useEffect(() => {
    palletEntriesRef.current.forEach((entry, palletNumber) => {
      const isVisible = entry.slotIndex < visibleCount;
      entry.group.visible = isVisible;
      entry.selectionRing.visible =
        isVisible && palletNumber === selectedPalletNumber;
      entry.loadingRing.visible =
        isVisible &&
        visibleCount > 0 &&
        visibleCount < truckPallets.length &&
        entry.slotIndex === visibleCount - 1;
    });
  }, [visibleCount, selectedPalletNumber, truckPallets.length]);

  if (webglError) {
    return (
      <div className="space-y-2">
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          WebGL 3D ไม่พร้อมใช้งานบนอุปกรณ์นี้ — แสดงผลผังรถบรรทุก 2D แทนอัตโนมัติ
        </div>
        <TruckLayoutView
          pallets={pallets}
          trucksUsed={trucksUsed}
          selectedPalletNumber={selectedPalletNumber}
          onSelectPallet={onSelectPallet}
          appearanceStore={appearanceStore}
        />
      </div>
    );
  }

  const activeLoadingPallet =
    visibleCount > 0 ? truckPallets[visibleCount - 1] ?? null : null;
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

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30">
            <Truck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-bold tracking-tight">
              3D Milk Run Truck Simulator (Interactive WebGL • 20 Pallets/Truck)
            </h3>
            <p className="text-[11px] text-slate-300">
              ลากหมุน 360° • ซูมเข้า-ออก • คลิกพาเลทในตู้รถเพื่อซูมตรวจสอบชั้นวาง 3D/2D
            </p>
          </div>
        </div>

        {/* Truck Switcher + Camera Presets */}
        <div className="flex flex-wrap items-center gap-2">
          {truckCount > 1 && (
            <div className="inline-flex items-center rounded-lg bg-slate-800 p-0.5 border border-slate-700">
              {Array.from({ length: truckCount }, (_, idx) => {
                const tNum = idx + 1;
                const count = pallets.filter((p) => p.truckNumber === tNum).length;
                return (
                  <button
                    key={tNum}
                    type="button"
                    onClick={() => setActiveTruck(tNum)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      activeTruck === tNum
                        ? 'bg-sky-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Truck #{tNum} ({count}/20)
                  </button>
                );
              })}
            </div>
          )}

          <div className="inline-flex items-center rounded-lg bg-slate-800 p-0.5 border border-slate-700">
            <Camera className="mx-1.5 h-3.5 w-3.5 text-slate-400" />
            {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyCameraPreset(key)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  activePreset === key
                    ? 'bg-white text-slate-900'
                    : 'text-slate-300 hover:text-white'
                }`}
                title={CAMERA_PRESETS[key].label}
              >
                {CAMERA_PRESETS[key].labelTh}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyCameraPreset('iso')}
              className="ml-0.5 rounded-md p-1 text-slate-300 hover:bg-slate-700 hover:text-white"
              title="Reset View"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Three.js Canvas Container */}
      <div className="relative h-[430px] w-full bg-slate-100 sm:h-[470px]">
        <div ref={mountRef} className="h-full w-full" />

        {/* Top-Left Live Truck Load Badge */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <div className="rounded-lg border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs shadow-sm backdrop-blur-xs">
            <span className="font-bold text-slate-900">
              Truck #{activeTruck}
            </span>
            <span className="mx-1.5 text-slate-300">|</span>
            <span className="font-mono font-semibold text-indigo-700">
              {visibleCount} / {truckPallets.length} Pallets
            </span>
            <span className="ml-1 text-slate-500">
              (ความจุ {TRUCK_MAX_PALLETS})
            </span>
          </div>

          {activeLoadingPallet && visibleCount < truckPallets.length && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/95 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              กำลังโหลด Pallet #{activeLoadingPallet.palletNumber} (
              {visibleCount}/{truckPallets.length})
            </div>
          )}
        </div>

        {/* Top-Right Selected Pallet Indicator */}
        {selectedPalletObj && (
          <div className="absolute right-3 top-3 flex items-center gap-2 rounded-xl border border-sky-300 bg-white/95 px-3 py-2 text-xs shadow-md backdrop-blur-xs">
            <div>
              <div className="flex items-center gap-1.5 font-bold text-slate-900">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                Pallet #{selectedPalletObj.palletNumber}
                {selectedPalletObj.hasNextCycleItems && (
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedPalletObj.layers.length} ชั้น •{' '}
                {selectedPalletObj.boxCount} กล่อง • สูง{' '}
                {selectedPalletObj.totalHeightWithBase.toFixed(2)}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectPallet(selectedPalletObj.palletNumber)}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 transition-colors cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              ดูรายละเอียดชั้นวาง
            </button>
          </div>
        )}
      </div>

      {/* Step-by-Step Loading Controls Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={truckPallets.length === 0}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white transition-colors disabled:opacity-40 cursor-pointer ${
              isPlaying
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>หยุด (Pause)</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>จำลองโหลดทีละพาเลท (Play)</span>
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
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            title="ถอยหลัง 1 พาเลท (Step Back)"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={visibleCount >= truckPallets.length}
            onClick={() => {
              setIsPlaying(false);
              setVisibleCount((c) => Math.min(truckPallets.length, c + 1));
            }}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            title="ถัดไป 1 พาเลท (Step Forward)"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={visibleCount === truckPallets.length}
            onClick={() => {
              setIsPlaying(false);
              setVisibleCount(truckPallets.length);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <FastForward className="h-3.5 w-3.5" />
            <span>โหลดทั้งหมด</span>
          </button>
        </div>

        {/* Step Slider */}
        <div className="flex flex-1 min-w-[200px] items-center gap-3">
          <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
            ลำดับโหลด (Step):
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
            className="h-1.5 flex-1 cursor-pointer accent-indigo-600"
          />
          <span className="min-w-[118px] text-right font-mono text-xs font-bold text-slate-800">
            {visibleCount === 0
              ? 'รถว่าง (0)'
              : visibleCount === truckPallets.length
                ? `ครบ ${truckPallets.length}/${truckPallets.length} พาเลท`
                : `P#${activeLoadingPallet?.palletNumber ?? visibleCount} (${visibleCount}/${truckPallets.length})`}
          </span>
        </div>
      </div>
    </section>
  );
};
