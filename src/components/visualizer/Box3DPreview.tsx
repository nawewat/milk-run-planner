import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Lock, Pause, Play, RotateCcw } from 'lucide-react';
import { isRackType } from '../../types/rack';
import { rackColors, rackFrame } from './rackModel';
import type { LabelEdge } from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
} from './textureFactory';

export interface Box3DPreviewProps {
  color: string;
  rimColor?: string;
  baseColor?: string;
  tagSide?: LabelEdge;
  boxNo: string;
  boxType: string;
  width: number;
  length: number;
  height: number;
  noPalletStack?: boolean;
  heightClassName?: string;
  darkMode?: boolean;
  compactModelOnly?: boolean;
}

type PreviewBox = Pick<Box3DPreviewProps,
  'color' | 'rimColor' | 'baseColor' | 'tagSide' | 'boxNo' | 'boxType' | 'noPalletStack' | 'width' | 'length' | 'height'>;

function previewBoxDimensions({ width, length, height }: PreviewBox) {
  return {
    width: Math.max(0.08, Math.min(2.5, Number.isFinite(width) ? width : 0.5)),
    length: Math.max(0.08, Math.min(2.5, Number.isFinite(length) ? length : 0.4)),
    height: Math.max(0.05, Math.min(2.5, Number.isFinite(height) ? height : 0.3)),
  };
}

function makePreviewBox(factory: BoxTextureFactory, box: PreviewBox) {
  const dims = previewBoxDimensions(box);
  const mesh = factory.createLoadModel({
    ...dims,
    color: box.color || '#3f434a',
    rimColor: box.rimColor,
    baseColor: box.baseColor,
    boxNo: box.boxNo || 'BOX',
    boxType: box.boxType || 'Custom',
    fgCode: box.boxType || 'PREVIEW',
    noPalletStack: box.noPalletStack ?? false,
    labelEdge: box.tagSide ?? 'front',
  });
  mesh.position.y = dims.height * 0.5;
  mesh.traverse(part => {
    if (part instanceof THREE.Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
  return mesh;
}

let thumbnailRenderer: THREE.WebGLRenderer | null | undefined;
const THUMBNAIL_SIZE = 96;

/** A fixed three-quarter view of the Box Master mesh, with one shared WebGL context. */
export function FixedBoxThumbnail({ box }: { box: PreviewBox }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const surface = ref.current;
    const context = surface?.getContext('2d');
    if (!surface || !context) return;
    if (thumbnailRenderer === undefined) {
      try {
        thumbnailRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        thumbnailRenderer.setSize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, false);
        thumbnailRenderer.outputColorSpace = THREE.SRGBColorSpace;
      } catch {
        thumbnailRenderer = null;
      }
    }
    const { width, length, height } = previewBoxDimensions(box);
    if (!thumbnailRenderer) {
      drawIsometricBoxOnCanvas(surface, { ...box, width, length, height }, THUMBNAIL_SIZE, THUMBNAIL_SIZE);
      return;
    }

    const factory = new BoxTextureFactory();
    const mesh = makePreviewBox(factory, box);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
    camera.position.set(1.45, height * 0.5 + 1.25, 2.35);
    camera.lookAt(0, height * 0.5, 0);
    camera.updateMatrixWorld();

    // Fit all projected corners, including the depth that was hidden in the front view.
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const extentAlong = (axis: THREE.Vector3) =>
      Math.abs(axis.x) * width + Math.abs(axis.y) * height + Math.abs(axis.z) * length;
    const half = Math.max(extentAlong(right), extentAlong(up)) * 0.56;
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.updateProjectionMatrix();

    const key = new THREE.DirectionalLight('#ffffff', 1.2);
    key.position.set(1.8, 3, 2.4);
    scene.add(mesh, new THREE.HemisphereLight('#ffffff', '#cbd5e1', 0.98), key);
    thumbnailRenderer.render(scene, camera);
    context.clearRect(0, 0, THUMBNAIL_SIZE, THUMBNAIL_SIZE);
    context.drawImage(thumbnailRenderer.domElement, 0, 0);
    disposeObjectGeometries(mesh);
    factory.dispose();
  }, [box]);

  return <canvas ref={ref} width={THUMBNAIL_SIZE} height={THUMBNAIL_SIZE} className="pointer-events-none h-9 w-9 shrink-0" aria-hidden="true" />;
}

