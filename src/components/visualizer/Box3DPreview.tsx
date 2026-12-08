import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Pause, Play, RotateCcw } from 'lucide-react';
import type { BoxAppearanceConfig } from '../../types/appearance';
import { BOX_CATEGORY_META, BoxCategory } from '../../types/milkrun';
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

    ctx.beginPath();
    ctx.arc(256, 256, 224, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 233, 249, 0.72)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#9ab6d8';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(256, 256, 178, 0, Math.PI * 2);
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#b8cce4';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#153e75';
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
  sku = 'PREVIEW',
  width = 0.5,
  length = 0.4,
  height = 0.3,
  heightClassName = 'h-72',
}) => {
  const [webglError, setWebglError] = useState<boolean>(false);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boxGroupRef = useRef<THREE.Group | null>(null);
  const matMeshRef = useRef<THREE.Mesh | null>(null);
  const factoryRef = useRef<BoxTextureFactory | null>(null);
  const autoSpinRef = useRef<boolean>(autoSpin);
  autoSpinRef.current = autoSpin;

  const safeW = Math.max(0.08, Math.min(1.1, Number.isFinite(width) ? width : 0.5));
  const safeL = Math.max(0.08, Math.min(1.2, Number.isFinite(length) ? length : 0.4));
  const safeH = Math.max(0.05, Math.min(1.1, Number.isFinite(height) ? height : 0.3));

  const resetFrontCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const radius = Math.max(0.32, Math.max(safeW, safeL, safeH)) * 2.05;
    cam.position.set(radius * 0.62, radius * 0.72, radius * 1.15);
    ctrl.target.set(0, safeH * 0.5, 0);
    ctrl.update();
  }, [safeW, safeL, safeH]);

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
    scene.background = new THREE.Color('#f4f8fc');

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.03, 25);
    camera.position.set(0.65, 0.72, 1.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.35;
    controls.maxDistance = 3.5;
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
      color: '#edf3fa',
      roughness: 0.95,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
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
      matGeo.dispose();
      matMaterial.dispose();
      matTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglError]);

  // Dynamically rebuild proportional 3D box mesh & adjust turntable scale whenever W×L×H or appearance changes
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
      sku: sku || BOX_CATEGORY_META[category].shortLabel,
      labelEdge: 'front',
      appearance,
      width: safeW,
      length: safeL,
      height: safeH,
    });

    const mesh = new THREE.Mesh(geo, materials);
    mesh.position.set(0, safeH * 0.5, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const footprintScale = Math.max(0.65, Math.max(safeW, safeL) * 1.95);
    if (matMeshRef.current) {
      matMeshRef.current.scale.set(footprintScale, footprintScale, 1);
    }

    resetFrontCamera();
  }, [appearance, category, sku, safeW, safeL, safeH, webglError, resetFrontCamera]);

  return (
    <div className="erp-panel overflow-hidden">
      <div className="erp-panel-header flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Box className="h-3.5 w-3.5 text-[#153e75]" />
          <span>
            3D Preview — {BOX_CATEGORY_META[category].shortLabel}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAutoSpin((v) => !v)}
            className={autoSpin ? 'erp-btn-primary py-0.5 px-2 text-[11px]' : 'erp-btn py-0.5 px-2 text-[11px]'}
          >
            {autoSpin ? (
              <Pause className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            <span>{autoSpin ? 'Stop' : '360°'}</span>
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
            className="erp-btn p-1"
            title="Reset Front View"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className={`relative w-full bg-[#f4f8fc] ${heightClassName}`}>
        {webglError ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 p-4 text-center">
            <div
              className="flex h-20 w-28 flex-col items-center justify-center border-2 text-white font-bold text-xs rounded-[2px]"
              style={{
                backgroundColor: appearance.primaryColor,
                borderColor: appearance.rimColor || appearance.accentColor,
              }}
            >
              <span>{BOX_CATEGORY_META[category].shortLabel}</span>
              <span className="text-[10px] font-mono opacity-90">{sku}</span>
            </div>
          </div>
        ) : (
          <div
            ref={mountRef}
            className="h-full w-full cursor-grab active:cursor-grabbing"
          />
        )}

        <div className="pointer-events-none absolute bottom-2 left-2 border border-[#b8cce4] bg-white/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#153e75] rounded-[2px]">
          {safeW.toFixed(2)} × {safeL.toFixed(2)} × {safeH.toFixed(2)} m
        </div>
      </div>
    </div>
  );
};
