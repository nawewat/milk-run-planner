import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Lock, Pause, Play, RotateCcw } from 'lucide-react';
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

export const Box3DPreview: React.FC<Box3DPreviewProps> = ({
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

  const safeW = Math.max(0.08, Math.min(1.5, Number.isFinite(width) ? width : 0.5));
  const safeL = Math.max(0.08, Math.min(1.5, Number.isFinite(length) ? length : 0.4));
  const safeH = Math.max(0.05, Math.min(1.5, Number.isFinite(height) ? height : 0.3));

  const resetFrontCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const refSpan = compactModelOnly
      ? Math.max(0.55, Math.sqrt(safeW * safeW + safeL * safeL + safeH * safeH))
      : Math.max(0.75, Math.max(safeW, safeL, safeH));
    const radius = compactModelOnly ? refSpan * 1.75 : refSpan * 1.85;
    cam.position.set(radius * 0.62, radius * 0.68, radius * 1.15);
    ctrl.target.set(0, safeH * 0.5, 0);
    ctrl.update();
  }, [safeW, safeL, safeH, compactModelOnly]);

  useEffect(() => {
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

    const w = Math.max(220, container.clientWidth);
    const h = Math.max(200, container.clientHeight);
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
      const nw = Math.max(220, container.clientWidth);
      const nh = Math.max(200, container.clientHeight);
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

    const geo = new THREE.BoxGeometry(safeW, safeH, safeL);
    const materials = factory.createBoxMaterials({
      color: color || '#3f434a',
      rimColor,
      baseColor,
      boxNo: boxNo || 'BOX',
      boxType: boxType || 'Custom',
      fgCode: boxType || 'PREVIEW',
      noPalletStack,
      labelEdge: tagSide,
      width: safeW,
      length: safeL,
      height: safeH,
    });

    const mesh = new THREE.Mesh(geo, materials);
    mesh.position.set(0, safeH * 0.5, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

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

  if (compactModelOnly) {
    return (
      <div className={`relative w-full overflow-hidden rounded-lg ${heightClassName}`}>
        {webglError ? (
          <div className="flex h-full items-center justify-center p-2">
            <div
              className="flex h-16 w-24 flex-col items-center justify-center rounded-md border-2 text-xs font-bold text-white"
              style={{
                backgroundColor: color,
                borderColor: rimColor || '#0f172a',
              }}
            >
              <span>{boxNo}</span>
            </div>
          </div>
        ) : (
          <div ref={mountRef} className="pointer-events-none h-full w-full" />
        )}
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
          <Box className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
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
};
