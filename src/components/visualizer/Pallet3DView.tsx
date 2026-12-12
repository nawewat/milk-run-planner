import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Box,
  Camera,
  Layers,
  Lock,
  RotateCcw,
  RotateCw,
  Tag,
  Trash2,
} from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import { createT } from '../../i18n/translations';
import type {
  LabelEdge,
  PalletPlan,
  PalletSettings,
  PlacedBox,
} from '../../types/milkrun';
import { getNetStackableHeight } from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
  getEffectiveBaseHeight,
  getEffectiveSettingsForPlan,
  placedBoxToThreeCenter,
} from './textureFactory';

export interface Pallet3DViewProps {
  pallet: PalletPlan;
  settings: PalletSettings;
  highlightedLayerIndex?: number | null;
  selectedBoxId?: string | null;
  onSelectBox?: (box: PlacedBox | null) => void;
  compact?: boolean;
  lang: Lang;
  darkMode?: boolean;
  interactiveMode?: boolean;
  activeLayerZ?: number;
  onDropNewBox?: (boxNo: string, x: number, y: number, rotated: boolean) => void;
  onMoveBox?: (boxId: string, x: number, y: number) => void;
  onChangeBoxLayer?: (boxId: string, deltaLayer: number) => void;
  onRotateBox?: (boxId: string) => void;
  onDeleteBox?: (boxId: string) => void;
  onBeginBoxDrag?: () => void;
  onEndBoxDrag?: (boxId: string) => void;
}

type PalletCameraPreset = 'front-right' | 'front-left' | 'back-right' | 'top-iso';

const EXPLODE_GAP = 0.22;

const PALLET_CAMERAS: Record<PalletCameraPreset, [number, number, number]> = {
  'front-right': [1.95, 1.48, 2.05],
  'front-left': [-1.95, 1.48, 2.05],
  'back-right': [1.95, 1.48, -2.05],
  'top-iso': [0.01, 2.85, 1.35],
};

const LABEL_EDGE_SHORT: Record<LabelEdge, string> = {
  front: 'FRONT (y=0)',
  back: 'BACK',
  left: 'LEFT (x=0)',
  right: 'RIGHT',
};

