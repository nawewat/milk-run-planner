import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  Camera,
  Image as ImageIcon,
  Layers,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import type { BoxAppearanceStore } from '../../types/appearance';
import { resolveBoxAppearance } from '../../types/appearance';
import {
  BOX_CATEGORY_META,
  LabelEdge,
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  PalletPlan,
  PlacedBox,
} from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
  placedBoxToThreeCenter,
} from './textureFactory';

export interface Pallet3DViewProps {
  pallet: PalletPlan;
  appearanceStore?: BoxAppearanceStore;
  highlightedLayerIndex?: number | null;
  selectedBoxId?: string | null;
  onSelectBox?: (box: PlacedBox | null) => void;
  compact?: boolean;
}

type PalletCameraPreset = 'front-right' | 'front-left' | 'back-right' | 'top-iso';

const EXPLODE_GAP = 0.22;

const PALLET_CAMERAS: Record<
  PalletCameraPreset,
  { labelEn: string; labelTh: string; pos: [number, number, number] }
> = {
  'front-right': {
    labelEn: 'Front-Right',
    labelTh: 'หน้า-ขวา',
    pos: [1.95, 1.48, 2.05],
  },
  'front-left': {
    labelEn: 'Front-Left',
    labelTh: 'หน้า-ซ้าย',
    pos: [-1.95, 1.48, 2.05],
  },
  'back-right': {
    labelEn: 'Back-Right',
    labelTh: 'หลัง-ขวา',
    pos: [1.95, 1.48, -2.05],
  },
  'top-iso': {
    labelEn: 'Top-Iso',
    labelTh: 'มุมบนเฉียง',
    pos: [0.01, 2.85, 1.35],
  },
};

const LABEL_EDGE_TEXT: Record<LabelEdge, { en: string; th: string }> = {
  front: { en: 'FRONT (y=0)', th: 'ด้านหน้า' },
  back: { en: 'BACK (y=1.20m)', th: 'ด้านหลัง' },
  left: { en: 'LEFT (x=0)', th: 'ด้านซ้าย' },
  right: { en: 'RIGHT (x=1.10m)', th: 'ด้านขวา' },
};

function createFloorDecalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);

    // Subtle footprint pad in center
    ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.fillRect(102, 86, 308, 340);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.strokeRect(102, 86, 308, 340);

    ctx.font = 'bold 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // +Z is FRONT (bottom of plane when plane rotated -PI/2 around X)
    ctx.fillStyle = '#0f172a';
    ctx.fillText('▲ FRONT (y=0 • 1.10m)', 256, 462);

    ctx.fillStyle = '#475569';
    ctx.fillText('BACK (y=1.20m)', 256, 46);

    ctx.save();
    ctx.translate(48, 256);
    ctx.rotate(-Math.PI * 0.5);
    ctx.fillStyle = '#334155';
    ctx.fillText('LEFT (x=0 • 1.20m)', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(464, 256);
    ctx.rotate(Math.PI * 0.5);
    ctx.fillStyle = '#475569';
    ctx.fillText('RIGHT (x=1.10m)', 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createTextSprite(
  text: string,
  bgColor: string,
  textColor: string,
  borderColor: string,
): { sprite: THREE.Sprite; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 5;
    ctx.fillRect(4, 6, 248, 52);
    ctx.strokeRect(4, 6, 248, 52);

    ctx.fillStyle = textColor;
    ctx.font = 'bold 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 33);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.46, 0.115, 1);

  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

/**
 * Lightweight SVG fallback rendered only if WebGL initialization throws.
 */
const Pallet3DSvgFallback: React.FC<{
  pallet: PalletPlan;
  appearanceStore?: BoxAppearanceStore;
  visibleLayers: number;
  exploded: boolean;
}> = ({ pallet, appearanceStore, visibleLayers, exploded }) => {
  const w = 520;
  const h = 380;
  const scale = 175;
  const ox = w * 0.5;
  const oy = h * 0.78;
  const cosY = Math.cos((35 * Math.PI) / 180);
  const sinY = Math.sin((35 * Math.PI) / 180);
  const cosP = Math.cos((26 * Math.PI) / 180);
  const sinP = Math.sin((26 * Math.PI) / 180);

  const proj = (x: number, y: number, z: number) => {
    const dx = x - PALLET_WIDTH * 0.5;
    const dy = y - PALLET_LENGTH * 0.5;
    const rx = dx * cosY - dy * sinY;
    const ry = dx * sinY + dy * cosY;
    return `${(ox + rx * scale).toFixed(1)},${(oy - z * cosP * scale - ry * sinP * scale).toFixed(1)}`;
  };

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full bg-slate-50">
      <polygon
        points={[
          proj(0, 0, PALLET_BASE_HEIGHT),
          proj(PALLET_WIDTH, 0, PALLET_BASE_HEIGHT),
          proj(PALLET_WIDTH, PALLET_LENGTH, PALLET_BASE_HEIGHT),
          proj(0, PALLET_LENGTH, PALLET_BASE_HEIGHT),
        ].join(' ')}
        fill="#c48f52"
        stroke="#784f26"
      />
      {pallet.layers.slice(0, visibleLayers).map((layer, idx) => {
        const zOff = PALLET_BASE_HEIGHT + (exploded ? (idx + 1) * EXPLODE_GAP : 0);
        return layer.boxes.map((box) => {
          const app = resolveBoxAppearance(box.category, box.sku, appearanceStore);
          const z1 = zOff + box.z;
          const z2 = z1 + box.height;
          return (
            <g key={box.id}>
              <polygon
                points={[
                  proj(box.x, box.y, z1),
                  proj(box.x + box.width, box.y, z1),
                  proj(box.x + box.width, box.y, z2),
                  proj(box.x, box.y, z2),
                ].join(' ')}
                fill={app.primaryColor}
                stroke="#0f172a"
                strokeWidth={0.9}
              />
              <polygon
                points={[
                  proj(box.x, box.y, z2),
                  proj(box.x + box.width, box.y, z2),
                  proj(box.x + box.width, box.y + box.length, z2),
                  proj(box.x, box.y + box.length, z2),
                ].join(' ')}
                fill={app.primaryColor}
                fillOpacity={0.85}
                stroke="#0f172a"
                strokeWidth={0.9}
              />
            </g>
          );
        });
      })}
    </svg>
  );
};

export const Pallet3DView: React.FC<Pallet3DViewProps> = ({
  pallet,
  appearanceStore,
  highlightedLayerIndex = null,
  selectedBoxId = null,
  onSelectBox,
  compact = false,
}) => {
  const [webglError, setWebglError] = useState<boolean>(false);
  const [exploded, setExploded] = useState<boolean>(false);
  const [visibleLayers, setVisibleLayers] = useState<number>(
    Math.max(1, pallet.layers.length),
  );
  const [activePreset, setActivePreset] =
    useState<PalletCameraPreset>('front-right');
  const [hoveredBox, setHoveredBox] = useState<PlacedBox | null>(null);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(
    null,
  );

  // Sync visibleLayers when pallet changes
  useEffect(() => {
    setVisibleLayers(Math.max(1, pallet.layers.length));
    setHoveredBox(null);
    setInternalSelectedId(null);
  }, [pallet.palletNumber, pallet.layers.length]);

  const activeSelectedId = selectedBoxId ?? internalSelectedId;

  const activeBox: PlacedBox | null = useMemo(() => {
    if (hoveredBox) return hoveredBox;
    if (!activeSelectedId) return null;
    for (const layer of pallet.layers) {
      const found = layer.boxes.find((b) => b.id === activeSelectedId);
      if (found) return found;
    }
    return null;
  }, [hoveredBox, activeSelectedId, pallet]);

  const activeBoxAppearance = useMemo(() => {
    if (!activeBox) return null;
    return resolveBoxAppearance(activeBox.category, activeBox.sku, appearanceStore);
  }, [activeBox, appearanceStore]);

  // Persistent Three.js refs
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const contentRootRef = useRef<THREE.Group | null>(null);
  const boxLookupRef = useRef<Map<string, PlacedBox>>(new Map());
  const textureFactoryRef = useRef<BoxTextureFactory | null>(null);
  const spriteDisposersRef = useRef<Array<() => void>>([]);
  const onSelectBoxRef = useRef(onSelectBox);
  onSelectBoxRef.current = onSelectBox;
  const activeSelectedIdRef = useRef(activeSelectedId);
  activeSelectedIdRef.current = activeSelectedId;

  const applyCameraPreset = useCallback(
    (preset: PalletCameraPreset) => {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      const cfg = PALLET_CAMERAS[preset];
      const targetY = exploded
        ? 0.65 + pallet.layers.length * EXPLODE_GAP * 0.35
        : 0.62;
      cam.position.set(
        cfg.pos[0],
        cfg.pos[1] + (exploded ? 0.35 : 0),
        cfg.pos[2],
      );
      ctrl.target.set(0, targetY, 0);
      ctrl.update();
      setActivePreset(preset);
    },
    [exploded, pallet.layers.length],
  );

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

    const width = Math.max(280, container.clientWidth);
    const height = Math.max(300, container.clientHeight);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f1f5f9');

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
    const startPos = PALLET_CAMERAS['front-right'].pos;
    camera.position.set(startPos[0], startPos[1], startPos[2]);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.1;
    controls.maxDistance = 6.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0.62, 0);
    controls.update();
    controlsRef.current = controls;

    // Clean studio warehouse lighting
    const hemi = new THREE.HemisphereLight('#ffffff', '#94a3b8', 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffffff', 1.15);
    keyLight.position.set(3.2, 5.2, 3.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#bae6fd', 0.45);
    rimLight.position.set(-3.0, 2.8, -2.5);
    scene.add(rimLight);

    // Subtle floor + directional edge decal
    const floorGeo = new THREE.PlaneGeometry(8, 8);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.95,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const decalTex = createFloorDecalTexture();
    const decalGeo = new THREE.PlaneGeometry(1.85, 1.85);
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      depthWrite: false,
    });
    const decalMesh = new THREE.Mesh(decalGeo, decalMat);
    decalMesh.rotation.x = -Math.PI * 0.5;
    decalMesh.position.y = 0.003;
    scene.add(decalMesh);

    const contentRoot = new THREE.Group();
    scene.add(contentRoot);
    contentRootRef.current = contentRoot;

    // Raycaster for hover + click inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const pickBoxFromEvent = (e: PointerEvent): PlacedBox | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(contentRoot.children, true);
      for (const hit of hits) {
        const boxId = hit.object.userData?.boxId;
        if (typeof boxId === 'string') {
          return boxLookupRef.current.get(boxId) ?? null;
        }
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const box = pickBoxFromEvent(e);
      if (box) {
        const nextId = activeSelectedIdRef.current === box.id ? null : box.id;
        setInternalSelectedId(nextId);
        onSelectBoxRef.current?.(nextId ? box : null);
      } else {
        setInternalSelectedId(null);
        onSelectBoxRef.current?.(null);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const box = pickBoxFromEvent(e);
      renderer.domElement.style.cursor = box ? 'pointer' : 'grab';
      setHoveredBox((cur) => {
        if (cur?.id === box?.id) return cur;
        return box;
      });
    };

    const handlePointerLeave = () => {
      setHoveredBox(null);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(280, container.clientWidth);
      const nh = Math.max(300, container.clientHeight);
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
      renderer.domElement.removeEventListener(
        'pointerleave',
        handlePointerLeave,
      );
      controls.dispose();
      if (contentRootRef.current) {
        disposeObjectGeometries(contentRootRef.current);
      }
      spriteDisposersRef.current.forEach((fn) => fn());
      spriteDisposersRef.current = [];
      textureFactoryRef.current?.dispose();
      textureFactoryRef.current = null;
      floorGeo.dispose();
      floorMat.dispose();
      decalGeo.dispose();
      decalMat.dispose();
      decalTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  // Rebuild pallet base, boxes, max envelope & height ticks whenever state changes
  useEffect(() => {
    const root = contentRootRef.current;
    if (!root || webglError) return;

    disposeObjectGeometries(root);
    root.clear();
    boxLookupRef.current.clear();
    spriteDisposersRef.current.forEach((fn) => fn());
    spriteDisposersRef.current = [];
    textureFactoryRef.current?.dispose();

    const factory = new BoxTextureFactory();
    textureFactoryRef.current = factory;

    const disposableMats: THREE.Material[] = [];

    // 1. 0.13m 4-way pallet base
    root.add(factory.createPalletBaseMesh());

    // 2. Translucent 1.10 x 1.20 x 1.23m max-envelope wireframe + height ticks
    if (!exploded) {
      const envGeo = new THREE.BoxGeometry(
        PALLET_WIDTH,
        PALLET_MAX_TOTAL_HEIGHT,
        PALLET_LENGTH,
      );
      const envEdges = new THREE.EdgesGeometry(envGeo);
      envGeo.dispose();
      const envMat = new THREE.LineDashedMaterial({
        color: '#dc2626',
        dashSize: 0.05,
        gapSize: 0.035,
        transparent: true,
        opacity: 0.65,
      });
      disposableMats.push(envMat);
      const envLines = new THREE.LineSegments(envEdges, envMat);
      envLines.computeLineDistances();
      envLines.position.set(0, PALLET_MAX_TOTAL_HEIGHT * 0.5, 0);
      root.add(envLines);

      // Vertical Height Ruler pole at Front-Left corner (-W/2 - 0.12, y, +L/2)
      const poleX = -PALLET_WIDTH * 0.5 - 0.14;
      const poleZ = PALLET_LENGTH * 0.5;
      const polePts = [
        new THREE.Vector3(poleX, 0, poleZ),
        new THREE.Vector3(poleX, PALLET_MAX_TOTAL_HEIGHT, poleZ),
      ];
      const poleGeo = new THREE.BufferGeometry().setFromPoints(polePts);
      const poleMat = new THREE.LineBasicMaterial({ color: '#475569' });
      disposableMats.push(poleMat);
      root.add(new THREE.Line(poleGeo, poleMat));

      const addTickSprite = (
        yVal: number,
        label: string,
        bg: string,
        fg: string,
        border: string,
      ) => {
        const tickGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(poleX - 0.04, yVal, poleZ),
          new THREE.Vector3(poleX + 0.06, yVal, poleZ),
        ]);
        const tickMat = new THREE.LineBasicMaterial({ color: border });
        disposableMats.push(tickMat);
        root.add(new THREE.Line(tickGeo, tickMat));

        const { sprite, dispose } = createTextSprite(label, bg, fg, border);
        sprite.position.set(poleX - 0.28, yVal, poleZ);
        root.add(sprite);
        spriteDisposersRef.current.push(dispose);
      };

      addTickSprite(PALLET_BASE_HEIGHT, '0.13m Base', '#fef3c7', '#92400e', '#d97706');
      addTickSprite(
        PALLET_MAX_TOTAL_HEIGHT,
        '1.23m MAX',
        '#fef2f2',
        '#b91c1c',
        '#dc2626',
      );
      if (Math.abs(pallet.totalHeightWithBase - PALLET_MAX_TOTAL_HEIGHT) > 0.11) {
        addTickSprite(
          pallet.totalHeightWithBase,
          `${pallet.totalHeightWithBase.toFixed(2)}m Used`,
          '#eff6ff',
          '#1d4ed8',
          '#2563eb',
        );
      }
    }

    // 3. Render layers up to visibleLayers
    const shownLayers = pallet.layers.slice(0, visibleLayers);
    const selectOutlineMat = new THREE.LineBasicMaterial({ color: '#38bdf8' });
    disposableMats.push(selectOutlineMat);

    shownLayers.forEach((layer, idx) => {
      const extraZ = exploded ? (idx + 1) * EXPLODE_GAP : 0;
      const isDimmed =
        highlightedLayerIndex !== null &&
        layer.layerIndex !== highlightedLayerIndex;

      if (exploded) {
        const tagY = PALLET_BASE_HEIGHT + extraZ + layer.zStart + layer.height * 0.5;
        const isFragile = layer.categoryGroup === 'FRAGILE';
        const { sprite, dispose } = createTextSprite(
          `L${layer.layerIndex + 1} ${isFragile ? 'TOP' : 'BLACK'}`,
          isFragile ? '#fef3c7' : '#e2e8f0',
          isFragile ? '#92400e' : '#0f172a',
          isFragile ? '#d97706' : '#475569',
        );
        sprite.position.set(-PALLET_WIDTH * 0.5 - 0.34, tagY, 0);
        root.add(sprite);
        spriteDisposersRef.current.push(dispose);
      }

      for (const box of layer.boxes) {
        boxLookupRef.current.set(box.id, box);

        const isSelected = activeSelectedId === box.id;
        const geo = new THREE.BoxGeometry(box.width, box.height, box.length);
        const mats = factory.createMaterialsForPlacedBox(box, appearanceStore, {
          dimmed: isDimmed,
          highlighted: isSelected,
        });
        const mesh = new THREE.Mesh(geo, mats);
        const center = placedBoxToThreeCenter(box, extraZ);
        mesh.position.set(center.x, center.y, center.z);
        mesh.castShadow = !isDimmed;
        mesh.receiveShadow = true;
        mesh.userData = { boxId: box.id };
        root.add(mesh);

        if (isSelected) {
          const edges = new THREE.EdgesGeometry(
            new THREE.BoxGeometry(
              box.width + 0.012,
              box.height + 0.012,
              box.length + 0.012,
            ),
          );
          const outline = new THREE.LineSegments(edges, selectOutlineMat);
          outline.position.set(center.x, center.y, center.z);
          root.add(outline);
        }
      }
    });

    return () => {
      disposableMats.forEach((m) => m.dispose());
    };
  }, [
    pallet,
    appearanceStore,
    exploded,
    visibleLayers,
    highlightedLayerIndex,
    activeSelectedId,
    webglError,
  ]);

  const maxLayers = Math.max(1, pallet.layers.length);

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Box className="h-4 w-4" />
          </span>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              3D WebGL Pallet View (OrbitControls)
            </h4>
            <p className="text-[11px] text-slate-500">
              ลากหมุน 360° / ซูม • แสดงพื้นผิว & รูปภาพจริงหันป้ายออกขอบพาเลท
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 4 Camera Presets */}
          {!webglError && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              <Camera className="mx-1 h-3.5 w-3.5 text-slate-400" />
              {(Object.keys(PALLET_CAMERAS) as PalletCameraPreset[]).map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyCameraPreset(key)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      activePreset === key
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                    title={PALLET_CAMERAS[key].labelEn}
                  >
                    {PALLET_CAMERAS[key].labelTh}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() => applyCameraPreset('front-right')}
                className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
                title="Reset Camera"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Exploded Layer Toggle */}
          <button
            type="button"
            onClick={() => setExploded((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
              exploded
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{exploded ? 'รวมชั้น (Collapse)' : 'แยกชั้น (Explode)'}</span>
          </button>
        </div>
      </div>

      {/* Layer Reveal Slider Strip */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-white px-4 py-1.5 text-xs text-slate-600">
        <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
          แสดงถึงชั้น (Layer Reveal):
        </span>
        <input
          type="range"
          min={1}
          max={maxLayers}
          value={Math.min(visibleLayers, maxLayers)}
          onChange={(e) => setVisibleLayers(Number(e.target.value))}
          disabled={pallet.layers.length <= 1}
          aria-label="Pallet 3D Layer Reveal Slider"
          className="h-1.5 flex-1 cursor-pointer accent-indigo-600 disabled:opacity-40"
        />
        <span className="font-mono text-[11px] font-bold text-slate-800 whitespace-nowrap">
          {Math.min(visibleLayers, maxLayers)} / {maxLayers} ชั้น
        </span>
      </div>

      {/* Main 3D Viewport */}
      <div
        className={`relative w-full bg-slate-100 select-none ${
          compact ? 'h-[400px]' : 'h-[490px]'
        }`}
      >
        {webglError ? (
          <Pallet3DSvgFallback
            pallet={pallet}
            appearanceStore={appearanceStore}
            visibleLayers={visibleLayers}
            exploded={exploded}
          />
        ) : (
          <div ref={mountRef} className="h-full w-full" />
        )}

        {/* Floating Box Inspection Tooltip / Card */}
        {activeBox ? (
          <div className="absolute right-3 top-3 z-10 w-64 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {activeBox.sku}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${BOX_CATEGORY_META[activeBox.category].badgeClass}`}
                  >
                    {activeBox.category}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-700 line-clamp-1">
                  {activeBox.name}
                </p>
              </div>
              {activeBox.fromNextCycle && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  Next
                </span>
              )}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2 text-[11px]">
              <div>
                <span className="text-slate-400">ขนาด (W×L×H):</span>
                <div className="font-mono font-semibold text-slate-800">
                  {activeBox.width.toFixed(2)}×{activeBox.length.toFixed(2)}×
                  {activeBox.height.toFixed(2)}m
                </div>
              </div>
              <div>
                <span className="text-slate-400">การหมุน 2D:</span>
                <div className="font-semibold text-slate-800">
                  {activeBox.rotated ? '90° (Rotated)' : '0° (Standard)'}
                </div>
              </div>
              <div className="col-span-2 flex items-center gap-1 rounded bg-slate-50 px-2 py-1 text-slate-700">
                <Tag className="h-3 w-3 text-indigo-600 shrink-0" />
                <span>ป้ายหันออก:</span>
                <strong className="text-slate-900">
                  {LABEL_EDGE_TEXT[activeBox.labelEdge].th} (
                  {activeBox.labelEdge.toUpperCase()})
                </strong>
              </div>
              {(activeBoxAppearance?.frontImageUrl ||
                activeBoxAppearance?.sideImageUrl) && (
                <div className="col-span-2 flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700">
                  <ImageIcon className="h-3 w-3 shrink-0" />
                  ใช้รูปภาพกล่องจริง (Custom Texture Active)
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="pointer-events-none absolute right-3 top-3 rounded-lg border border-slate-200/80 bg-white/85 px-2.5 py-1.5 text-[11px] text-slate-500 backdrop-blur-xs">
            ชี้หรือคลิกกล่องเพื่อดูรายละเอียด SKU และป้ายบาร์โค้ด
          </div>
        )}
      </div>

      {/* Bottom Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-xs border border-slate-900 bg-white" />
            ด้าน Front/Label หันออกขอบพาเลท
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-dashed border-amber-500 bg-amber-100" />
            ดึงจากรอบถัดไป (Next Cycle)
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          Net {pallet.usedHeight.toFixed(2)}m / {PALLET_NET_HEIGHT.toFixed(2)}m
          • Total {pallet.totalHeightWithBase.toFixed(2)}m /{' '}
          {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m
        </span>
      </div>
    </div>
  );
};
