import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Pause, Play, RotateCcw } from 'lucide-react';
import type { BoxAppearanceConfig } from '../../types/appearance';
import type { BoxCategory } from '../../types/milkrun';
import {
  BoxTextureFactory,
  disposeObjectGeometries,
} from './textureFactory';

export interface Box3DPreviewProps {
  appearance: BoxAppearanceConfig;
  category: BoxCategory;
  sku?: string;
  width?: number;
  length?: number;
  height?: number;
  heightClassName?: string;
}

function createTurntableMatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);

    // Turntable circular pad
    ctx.beginPath();
    ctx.arc(256, 256, 224, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#94a3b8';
    ctx.stroke();

    // Inner dashed ring
    ctx.beginPath();
    ctx.arc(256, 256, 178, 0, Math.PI * 2);
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();
    ctx.setLineDash([]);

    // Clear FRONT / LABEL directional indicator on +Z side (bottom of plane)
    ctx.fillStyle = '#0f172a';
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
  appearance,
  category,
  sku = 'PREVIEW-SKU',
  width = 0.5,
  length = 0.4,
  height = 0.32,
  heightClassName = 'h-72',
}) => {
  const [webglError, setWebglError] = useState<boolean>(false);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boxGroupRef = useRef<THREE.Group | null>(null);
  const factoryRef = useRef<BoxTextureFactory | null>(null);
  const autoSpinRef = useRef<boolean>(autoSpin);
  autoSpinRef.current = autoSpin;

  const safeW = Math.max(0.15, Math.min(1.1, width));
  const safeL = Math.max(0.15, Math.min(1.2, length));
  const safeH = Math.max(0.12, Math.min(1.1, height));

  const resetFrontCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const radius = Math.max(safeW, safeL, safeH) * 2.15;
    cam.position.set(radius * 0.58, radius * 0.65, radius * 1.15);
    ctrl.target.set(0, safeH * 0.5, 0);
    ctrl.update();
  }, [safeW, safeL, safeH]);

  // Persistent WebGL setup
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
    scene.background = new THREE.Color('#f8fafc');

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.05, 25);
    camera.position.set(0.68, 0.72, 1.28);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.55;
    controls.maxDistance = 3.2;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0.16, 0);
    controls.update();
    controlsRef.current = controls;

    const handleControlStart = () => {
      setAutoSpin(false);
    };
    controls.addEventListener('start', handleControlStart);

    // Bright studio 3-point lighting
    const hemi = new THREE.HemisphereLight('#ffffff', '#cbd5e1', 0.95);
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

    // Turntable floor & FRONT/LABEL mat
    const floorGeo = new THREE.PlaneGeometry(4, 4);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      roughness: 0.95,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const matTex = createTurntableMatTexture();
    const matGeo = new THREE.PlaneGeometry(1.05, 1.05);
    const matMaterial = new THREE.MeshBasicMaterial({
      map: matTex,
      transparent: true,
      depthWrite: false,
    });
    const matMesh = new THREE.Mesh(matGeo, matMaterial);
    matMesh.rotation.x = -Math.PI * 0.5;
    matMesh.position.y = 0.002;
    scene.add(matMesh);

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
      matGeo.dispose();
      matMaterial.dispose();
      matTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  // Rebuild box mesh whenever appearance / dimensions / category / sku change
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
      category,
      sku: sku || category,
      labelEdge: 'front', // +Z face facing camera initially
      appearance,
    });

    const mesh = new THREE.Mesh(geo, materials);
    mesh.position.set(0, safeH * 0.5, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (controlsRef.current) {
      controlsRef.current.target.set(0, safeH * 0.5, 0);
      controlsRef.current.update();
    }
  }, [appearance, category, sku, safeW, safeL, safeH, webglError]);

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Box className="h-4 w-4 text-indigo-600" />
          <span className="text-xs font-bold text-slate-800">
            ตัวอย่างกล่อง 3D สด (Live 3D Preview)
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAutoSpin((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
              autoSpin
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
            title="หมุนรอบตัวอัตโนมัติ"
          >
            {autoSpin ? (
              <Pause className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            <span>{autoSpin ? 'หยุดหมุน' : 'หมุน 360°'}</span>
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
            className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
            title="กลับสู่มุมด้านหน้า (Front/Label)"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3D Canvas / Fallback */}
      <div className={`relative w-full bg-slate-50 ${heightClassName}`}>
        {webglError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
            <div
              className="flex h-24 w-32 flex-col items-center justify-center rounded-lg border-2 shadow-sm text-white font-bold text-xs"
              style={{
                backgroundColor: appearance.primaryColor,
                borderColor: appearance.accentColor,
              }}
            >
              <span>{category}</span>
              <span className="text-[10px] font-mono opacity-90">{sku}</span>
            </div>
            <p className="text-[11px] text-slate-500">
              WebGL ไม่พร้อมใช้งาน — แสดงสีและสไตล์ตัวอย่าง
            </p>
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
        )}

        <div className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-slate-200/90 bg-white/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 backdrop-blur-xs">
          {safeW.toFixed(2)}×{safeL.toFixed(2)}×{safeH.toFixed(2)}m • ลากเพื่อหมุนดูทุกด้าน
        </div>
      </div>
    </div>
  );
};