function createFloorDecalTexture(
  palletWidth: number,
  palletLength: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.fillRect(102, 86, 308, 340);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.strokeRect(102, 86, 308, 340);

    ctx.font = 'bold 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#0f172a';
    ctx.fillText(`▲ FRONT (${palletWidth.toFixed(2)}m)`, 256, 462);

    ctx.fillStyle = '#475569';
    ctx.fillText('BACK', 256, 46);

    ctx.save();
    ctx.translate(48, 256);
    ctx.rotate(-Math.PI * 0.5);
    ctx.fillStyle = '#334155';
    ctx.fillText(`LEFT (${palletLength.toFixed(2)}m)`, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(464, 256);
    ctx.rotate(Math.PI * 0.5);
    ctx.fillStyle = '#475569';
    ctx.fillText('RIGHT', 0, 0);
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
    ctx.font = 'bold 23px "JetBrains Mono", monospace';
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

const Pallet3DSvgFallback: React.FC<{
  pallet: PalletPlan;
  settings: PalletSettings;
  visibleLayers: number;
  exploded: boolean;
}> = ({ pallet, settings, visibleLayers, exploded }) => {
  const w = 520;
  const h = 380;
  const scale = 175;
  const ox = w * 0.5;
  const oy = h * 0.78;
  const cosY = Math.cos((35 * Math.PI) / 180);
  const sinY = Math.sin((35 * Math.PI) / 180);
  const cosP = Math.cos((26 * Math.PI) / 180);
  const sinP = Math.sin((26 * Math.PI) / 180);
  const baseH = getEffectiveBaseHeight(settings);

  const proj = (x: number, y: number, z: number) => {
    const dx = x - settings.palletWidth * 0.5;
    const dy = y - settings.palletLength * 0.5;
    const rx = dx * cosY - dy * sinY;
    const ry = dx * sinY + dy * cosY;
    return `${(ox + rx * scale).toFixed(1)},${(oy - z * cosP * scale - ry * sinP * scale).toFixed(1)}`;
  };

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full bg-slate-50">
      {settings.usePalletBase && (
        <polygon
          points={[
            proj(0, 0, baseH),
            proj(settings.palletWidth, 0, baseH),
            proj(settings.palletWidth, settings.palletLength, baseH),
            proj(0, settings.palletLength, baseH),
          ].join(' ')}
          fill="#c48f52"
          stroke="#784f26"
        />
      )}
      {pallet.layers.slice(0, visibleLayers).map((layer, idx) => {
        const zOff = baseH + (exploded ? (idx + 1) * EXPLODE_GAP : 0);
        return layer.boxes.map((box) => {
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
                fill={box.color}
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
                fill={box.color}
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

export const Pallet3DView: React.FC<Pallet3DViewProps> = React.memo(({
  pallet,
  settings: rawSettings,
  highlightedLayerIndex = null,
  selectedBoxId = null,
  onSelectBox,
  compact = false,
  lang,
  darkMode = false,
  interactiveMode = false,
  activeLayerZ = 0,
  onDropNewBox,
  onMoveBox,
  onChangeBoxLayer,
  onRotateBox,
  onDeleteBox,
  onBeginBoxDrag,
  onEndBoxDrag,
}) => {
  const settings = useMemo(
    () => getEffectiveSettingsForPlan(pallet, rawSettings),
    [pallet, rawSettings],
  );
  const t = useMemo(() => createT(lang), [lang]);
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

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const contentRootRef = useRef<THREE.Group | null>(null);
  const selectOutlineRootRef = useRef<THREE.Group | null>(null);
  const boxLookupRef = useRef<Map<string, PlacedBox>>(new Map());
  const boxCenterLookupRef = useRef<
    Map<string, { box: PlacedBox; center: { x: number; y: number; z: number } }>
  >(new Map());
  const textureFactoryRef = useRef<BoxTextureFactory | null>(null);
  const spriteDisposersRef = useRef<Array<() => void>>([]);
  const onSelectBoxRef = useRef(onSelectBox);
  onSelectBoxRef.current = onSelectBox;
  const activeSelectedIdRef = useRef(activeSelectedId);
  activeSelectedIdRef.current = activeSelectedId;
  const interactiveModeRef = useRef(interactiveMode);
  interactiveModeRef.current = interactiveMode;
  const activeLayerZRef = useRef(activeLayerZ);
  activeLayerZRef.current = activeLayerZ;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onMoveBoxRef = useRef(onMoveBox);
  onMoveBoxRef.current = onMoveBox;
  const onBeginBoxDragRef = useRef(onBeginBoxDrag);
  onBeginBoxDragRef.current = onBeginBoxDrag;
  const onEndBoxDragRef = useRef(onEndBoxDrag);
  onEndBoxDragRef.current = onEndBoxDrag;
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  const applyCameraPreset = useCallback(
    (preset: PalletCameraPreset) => {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      const pos = PALLET_CAMERAS[preset];
      const targetY = exploded
        ? 0.65 + pallet.layers.length * EXPLODE_GAP * 0.35
        : settings.palletMaxTotalHeight * 0.5;
      cam.position.set(pos[0], pos[1] + (exploded ? 0.35 : 0), pos[2]);
      ctrl.target.set(0, targetY, 0);
      ctrl.update();
      setActivePreset(preset);
    },
    [exploded, pallet.layers.length, settings.palletMaxTotalHeight],
  );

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
    rendererRef.current = renderer;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkMode ? '#0f172a' : '#f1f5f9');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
    const startPos = PALLET_CAMERAS['front-right'];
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

    const floorGeo = new THREE.PlaneGeometry(8, 8);
    const floorMat = new THREE.MeshStandardMaterial({
      color: darkMode ? '#1e293b' : '#e2e8f0',
      roughness: 0.95,
    });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const contentRoot = new THREE.Group();
    scene.add(contentRoot);
    contentRootRef.current = contentRoot;

    const selectOutlineRoot = new THREE.Group();
    scene.add(selectOutlineRoot);
    selectOutlineRootRef.current = selectOutlineRoot;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitVec = new THREE.Vector3();
    let downX = 0;
    let downY = 0;
    let draggingBox: { id: string; layerZ: number; dx: number; dy: number } | null = null;

    const raycastPlaneAtY = (
      clientX: number,
      clientY: number,
      planeY: number,
    ): { mx: number; my: number } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointer.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      dragPlane.constant = -planeY;
      if (!raycaster.ray.intersectPlane(dragPlane, hitVec)) return null;
      const curS = settingsRef.current;
      const mx = Math.round((hitVec.x + curS.palletWidth * 0.5) * 100) / 100;
      const my = Math.round((curS.palletLength * 0.5 - hitVec.z) * 100) / 100;
      return { mx, my };
    };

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
      if (interactiveModeRef.current && e.button === 0) {
        const box = pickBoxFromEvent(e);
        if (box) {
          const curBaseH = getEffectiveBaseHeight(settingsRef.current);
          const hit = raycastPlaneAtY(e.clientX, e.clientY, curBaseH + box.z);
          if (hit) {
            controls.enabled = false;
            onBeginBoxDragRef.current?.();
            draggingBox = {
              id: box.id,
              layerZ: box.z,
              dx: hit.mx - box.x,
              dy: hit.my - box.y,
            };
            setInternalSelectedId(box.id);
            onSelectBoxRef.current?.(box);
          }
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (draggingBox) {
        const finishedId = draggingBox.id;
        draggingBox = null;
        controls.enabled = true;
        onEndBoxDragRef.current?.(finishedId);
        return;
      }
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
      if (draggingBox) {
        const curBaseH = getEffectiveBaseHeight(settingsRef.current);
        const hit = raycastPlaneAtY(e.clientX, e.clientY, curBaseH + draggingBox.layerZ);
        if (hit) {
          const curS = settingsRef.current;
          const nx = Math.round(Math.max(-0.3, Math.min(curS.palletWidth + 0.3, hit.mx - draggingBox.dx)) * 100) / 100;
          const ny = Math.round(Math.max(-0.3, Math.min(curS.palletLength + 0.3, hit.my - draggingBox.dy)) * 100) / 100;
          onMoveBoxRef.current?.(draggingBox.id, nx, ny);
        }
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      const box = pickBoxFromEvent(e);
      renderer.domElement.style.cursor = box ? (interactiveModeRef.current ? 'move' : 'pointer') : 'grab';
      setHoveredBox((cur) => (cur?.id === box?.id ? cur : box));
    };

    const handlePointerLeave = () => {
      if (draggingBox) {
        draggingBox = null;
        controls.enabled = true;
      }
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
      if (selectOutlineRootRef.current) {
        disposeObjectGeometries(selectOutlineRootRef.current);
      }
      selectOutlineRootRef.current = null;
      spriteDisposersRef.current.forEach((fn) => fn());
      spriteDisposersRef.current = [];
      textureFactoryRef.current?.dispose();
      textureFactoryRef.current = null;
      floorGeo.dispose();
      floorMat.dispose();
      floorMatRef.current = null;
      sceneRef.current = null;
      rendererRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(
        darkMode ? '#0f172a' : '#f1f5f9',
      );
    }
    if (floorMatRef.current) {
      floorMatRef.current.color.set(darkMode ? '#1e293b' : '#e2e8f0');
    }
  }, [darkMode]);

  useEffect(() => {
    const root = contentRootRef.current;
    if (!root || webglError) return;

    disposeObjectGeometries(root);
    root.clear();
    boxLookupRef.current.clear();
    boxCenterLookupRef.current.clear();
    spriteDisposersRef.current.forEach((fn) => fn());
    spriteDisposersRef.current = [];

    if (!textureFactoryRef.current) {
      textureFactoryRef.current = new BoxTextureFactory();
    }
    const factory = textureFactoryRef.current;
    const disposableMats: THREE.Material[] = [];
    const disposableTextures: THREE.Texture[] = [];

    const baseH = getEffectiveBaseHeight(settings);

    // Directional floor decal sized to palletWidth x palletLength
    const decalTex = createFloorDecalTexture(
      settings.palletWidth,
      settings.palletLength,
    );
    disposableTextures.push(decalTex);
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      depthWrite: false,
    });
    disposableMats.push(decalMat);
    const decalMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(
        settings.palletWidth * 1.65,
        settings.palletLength * 1.55,
      ),
      decalMat,
    );
    decalMesh.rotation.x = -Math.PI * 0.5;
    decalMesh.position.y = 0.003;
    root.add(decalMesh);

    // 1. Pallet base ONLY if settings.usePalletBase === true
    if (settings.usePalletBase) {
      root.add(factory.createPalletBaseMesh(settings));
    }

    // 2. Max-envelope wireframe + height ticks
    if (!exploded) {
      const envGeo = new THREE.BoxGeometry(
        settings.palletWidth,
        settings.palletMaxTotalHeight,
        settings.palletLength,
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
      envLines.position.set(0, settings.palletMaxTotalHeight * 0.5, 0);
      root.add(envLines);

      const poleX = -settings.palletWidth * 0.5 - 0.14;
      const poleZ = settings.palletLength * 0.5;
      const poleGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(poleX, 0, poleZ),
        new THREE.Vector3(poleX, settings.palletMaxTotalHeight, poleZ),
      ]);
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

      if (settings.usePalletBase && baseH > 0) {
        addTickSprite(
          baseH,
          `${baseH.toFixed(2)}m Base`,
          '#fef3c7',
          '#92400e',
          '#d97706',
        );
      }
      addTickSprite(
        settings.palletMaxTotalHeight,
        `${settings.palletMaxTotalHeight.toFixed(2)}m MAX`,
        '#fef2f2',
        '#b91c1c',
        '#dc2626',
      );
      if (
        Math.abs(pallet.totalHeightWithBase - settings.palletMaxTotalHeight) >
        0.11
      ) {
        addTickSprite(
          pallet.totalHeightWithBase,
          `${pallet.totalHeightWithBase.toFixed(2)}m`,
          '#eff6ff',
          '#1d4ed8',
          '#2563eb',
        );
      }
    }

    // 3. Render layers
    const shownLayers = pallet.layers.slice(0, visibleLayers);
    const selectOutlineMat = new THREE.LineBasicMaterial({ color: '#1d4ed8' });
    disposableMats.push(selectOutlineMat);

    shownLayers.forEach((layer, idx) => {
      const extraZ = exploded ? (idx + 1) * EXPLODE_GAP : 0;
      const isDimmed =
        highlightedLayerIndex !== null &&
        layer.layerIndex !== highlightedLayerIndex;

      if (exploded) {
        const tagY = baseH + extraZ + layer.zStart + layer.height * 0.5;
        const { sprite, dispose } = createTextSprite(
          `L${layer.layerIndex + 1} ${layer.boxType.slice(0, 8)}`,
          '#ffffff',
          '#0f172a',
          '#64748b',
        );
        sprite.position.set(-settings.palletWidth * 0.5 - 0.34, tagY, 0);
        root.add(sprite);
        spriteDisposersRef.current.push(dispose);
      }

      for (const box of layer.boxes) {
        boxLookupRef.current.set(box.id, box);
        const mesh = factory.createPlacedLoadModel(box, isDimmed);
        const center = placedBoxToThreeCenter(box, settings, extraZ);
        boxCenterLookupRef.current.set(box.id, { box, center });
        mesh.position.set(center.x, center.y, center.z);
        mesh.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return;
          part.castShadow = !isDimmed;
          part.receiveShadow = true;
          part.userData = { boxId: box.id };
        });
        root.add(mesh);

        if (box.isOverflow) {
          const warnGeo = new THREE.BoxGeometry(
            box.width + 0.008,
            box.height + 0.008,
            box.length + 0.008,
          );
          const warnMat = new THREE.MeshBasicMaterial({
            color: '#ef4444',
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
          });
          disposableMats.push(warnMat);
          const warnMesh = new THREE.Mesh(warnGeo, warnMat);
          warnMesh.position.set(center.x, center.y, center.z);
          root.add(warnMesh);

          const warnEdges = new THREE.EdgesGeometry(warnGeo);
          const warnEdgeMat = new THREE.LineBasicMaterial({ color: '#dc2626' });
          disposableMats.push(warnEdgeMat);
          const warnOutline = new THREE.LineSegments(warnEdges, warnEdgeMat);
          warnOutline.position.set(center.x, center.y, center.z);
          root.add(warnOutline);
        }
      }
    });

    return () => {
      disposableMats.forEach((m) => m.dispose());
      disposableTextures.forEach((tx) => tx.dispose());
    };
  }, [
    pallet,
    settings,
    exploded,
    visibleLayers,
    highlightedLayerIndex,
    webglError,
  ]);

  // Lightweight selection outline update (instant 0ms click response without rebuilding 3D scene)
  useEffect(() => {
    const outlineRoot = selectOutlineRootRef.current;
    if (!outlineRoot || webglError) return;
    disposeObjectGeometries(outlineRoot);
    outlineRoot.clear();
    if (!activeSelectedId) return;
    const entry = boxCenterLookupRef.current.get(activeSelectedId);
    if (!entry) return;
    const { box, center } = entry;
    const edges = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(
        box.width + 0.014,
        box.height + 0.014,
        box.length + 0.014,
      ),
    );
    const mat = new THREE.LineBasicMaterial({ color: '#2563eb' });
    const outline = new THREE.LineSegments(edges, mat);
    outline.position.set(center.x, center.y, center.z);
    outlineRoot.add(outline);
    return () => {
      mat.dispose();
    };
  }, [activeSelectedId, pallet, exploded, visibleLayers, settings, webglError]);

  const maxLayers = Math.max(1, pallet.layers.length);
  const netMax = getNetStackableHeight(settings);

  return (
    <div className="panel-card flex h-full flex-col overflow-hidden"
      role="region"
      aria-label={`3D · ${settings.palletWidth.toFixed(2)} × ${settings.palletLength.toFixed(2)} × ${settings.palletMaxTotalHeight.toFixed(2)} m`}>
      <div className="panel-header flex-wrap gap-2">
        <div className="flex items-center gap-1.5">
          <Box className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            3D
          </span>
          {pallet.layers.some((layer) => layer.unevenSupport) && (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {lang === 'th' ? 'รองรับต่างระดับ' : 'Uneven support'} · {pallet.layers.filter((layer) =>
                layer.unevenSupport).map((layer) => layer.layerIndex + 1).join(', ')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {!webglError && (
            <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 rounded-lg">
              <Camera className="mx-1 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              {(
                [
                  ['front-right', lang === 'th' ? 'หน้าขวา' : 'Front right'],
                  ['front-left', lang === 'th' ? 'หน้าซ้าย' : 'Front left'],
                  ['back-right', lang === 'th' ? 'หลังขวา' : 'Back right'],
                  ['top-iso', t('camTop')],
                ] as Array<[PalletCameraPreset, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyCameraPreset(key)}
                  aria-pressed={activePreset === key}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md cursor-pointer ${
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
                onClick={() => applyCameraPreset('front-right')}
                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-md cursor-pointer"
                title={t('resetView')}
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setExploded((v) => !v)}
            className={exploded ? 'btn-primary py-1' : 'btn-flat py-1'}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{t('explodeLayers')}</span>
          </button>
        </div>
      </div>

      {/* Layer Reveal Slider */}
      <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-1.5 text-xs">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
          {t('simpleLayer')}:
        </span>
        <input
          type="range"
          min={1}
          max={maxLayers}
          value={Math.min(visibleLayers, maxLayers)}
          onChange={(e) => setVisibleLayers(Number(e.target.value))}
          disabled={pallet.layers.length <= 1}
          aria-label={t('simpleLayer')}
          className="h-1.5 flex-1 cursor-pointer accent-teal-600 disabled:opacity-40"
        />
        <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
          {Math.min(visibleLayers, maxLayers)}/{maxLayers}
        </span>
      </div>

      {/* 3D Canvas */}
      <div
        className={`relative flex-1 w-full bg-slate-100 dark:bg-slate-900 select-none ${
          interactiveMode ? 'min-h-0 overflow-hidden' : compact ? 'min-h-[380px]' : 'min-h-[460px]'
        }`}
      >
        {webglError ? (
          <Pallet3DSvgFallback
            pallet={pallet}
            settings={settings}
            visibleLayers={visibleLayers}
            exploded={exploded}
          />
        ) : (
          <div
            ref={mountRef}
            className="absolute inset-0 h-full w-full"
            onDragOver={(e) => {
              if (!interactiveMode) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(e) => {
              if (!interactiveMode || !onDropNewBox) return;
              e.preventDefault();
              const raw =
                e.dataTransfer.getData('application/json') ||
                e.dataTransfer.getData('text/plain');
              if (!raw) return;
              let boxNo = raw;
              let rotated = false;
              try {
                const parsed = JSON.parse(raw) as { boxNo?: string; rotated?: boolean };
                if (parsed.boxNo) {
                  boxNo = parsed.boxNo;
                  rotated = Boolean(parsed.rotated);
                }
              } catch {
                // plain text boxNo
              }
              const cam = cameraRef.current;
              const dom = rendererRef.current?.domElement;
              if (!cam || !dom) {
                onDropNewBox(boxNo, settings.palletWidth * 0.5, settings.palletLength * 0.5, rotated);
                return;
              }
              const rect = dom.getBoundingClientRect();
              const ndc = new THREE.Vector2(
                ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
                -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
              );
              const rc = new THREE.Raycaster();
              rc.setFromCamera(ndc, cam);
              const planeY = getEffectiveBaseHeight(settings) + activeLayerZ;
              const dropPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
              const hitPt = new THREE.Vector3();
              if (rc.ray.intersectPlane(dropPlane, hitPt)) {
                const mx = Math.round((hitPt.x + settings.palletWidth * 0.5) * 100) / 100;
                const my = Math.round((settings.palletLength * 0.5 - hitPt.z) * 100) / 100;
                onDropNewBox(boxNo, mx, my, rotated);
              } else {
                onDropNewBox(boxNo, settings.palletWidth * 0.5, settings.palletLength * 0.5, rotated);
              }
            }}
          />
        )}

        {/* Compact Hover/Click Box Tooltip (only when NOT in interactiveMode so it never blocks the 3D model) */}
        {!interactiveMode && activeBox && (
          <div className="absolute right-2.5 top-2.5 z-10 w-60 max-w-[calc(100%-1.25rem)] max-h-[calc(100%-1.25rem)] overflow-y-auto overscroll-contain [overflow-wrap:anywhere] border border-teal-200 dark:border-teal-700 bg-white/95 dark:bg-slate-800/95 p-2.5 shadow-sm rounded-xl">
            <div className="flex items-start justify-between gap-1.5">
              <div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900/20"
                    style={{ backgroundColor: activeBox.color }}
                  />
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    {activeBox.fgCode}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                  {activeBox.partName}
                </p>
              </div>
              {activeBox.movedFromBinTime && (
                <span className="inline-flex max-w-full flex-wrap items-center gap-0.5 border border-amber-400 bg-amber-50 dark:bg-amber-950 px-1 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 rounded-md">
                  <ArrowRightLeft className="h-2.5 w-2.5" />
                  {activeBox.movedFromBinTime}
                </span>
              )}
            </div>

            <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-slate-200 dark:border-slate-700 pt-1.5 text-[11px]">
              <div>
                <span className="text-slate-400">Box:</span>
                <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {activeBox.boxNo} ({activeBox.boxType})
                </div>
              </div>
              <div>
                <span className="text-slate-400">{t('supplier')}:</span>
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {activeBox.supplier}
                </div>
              </div>
              <div className="col-span-2 flex items-center justify-between bg-slate-50 dark:bg-slate-900/70 px-1.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md">
                <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
                  <Tag className="h-3 w-3 text-teal-600 dark:text-teal-400" />
                  <strong>{LABEL_EDGE_SHORT[activeBox.labelEdge]}</strong>
                </span>
                {activeBox.noPalletStack && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                    <Lock className="h-2.5 w-2.5" />
                    {t('noStackBadge')}
                  </span>
                )}
              </div>

              {interactiveMode && (
                <div className="col-span-2 mt-1 flex flex-wrap items-center gap-1 border-t border-slate-200 pt-1.5 dark:border-slate-700">
                  {onChangeBoxLayer && (
                    <>
                      <button
                        type="button"
                        onClick={() => onChangeBoxLayer(activeBox.id, 1)}
                        className="inline-flex flex-1 items-center justify-center gap-0.5 rounded bg-teal-50 px-1.5 py-1 text-[10.5px] font-bold text-teal-700 hover:bg-teal-100 dark:bg-teal-950/70 dark:text-teal-300"
                        title={lang === 'th' ? 'ยกขึ้นชั้นบน (Layer +1)' : 'Move Up 1 Layer'}
                      >
                        <ArrowUp className="h-3 w-3" />
                        <span>{lang === 'th' ? 'ขึ้นชั้นบน' : 'Layer +1'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeBoxLayer(activeBox.id, -1)}
                        className="inline-flex flex-1 items-center justify-center gap-0.5 rounded bg-slate-100 px-1.5 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200"
                        title={lang === 'th' ? 'ย้ายลงชั้นล่าง (Layer -1)' : 'Move Down 1 Layer'}
                      >
                        <ArrowDown className="h-3 w-3" />
                        <span>{lang === 'th' ? 'ลงชั้นล่าง' : 'Layer -1'}</span>
                      </button>
                    </>
                  )}
                  {onRotateBox && (
                    <button
                      type="button"
                      onClick={() => onRotateBox(activeBox.id)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      title={lang === 'th' ? 'หมุน 90°' : 'Rotate 90°'}
                    >
                      <RotateCw className="h-3 w-3" />
                    </button>
                  )}
                  {onDeleteBox && (
                    <button
                      type="button"
                      onClick={() => onDeleteBox(activeBox.id)}
                      className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[10.5px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                      title={lang === 'th' ? 'ลบกล่อง' : 'Delete Box'}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Non-overlapping Interactive Controls Bar below 3D Canvas */}
      {interactiveMode && (
        <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-3 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
          {activeBox ? (
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900/20"
                  style={{ backgroundColor: activeBox.color }}
                />
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {activeBox.boxNo}
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {LABEL_EDGE_SHORT[activeBox.labelEdge]}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {onChangeBoxLayer && (
                  <>
                    <button
                      type="button"
                      onClick={() => onChangeBoxLayer(activeBox.id, 1)}
                      className="inline-flex items-center gap-0.5 rounded bg-teal-50 px-2 py-1 text-[10.5px] font-bold text-teal-700 hover:bg-teal-100 dark:bg-teal-950/70 dark:text-teal-300"
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span>{lang === 'th' ? 'ชั้นบน' : 'Layer +1'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeBoxLayer(activeBox.id, -1)}
                      className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <ArrowDown className="h-3 w-3" />
                      <span>{lang === 'th' ? 'ชั้นล่าง' : 'Layer -1'}</span>
                    </button>
                  </>
                )}
                {onRotateBox && (
                  <button
                    type="button"
                    onClick={() => onRotateBox(activeBox.id)}
                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    title={lang === 'th' ? 'หมุน 90°' : 'Rotate 90°'}
                  >
                    <RotateCw className="h-3 w-3" />
                  </button>
                )}
                {onDeleteBox && (
                  <button
                    type="button"
                    onClick={() => onDeleteBox(activeBox.id)}
                    className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[10.5px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                    title={lang === 'th' ? 'ลบกล่อง' : 'Delete Box'}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </>
          ) : (
            <span className="text-slate-400 dark:text-slate-500">
              {lang === 'th'
                ? 'คลิกหรือลากกล่องใน 3D เพื่อปรับตำแหน่ง / ย้ายชั้น / หมุน 90°'
                : 'Click or drag any box in 3D to move / lift layer / rotate 90°'}
            </span>
          )}
        </div>
      )}

      {/* Compact Footer */}
      <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
        <span>
          {t('simpleHeight')}: <strong>{pallet.usedHeight.toFixed(2)}m</strong>{' '}
          / {netMax.toFixed(2)}m
        </span>
        <span>
          {pallet.totalHeightWithBase.toFixed(2)}m /{' '}
          {settings.palletMaxTotalHeight.toFixed(2)}m
        </span>
      </div>
    </div>
  );
});