/**
 * Draw a crisp 3D isometric box (transparent background) onto a Canvas.
 * Used both for compactModelOnly cards (zero WebGL context limit) and
 * as the transparent box-only drag ghost image via setDragImage().
 */
export function drawIsometricBoxOnCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    width: number;
    length: number;
    height: number;
    color: string;
    rimColor?: string;
    baseColor?: string;
    boxNo: string;
    boxType: string;
  },
  cssW = 140,
  cssH = 100,
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const bw = Math.max(0.1, opts.width);
  const bl = Math.max(0.1, opts.length);
  const bh = Math.max(0.08, opts.height);

  const cos30 = 0.8660254;
  const sin30 = 0.5;
  // Raw projected bounding box in unit meters
  const projW = (bw + bl) * cos30;
  const projH = (bw + bl) * sin30 + bh;
  const scale = Math.min((cssW - 18) / projW, (cssH - 14) / projH);

  // Top-most back vertex at (cx, topY)
  const totalPxH = projH * scale;
  const topY = (cssH - totalPxH) * 0.5;
  const cx = cssW * 0.5 + ((bl - bw) * cos30 * scale) * 0.5;

  const p = (x: number, y: number, z: number): [number, number] => {
    const sx = cx + (x - y) * cos30 * scale;
    const sy = topY + (x + y) * sin30 * scale + (bh - z) * scale;
    return [sx, sy];
  };

  const shade = (hex: string, factor: number): string => {
    const c = new THREE.Color(hex || '#3f434a');
    c.multiplyScalar(factor);
    return `#${c.getHexString()}`;
  };

  const baseFill = opts.color || '#3f434a';
  const topFill = opts.rimColor || shade(baseFill, 1.15);
  const leftFill = shade(baseFill, 0.92);
  const rightFill = shade(baseFill, 0.72);
  const rimStroke = shade(baseFill, 0.45);

  const drawPoly = (pts: Array<[number, number]>, fill: string, stroke: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };

  if (isRackType(opts.boxType)) {
    const { frame, base: footColor } = rackColors(opts.rimColor, opts.baseColor);
    const rail = (a: [number, number], b: [number, number], color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.3, Math.min(bw, bl, bh) * 0.07 * scale);
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.stroke();
    };
    const { base, core, wheels, casterForks, deckHeight, hookRail, tube } = rackFrame(bw, bl, bh);
    const railHeights = [deckHeight + tube / 2, bh / 2 + hookRail, bh - tube / 2];
    const drawPart = (part: { width: number; height: number; length: number; x: number; y: number; z: number }, color: string) => {
      const x0 = bw / 2 + part.x - part.width / 2;
      const x1 = x0 + part.width;
      const y0 = bl / 2 + part.z - part.length / 2;
      const y1 = y0 + part.length;
      const bottom = bh / 2 + part.y - part.height / 2;
      const top = bottom + part.height;
      drawPoly([p(x0, y0, top), p(x1, y0, top), p(x1, y1, top), p(x0, y1, top)], color, rimStroke);
      drawPoly([p(x0, y1, top), p(x1, y1, top), p(x1, y1, bottom), p(x0, y1, bottom)], color, rimStroke);
      drawPoly([p(x1, y0, top), p(x1, y1, top), p(x1, y1, bottom), p(x1, y0, bottom)], shade(color, 0.75), rimStroke);
    };
    // Back casters first, then the skid and pocket linings, then the front casters.
    const wheelParts = wheels.map((wheel) => ({ width: wheel.width, height: wheel.radius * 2, length: wheel.radius * 2, x: wheel.x, y: wheel.y, z: wheel.z }));
    const behind = (part: { x: number; z: number }) => part.z < 0 || part.x < 0;
    for (const part of casterForks.filter(behind)) drawPart(part, frame);
    for (const part of wheelParts.filter(behind)) drawPart(part, '#16181b');
    for (const part of core) drawPart(part, '#1d1f22');
    for (const part of base) drawPart(part, footColor);
    for (const part of casterForks.filter((part) => !behind(part))) drawPart(part, frame);
    for (const part of wheelParts.filter((part) => !behind(part))) drawPart(part, '#16181b');
    const filmTop = bh / 2 + hookRail;
    drawPoly([p(0, bl, filmTop), p(bw, bl, filmTop), p(bw, bl, deckHeight), p(0, bl, deckHeight)], '#5f6a73', '#3f4a52');
    drawPoly([p(bw, 0, filmTop), p(bw, bl, filmTop), p(bw, bl, deckHeight), p(bw, 0, deckHeight)], '#4b565f', '#3f4a52');
    for (const z of railHeights) {
      rail(p(0, bl, z), p(bw, bl, z), frame);
      rail(p(bw, bl, z), p(bw, 0, z), frame);
    }
    // Middle post on the long side
    if (bw >= bl) rail(p(bw / 2, bl, deckHeight), p(bw / 2, bl, filmTop), frame);
    else rail(p(bw, bl / 2, deckHeight), p(bw, bl / 2, filmTop), frame);
    for (const [x, y] of [[0, bl], [bw, bl], [bw, 0]]) {
      rail(p(x, y, deckHeight), p(x, y, bh), frame);
    }
    return;
  }

  // Top face (z = bh)
  drawPoly(
    [p(0, 0, bh), p(bw, 0, bh), p(bw, bl, bh), p(0, bl, bh)],
    topFill,
    rimStroke,
  );
  // Left/Front-left face (y = bl -> facing viewer-left)
  drawPoly(
    [p(0, bl, bh), p(bw, bl, bh), p(bw, bl, 0), p(0, bl, 0)],
    leftFill,
    rimStroke,
  );
  // Right/Front-right face (x = bw -> facing viewer-right)
  drawPoly(
    [p(bw, 0, bh), p(bw, bl, bh), p(bw, bl, 0), p(bw, 0, 0)],
    rightFill,
    rimStroke,
  );

  // Subtle rim band near top edge
  if (opts.rimColor) {
    const rimZ = bh * 0.84;
    drawPoly(
      [p(0, bl, bh), p(bw, bl, bh), p(bw, bl, rimZ), p(0, bl, rimZ)],
      opts.rimColor,
      rimStroke,
    );
    drawPoly(
      [p(bw, 0, bh), p(bw, bl, bh), p(bw, bl, rimZ), p(bw, 0, rimZ)],
      shade(opts.rimColor, 0.85),
      rimStroke,
    );
  }

  // White barcode label on front-left face
  const l0 = p(bw * 0.22, bl, bh * 0.62);
  const l1 = p(bw * 0.78, bl, bh * 0.62);
  const l2 = p(bw * 0.78, bl, bh * 0.22);
  const l3 = p(bw * 0.22, bl, bh * 0.22);
  drawPoly([l0, l1, l2, l3], '#ffffff', 'rgba(15,23,42,0.5)');
}

function createTurntableMatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);

    ctx.beginPath();
    ctx.arc(256, 256, 224, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.30)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#64748b';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(256, 256, 178, 0, Math.PI * 2);
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#94a3b8';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#4f46e5';
    ctx.font = 'bold 26px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('▲ FRONT / LABEL', 256, 444);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.fillText('BACK', 256, 68);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export const Box3DPreview: React.FC<Box3DPreviewProps> = React.memo(({
  color,
  rimColor,
  baseColor,
  tagSide = 'front',
  boxNo,
  boxType,
  width,
  length,
  height,
  noPalletStack = false,
  heightClassName = 'h-72',
  darkMode = false,
  compactModelOnly = false,
}) => {
  const [webglError, setWebglError] = useState<boolean>(false);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boxGroupRef = useRef<THREE.Group | null>(null);
  const matMeshRef = useRef<THREE.Mesh | null>(null);
  const factoryRef = useRef<BoxTextureFactory | null>(null);
  const autoSpinRef = useRef<boolean>(autoSpin);
  autoSpinRef.current = autoSpin;

  const safeW = Math.max(0.08, Math.min(2.5, Number.isFinite(width) ? width : 0.5));
  const safeL = Math.max(0.08, Math.min(2.5, Number.isFinite(length) ? length : 0.4));
  const safeH = Math.max(0.05, Math.min(2.5, Number.isFinite(height) ? height : 0.3));

  const resetFrontCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (isRackType(boxType)) {
      const halfFov = THREE.MathUtils.degToRad(cam.fov / 2);
      const fitFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * cam.aspect));
      const halfDiagonal = Math.hypot(safeW, safeL, safeH) / 2;
      const distance = (halfDiagonal / Math.sin(fitFov)) * 1.04;
      ctrl.target.set(0, safeH * 0.48, 0);
      ctrl.maxDistance = Math.max(3.8, distance * 1.5);
      cam.position.set(0.42, 0.2, 1).setLength(distance).add(ctrl.target);
      ctrl.update();
      return;
    }
    ctrl.maxDistance = 3.8;
    const refSpan = compactModelOnly
      ? Math.max(0.55, Math.sqrt(safeW * safeW + safeL * safeL + safeH * safeH))
      : Math.max(0.75, Math.max(safeW, safeL, safeH));
    const radius = compactModelOnly ? refSpan * 1.75 : refSpan * 1.85;
    cam.position.set(radius * 0.62, radius * 0.68, radius * 1.15);
    ctrl.target.set(0, safeH * 0.5, 0);
    ctrl.update();
  }, [safeW, safeL, safeH, compactModelOnly, boxType]);

  useEffect(() => {
    if (compactModelOnly) return;
    const container = mountRef.current;
    if (!container || webglError) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: compactModelOnly,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const w = Math.max(120, container.clientWidth);
    const h = Math.max(80, container.clientHeight);
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = compactModelOnly
      ? null
      : new THREE.Color(darkMode ? '#0f172a' : '#f8fafc');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.03, 25);
    camera.position.set(0.65, 0.72, 1.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.35;
    controls.maxDistance = 3.8;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0.16, 0);
    controls.update();
    controlsRef.current = controls;

    const handleControlStart = () => setAutoSpin(false);
    controls.addEventListener('start', handleControlStart);

    const hemi = new THREE.HemisphereLight('#ffffff', '#cbd5e1', 0.98);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 1.2);
    key.position.set(1.8, 3.0, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#bae6fd', 0.5);
    rim.position.set(-2.0, 1.8, -1.8);
    scene.add(rim);

    const floorGeo = new THREE.PlaneGeometry(5, 5);
    const floorMat = new THREE.MeshStandardMaterial({
      color: darkMode ? '#1e293b' : '#f1f5f9',
      roughness: 0.95,
    });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    floor.visible = !compactModelOnly;
    scene.add(floor);

    const matTex = createTurntableMatTexture();
    const matGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const matMaterial = new THREE.MeshBasicMaterial({
      map: matTex,
      transparent: true,
      depthWrite: false,
    });
    const matMesh = new THREE.Mesh(matGeo, matMaterial);
    matMesh.rotation.x = -Math.PI * 0.5;
    matMesh.position.y = 0.002;
    matMesh.visible = !compactModelOnly;
    scene.add(matMesh);
    matMeshRef.current = matMesh;

    const boxGroup = new THREE.Group();
    scene.add(boxGroup);
    boxGroupRef.current = boxGroup;

    const ro = new ResizeObserver(() => {
      const nw = Math.max(120, container.clientWidth);
      const nh = Math.max(80, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let animId = 0;
    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      if (autoSpinRef.current && boxGroupRef.current) {
        boxGroupRef.current.rotation.y += 0.012;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      ro.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      if (boxGroupRef.current) {
        disposeObjectGeometries(boxGroupRef.current);
      }
      factoryRef.current?.dispose();
      factoryRef.current = null;
      floorGeo.dispose();
      floorMat.dispose();
      floorMatRef.current = null;
      sceneRef.current = null;
      matGeo.dispose();
      matMaterial.dispose();
      matTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  // Dynamically switch canvas background/floor on darkMode toggle
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = compactModelOnly
        ? null
        : new THREE.Color(darkMode ? '#0f172a' : '#f8fafc');
    }
    if (floorMatRef.current) {
      floorMatRef.current.color.set(darkMode ? '#1e293b' : '#f1f5f9');
    }
  }, [darkMode, compactModelOnly]);

  useEffect(() => {
    const group = boxGroupRef.current;
    if (!group || webglError) return;

    disposeObjectGeometries(group);
    group.clear();
    group.rotation.y = 0;
    factoryRef.current?.dispose();

    const factory = new BoxTextureFactory();
    factoryRef.current = factory;

    group.add(makePreviewBox(factory, {
      color, rimColor, baseColor, tagSide, boxNo, boxType, noPalletStack,
      width: safeW, length: safeL, height: safeH,
    }));

    const footprintScale = Math.max(1.05, Math.max(safeW, safeL) * 1.35);
    if (matMeshRef.current) {
      matMeshRef.current.scale.set(footprintScale, footprintScale, 1);
    }

    resetFrontCamera();
  }, [
    color,
    rimColor,
    baseColor,
    tagSide,
    boxNo,
    boxType,
    noPalletStack,
    safeW,
    safeL,
    safeH,
    webglError,
    resetFrontCamera,
  ]);

  const isoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!compactModelOnly || !isoCanvasRef.current) return;
    drawIsometricBoxOnCanvas(
      isoCanvasRef.current,
      {
        width: safeW,
        length: safeL,
        height: safeH,
        color,
        rimColor,
        baseColor,
        boxNo,
        boxType,
      },
      160,
      104,
    );
  }, [
    compactModelOnly,
    safeW,
    safeL,
    safeH,
    color,
    rimColor,
    baseColor,
    boxNo,
    boxType,
  ]);

  if (compactModelOnly) {
    return (
      <div className={`relative flex w-full items-center justify-center overflow-hidden rounded-lg ${heightClassName}`}>
        <canvas
          ref={isoCanvasRef}
          className="pointer-events-none h-[104px] w-[160px]"
        />
        <div className="pointer-events-none absolute bottom-1 left-1 rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 shadow-xs dark:bg-slate-800/90 dark:text-slate-200">
          {safeW.toFixed(2)}×{safeL.toFixed(2)}×{safeH.toFixed(2)}m
        </div>
      </div>
    );
  }

  return (
    <div className="panel-card overflow-hidden">
      <div className="panel-header">
        <div className="flex items-center gap-1.5">
          <Box className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
            {boxNo || 'BOX'}
          </span>
          <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
            ({boxType})
          </span>
          {noPalletStack && (
            <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAutoSpin((v) => !v)}
            className={
              autoSpin
                ? 'btn-primary py-0.5 px-2 text-[11px]'
                : 'btn-flat py-0.5 px-2 text-[11px]'
            }
          >
            {autoSpin ? (
              <Pause className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            <span>360°</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoSpin(false);
              if (boxGroupRef.current) {
                boxGroupRef.current.rotation.y = 0;
              }
              resetFrontCamera();
            }}
            className="btn-flat p-1"
            title="Reset"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div
        className={`relative w-full bg-slate-50 dark:bg-slate-900 ${heightClassName}`}
      >
        {webglError ? (
          <div className="flex h-full items-center justify-center p-4">
            <div
              className="flex h-20 w-28 flex-col items-center justify-center border-2 text-white font-bold text-xs rounded-md"
              style={{
                backgroundColor: color,
                borderColor: rimColor || '#0f172a',
              }}
            >
              <span>{boxNo}</span>
              <span className="text-[10px] opacity-90">{boxType}</span>
            </div>
          </div>
        ) : (
          <div
            ref={mountRef}
            className="h-full w-full cursor-grab active:cursor-grabbing"
          />
        )}

        <div className="pointer-events-none absolute bottom-2 left-2 border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200 rounded-md">
          {safeW.toFixed(2)} × {safeL.toFixed(2)} × {safeH.toFixed(2)} m
        </div>
      </div>
    </div>
  );
});
