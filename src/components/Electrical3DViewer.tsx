import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Eye, Layers, Zap } from 'lucide-react';
import { formatNumber } from '../engine/nbr5410';
import { CalculatedCircuit, ElectricalProject, ProjectCalculationSummary } from '../engine/types';

type ColorMode = 'type' | 'section' | 'drop';
type CameraPreset = 'iso' | 'top' | 'front' | 'qdc';

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
  activeLoads: Record<string, number>; // circuitId -> 0..1 load ratio from simulator
}

interface InspectedInfo {
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [14, 12.5, 14.5], target: [0.5, 1.1, 0.2] },
  top: { pos: [0.5, 22, 0.5], target: [0.5, 0, 0.2] },
  front: { pos: [0.5, 5.5, 17], target: [0.5, 1.4, 0.2] },
  qdc: { pos: [-6.8, 2.3, 1.8], target: [-7.4, 1.45, -1.6] },
};

const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function createArchitecturalFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8ecf1';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle ceramic tile grid
  ctx.strokeStyle = '#d3dbe5';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Subtle micro noise
  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % 512;
    const y = (i * 151) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15,23,42,0.02)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function getCircuitColorHex(calc: CalculatedCircuit, mode: ColorMode): number {
  if (mode === 'section') {
    const s = calc.chosenSectionMm2;
    if (s <= 1.5) return 0x16a34a;
    if (s <= 2.5) return 0x2563eb;
    if (s <= 4) return 0xd97706;
    if (s <= 6) return 0xea580c;
    return 0xb91c1c;
  }
  if (mode === 'drop') {
    if (!calc.voltageDropOk) return 0xdc2626;
    if (calc.voltageDropPct >= 2.8) return 0xd97706;
    return 0x16a34a;
  }
  switch (calc.circuit.type) {
    case 'ILUMINACAO':
      return 0xeab308;
    case 'TUG':
      return 0x2563eb;
    case 'COZINHA':
      return 0xea580c;
    case 'CHUVEIRO':
      return 0xdc2626;
    case 'AR_CONDICIONADO':
      return 0x0891b2;
    case 'TUE':
      return 0x7c3aed;
    case 'MOTOR':
      return 0x059669;
    default:
      return 0x475569;
  }
}

export const Electrical3DViewer: React.FC<Props> = ({
  project,
  summary,
  activeLoads,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [colorMode, setColorMode] = useState<ColorMode>('type');
  const [wallOpacity, setWallOpacity] = useState(0.42);
  const [showConduits, setShowConduits] = useState(true);
  const [showWalls, setShowWalls] = useState(true);
  const [showFlow, setShowFlow] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [inspected, setInspected] = useState<InspectedInfo | null>(null);
  const [webglError, setWebglError] = useState(false);

  const controlsRef = useRef<OrbitControls | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetLookAtRef = useRef<THREE.Vector3 | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const wallMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const pulseItemsRef = useRef<Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; offset: number; speed: number; circuitId: string }>>([]);
  const clickableMeshesRef = useRef<THREE.Object3D[]>([]);
  const showFlowRef = useRef(showFlow);
  const activeLoadsRef = useRef(activeLoads);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const colorModeRef = useRef(colorMode);
  const showConduitsRef = useRef(showConduits);
  const showWallsRef = useRef(showWalls);
  const wallOpacityRef = useRef(wallOpacity);

  useEffect(() => { showFlowRef.current = showFlow; }, [showFlow]);
  useEffect(() => { activeLoadsRef.current = activeLoads; }, [activeLoads]);
  useEffect(() => { colorModeRef.current = colorMode; }, [colorMode]);
  useEffect(() => { showConduitsRef.current = showConduits; }, [showConduits]);
  useEffect(() => { showWallsRef.current = showWalls; }, [showWalls]);
  useEffect(() => { wallOpacityRef.current = wallOpacity; }, [wallOpacity]);

  // Compute QDC position along leftmost room edge
  const qdcPos = useMemo(() => {
    const minX = project.rooms.length > 0 ? Math.min(...project.rooms.map((r) => r.x)) : -4;
    const avgZ = project.rooms.length > 0 ? project.rooms.reduce((s, r) => s + r.z, 0) / project.rooms.length : 0;
    return { x: minX - 0.12, y: 1.45, z: avgZ };
  }, [project.rooms]);

  const applyPreset = (preset: CameraPreset) => {
    const p = CAMERA_PRESETS[preset];
    targetCamPosRef.current = new THREE.Vector3(...p.pos);
    targetLookAtRef.current = new THREE.Vector3(...p.target);
    if (preset === 'qdc') {
      targetCamPosRef.current.set(qdcPos.x + 2.8, 2.0, qdcPos.z + 2.4);
      targetLookAtRef.current.set(qdcPos.x, qdcPos.y, qdcPos.z);
    }
  };

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isSoftwareGl = true;
    try {
      isSoftwareGl = detectSoftwareWebGL();
    } catch {
      setWebglError(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 560);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xedf1f6);
    scene.fog = new THREE.Fog(0xedf1f6, 26, 56);
    sceneRef.current = scene;

    // Studio RoomEnvironment reflection map
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 560),
      0.1,
      120
    );
    camera.position.set(...CAMERA_PRESETS.iso.pos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(...CAMERA_PRESETS.iso.target);
    controls.minDistance = 2.2;
    controls.maxDistance = 38;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.addEventListener('start', () => {
      targetCamPosRef.current = null;
      targetLookAtRef.current = null;
    });
    controls.update();
    controlsRef.current = controls;

    // Three-point warm/cool studio lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x94a3b8, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.45);
    keyLight.position.set(12, 18, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 45;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-14, 10, -12);
    scene.add(rimLight);

    // Subtle ground drafting plane
    const groundGeo = new THREE.PlaneGeometry(80, 80);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.92,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.18;
    ground.receiveShadow = true;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(32, 32, 0xb6c2d2, 0xd1dae5);
    gridHelper.position.y = -0.16;
    scene.add(gridHelper);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    dynamicGroupRef.current = dynamicGroup;

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => setWebglError(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Raycasting for click inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshesRef.current, false);
      if (hits.length > 0 && hits[0].object.userData?.info) {
        setInspected(hits[0].object.userData.info as InspectedInfo);
      } else {
        setInspected(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Animation loop paced properly for software WebGL
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // Smooth damped camera preset transitions
      if (targetCamPosRef.current && targetLookAtRef.current) {
        const dampK = 1 - Math.exp(-6.5 * dt);
        camera.position.lerp(targetCamPosRef.current, dampK);
        controls.target.lerp(targetLookAtRef.current, dampK);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.04) {
          targetCamPosRef.current = null;
          targetLookAtRef.current = null;
        }
      }

      // Animate electrical current pulses along conduits
      const flowEnabled = showFlowRef.current;
      const loads = activeLoadsRef.current;
      for (const item of pulseItemsRef.current) {
        const loadRatio = loads[item.circuitId] ?? 0.65;
        item.mesh.visible = flowEnabled && showConduitsRef.current && loadRatio > 0.01;
        if (item.mesh.visible) {
          const t = (elapsed * item.speed * (0.4 + loadRatio * 1.1) + item.offset) % 1;
          item.curve.getPointAt(t, _tmpVec);
          item.mesh.position.copy(_tmpVec);
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild architectural & electrical conduit geometry when project/mode/layers change
  useEffect(() => {
    const group = dynamicGroupRef.current;
    const renderer = rendererRef.current;
    if (!group || !renderer) return;

    // Dispose previous dynamic children
    while (group.children.length > 0) {
      const child = group.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      group.remove(child);
    }
    wallMaterialsRef.current = [];
    pulseItemsRef.current = [];
    clickableMeshesRef.current = [];

    const floorTex = createArchitecturalFloorTexture();
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.85,
      metalness: 0.05,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.65,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const wallTopMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
      metalness: 0.15,
    });

    const roomMap = new Map<string, typeof project.rooms[number]>();

    // Build Rooms (slab + floor + translucent walls)
    project.rooms.forEach((room) => {
      roomMap.set(room.id, room);
      const roomGrp = new THREE.Group();
      const cx = room.x + room.width / 2;
      const cz = room.z + room.depth / 2;

      // Foundation slab
      const slabGeo = new THREE.BoxGeometry(room.width + 0.12, 0.16, room.depth + 0.12);
      const slab = new THREE.Mesh(slabGeo, slabMat);
      slab.position.set(cx, -0.08, cz);
      slab.receiveShadow = true;
      slab.castShadow = true;
      roomGrp.add(slab);

      // Finished tile floor
      const floorGeo = new THREE.PlaneGeometry(room.width - 0.06, room.depth - 0.06);
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(cx, 0.015, cz);
      floor.receiveShadow = true;
      roomGrp.add(floor);

      // Architectural walls (cutaway height for clear visibility)
      if (showWalls) {
        const wH = Math.min(room.ceilingHeightM, 2.75);
        const wT = 0.12;
        const wallMat = new THREE.MeshStandardMaterial({
          color: room.kind === 'BANHEIRO' ? 0xdbeafe : room.kind === 'COZINHA' ? 0xfef3c7 : 0xf1f5f9,
          transparent: true,
          opacity: wallOpacity,
          roughness: 0.8,
          metalness: 0.02,
          depthWrite: wallOpacity > 0.85,
        });
        wallMaterialsRef.current.push(wallMat);

        const wallSpecs = [
          { x: cx, z: room.z, w: room.width, d: wT },
          { x: cx, z: room.z + room.depth, w: room.width, d: wT },
          { x: room.x, z: cz, w: wT, d: room.depth },
          { x: room.x + room.width, z: cz, w: wT, d: room.depth },
        ];
        wallSpecs.forEach((ws) => {
          const wMesh = new THREE.Mesh(new THREE.BoxGeometry(ws.w, wH, ws.d), wallMat);
          wMesh.position.set(ws.x, wH / 2, ws.z);
          roomGrp.add(wMesh);

          // Coping trim rail on top of wall
          const cap = new THREE.Mesh(new THREE.BoxGeometry(ws.w, 0.04, ws.d + 0.01), wallTopMat);
          cap.position.set(ws.x, wH + 0.02, ws.z);
          roomGrp.add(cap);
        });
      }

      // Octagonal ceiling junction box & LED luminaire per room
      const ceilY = Math.min(room.ceilingHeightM, 2.75) - 0.05;
      const lumGroup = new THREE.Group();
      lumGroup.position.set(cx, ceilY, cz);

      const octBox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.09, 8),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.05 })
      );
      octBox.position.y = 0.05;
      lumGroup.add(octBox);

      const bezel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.03, 24),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.7 })
      );
      bezel.position.y = -0.01;
      lumGroup.add(bezel);

      const diffuser = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.02, 24),
        new THREE.MeshStandardMaterial({
          color: 0xfffbeb,
          emissive: 0xfde68a,
          emissiveIntensity: 0.65,
          roughness: 0.2,
        })
      );
      diffuser.position.y = -0.025;
      lumGroup.add(diffuser);
      roomGrp.add(lumGroup);

      group.add(roomGrp);
    });

    // Composite QDC Distribution Panel (8-part THREE.Group)
    const qdcGroup = new THREE.Group();
    qdcGroup.position.set(qdcPos.x, qdcPos.y, qdcPos.z);

    const qdcBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.85, 0.68),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 })
    );
    qdcBack.castShadow = true;
    qdcBack.userData.info = {
      title: `QDC — ${summary.qdcRecommendedSize} Módulos DIN`,
      subtitle: `Quadro de Distribuição Geral (${project.supplyType})`,
      details: [
        { label: 'Disjuntor Geral', value: `${summary.mainPoles}P ${summary.mainBreakerA}A Curva C` },
        { label: 'Ramal Alimentador', value: `${summary.mainSectionMm2} mm² · Ø${summary.mainConduitNominalMm} mm` },
        { label: 'IDR Principal', value: `${summary.idrMainRatingA}A 30mA` },
        { label: 'DPS Classe II', value: summary.dpsRating },
        { label: 'Demanda Total', value: `${formatNumber(summary.totalDemandVA / 1000, 2)} kVA` },
      ],
    } as InspectedInfo;
    clickableMeshesRef.current.push(qdcBack);
    qdcGroup.add(qdcBack);

    const qdcFace = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.76, 0.58),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 })
    );
    qdcFace.position.x = 0.095;
    qdcGroup.add(qdcFace);

    // Copper Busbar inside QDC
    const busbar = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.2, metalness: 0.92 })
    );
    busbar.position.set(0.11, 0.24, 0);
    qdcGroup.add(busbar);

    // Miniature DIN Breaker rows
    const rowCount = Math.min(summary.circuits.length + 2, 14);
    for (let i = 0; i < rowCount; i++) {
      const col = i % 7;
      const row = Math.floor(i / 7);
      const isMain = i === 0;
      const brk = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.14, isMain ? 0.08 : 0.05),
        new THREE.MeshStandardMaterial({
          color: isMain ? 0x1d4ed8 : i === 1 ? 0xd97706 : 0x0f172a,
          roughness: 0.35,
          metalness: 0.25,
        })
      );
      brk.position.set(0.125, row === 0 ? 0.11 : -0.13, -0.21 + col * 0.068);
      qdcGroup.add(brk);
    }

    // Ground rod & feeder conduit coming up from below
    const groundRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4, metalness: 0.5 })
    );
    groundRod.position.set(-0.04, -0.82, -0.22);
    qdcGroup.add(groundRod);

    const feederTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 1.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.3 })
    );
    feederTube.position.set(0, -0.82, 0.1);
    qdcGroup.add(feederTube);

    group.add(qdcGroup);

    // Conduits & End-Point Components for each circuit
    if (showConduits) {
      const pulseGeo = new THREE.SphereGeometry(0.065, 12, 12);

      summary.circuits.forEach((calc, idx) => {
        const c = calc.circuit;
        const room = roomMap.get(c.roomId) ?? project.rooms[0];
        if (!room) return;

        const colorHex = getCircuitColorHex(calc, colorMode);
        const radius = Math.max(0.022, Math.min(0.055, (calc.conduitNominalMm / 25) * 0.028));

        const roomCx = room.x + room.width / 2;
        const roomCz = room.z + room.depth / 2;
        const ceilY = Math.min(room.ceilingHeightM, 2.75) + 0.05 + (idx % 4) * 0.045;

        // Slight spread on Z exit from QDC so conduits never Z-fight
        const qdcExitZ = qdcPos.z + ((idx - summary.circuits.length / 2) * 0.045);

        // Compute end-point location inside the room
        let endX = roomCx;
        let endY = ceilY - 0.1;
        let endZ = roomCz;

        if (c.type === 'ILUMINACAO') {
          endX = roomCx + ((idx % 2) - 0.5) * 0.4;
          endZ = roomCz;
          endY = ceilY - 0.12;
        } else if (c.type === 'CHUVEIRO') {
          endX = room.x + room.width * 0.5;
          endZ = room.z + 0.14;
          endY = 2.05;
        } else if (c.type === 'AR_CONDICIONADO') {
          endX = room.x + room.width - 0.16;
          endZ = room.z + room.depth * 0.5;
          endY = 2.2;
        } else if (c.type === 'COZINHA' || c.type === 'TUE') {
          endX = room.x + room.width * 0.5;
          endZ = room.z + room.depth - 0.14;
          endY = 1.1;
        } else {
          // TUG low outlet along wall
          const side = idx % 2 === 0 ? 1 : -1;
          endX = roomCx + side * (room.width * 0.3);
          endZ = room.z + room.depth - 0.12;
          endY = 0.4;
        }

        // Smooth orthogonal 3D conduit run: QDC -> Ceiling -> Across room -> Drop down wall
        const points = [
          new THREE.Vector3(qdcPos.x + 0.04, qdcPos.y + 0.4, qdcExitZ),
          new THREE.Vector3(qdcPos.x + 0.08, ceilY, qdcExitZ),
          new THREE.Vector3(roomCx * 0.35 + qdcPos.x * 0.65, ceilY, qdcExitZ),
          new THREE.Vector3(roomCx * 0.35 + qdcPos.x * 0.65, ceilY, endZ),
          new THREE.Vector3(endX, ceilY, endZ),
        ];
        if (Math.abs(ceilY - endY) > 0.25) {
          points.push(new THREE.Vector3(endX, endY, endZ));
        }

        const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.12);
        const tubeGeo = new THREE.TubeGeometry(curve, 36, radius, 8, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.42,
          metalness: 0.12,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.castShadow = true;

        const info: InspectedInfo = {
          title: `${c.code} — ${c.name}`,
          subtitle: `${room.name} · Fase ${c.phase} · ${c.voltage} V`,
          details: [
            { label: 'Potência', value: `${c.powerVA} VA (${Math.round(calc.powerW)} W)` },
            { label: 'Corrente (Ib)', value: `${formatNumber(calc.ibA, 1)} A` },
            { label: 'Condutor / PE', value: `${calc.chosenSectionMm2} mm² / ${calc.groundSectionMm2} mm²` },
            { label: 'Disjuntor', value: `${calc.poles}P ${calc.breakerA}A Curva ${c.curve}` },
            { label: 'Eletroduto', value: `Ø${calc.conduitNominalMm} mm (${formatNumber(calc.conduitFillPct, 0)}% ocup.)` },
            { label: 'Queda ΔV', value: `${formatNumber(calc.voltageDropPct, 2)}% (${formatNumber(calc.voltageDropV, 2)} V)` },
          ],
        };
        tubeMesh.userData.info = info;
        clickableMeshesRef.current.push(tubeMesh);
        group.add(tubeMesh);

        // End-point box / appliance 3D representation
        let boxMesh: THREE.Mesh;
        if (c.type === 'AR_CONDICIONADO') {
          boxMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.3, 0.86),
            new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.15 })
          );
        } else if (c.type === 'CHUVEIRO') {
          boxMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.22, 0.16, 16),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.82 })
          );
        } else if (c.type === 'ILUMINACAO') {
          boxMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.1 })
          );
        } else {
          // Standard 4x2 wall outlet box
          boxMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.22, 0.08),
            new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.15 })
          );
        }
        boxMesh.position.set(endX, endY, endZ);
        boxMesh.userData.info = info;
        clickableMeshesRef.current.push(boxMesh);
        group.add(boxMesh);

        // Animated energy pulse marker
        const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
        group.add(pulseMesh);
        pulseItemsRef.current.push({
          mesh: pulseMesh,
          curve,
          offset: (idx * 0.17) % 1,
          speed: 0.26 + (idx % 3) * 0.05,
          circuitId: c.id,
        });
      });
    }
  }, [project, summary, colorMode, showConduits, showWalls, wallOpacity, qdcPos]);

  if (webglError) {
    return (
      <div className="h-[580px] bg-surface border border-line rounded-xl flex flex-col items-center justify-center p-8 text-center">
        <Layers className="w-10 h-10 text-ink-muted mb-3" />
        <h3 className="text-base font-semibold text-ink">Visualização 3D indisponível neste navegador</h3>
        <p className="text-sm text-ink-secondary mt-1 max-w-md">
          O contexto WebGL não pôde ser inicializado. Você ainda pode consultar todos os circuitos e o Diagrama Unifilar Automático.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[640px] bg-slate-100 border border-line rounded-xl overflow-hidden">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left minimal specification readout (solid surface, no backdrop-filter over WebGL) */}
      <div className="absolute top-4 left-4 z-10 bg-white/95 border border-line rounded-lg px-3.5 py-2.5 shadow-sm max-w-xs">
        <p className="text-xs font-semibold text-ink">Modelo 3D de Eletrodutos</p>
        <p className="text-[11px] text-ink-muted mt-0.5">
          {project.rooms.length} ambientes · {summary.circuits.length} circuitos · Arraste para girar, scroll para zoom
        </p>
      </div>

      {/* Legend (top-left below title) */}
      {showLabels && (
        <div className="absolute top-[78px] left-4 z-10 bg-white/95 border border-line rounded-lg px-3 py-2 shadow-sm text-[10px] space-y-1">
          {colorMode === 'type' && (
            <>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-yellow-500 inline-block" /> Iluminação</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> Tomadas TUG</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-orange-600 inline-block" /> Cozinha / Serviço</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" /> Chuveiro</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-cyan-600 inline-block" /> Ar-Condicionado</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-violet-600 inline-block" /> TUE</div>
            </>
          )}
          {colorMode === 'section' && (
            <>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> 1,5 mm²</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> 2,5 mm²</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" /> 4,0 mm²</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-orange-600 inline-block" /> 6,0 mm²</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-red-700 inline-block" /> ≥ 10 mm²</div>
            </>
          )}
          {colorMode === 'drop' && (
            <>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> ΔV &lt; 2,8% (Ideal)</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" /> 2,8% – 4,0% (Atenção)</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" /> &gt; 4,0% (Excede limite)</div>
            </>
          )}
        </div>
      )}

      {/* Inspection Popover (only appears on click) */}
      {inspected && (
        <div className="absolute top-4 right-4 z-10 w-64 bg-white/95 border border-line rounded-xl p-4 shadow-md">
          <div className="flex items-start justify-between gap-2 pb-2 mb-2 border-b border-line">
            <div>
              <h4 className="text-xs font-semibold text-ink">{inspected.title}</h4>
              <p className="text-[11px] text-ink-muted">{inspected.subtitle}</p>
            </div>
            <button onClick={() => setInspected(null)} className="text-[11px] text-ink-muted hover:text-ink">
              ✕
            </button>
          </div>
          <dl className="space-y-1.5 text-[11px]">
            {inspected.details.map((d) => (
              <div key={d.label} className="flex justify-between gap-2">
                <dt className="text-ink-muted">{d.label}</dt>
                <dd className="font-mono tabular-nums font-medium text-ink text-right">{d.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 max-w-[94%] flex flex-col items-center">
        <button
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium bg-white/95 border border-b-0 border-line rounded-t-lg text-ink-secondary hover:text-ink"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockOpen ? 'Ocultar Controles' : 'Controles 3D'}
        </button>

        {dockOpen && (
          <div className="bg-white/95 border border-line rounded-xl shadow-lg px-4 py-2.5 flex items-center gap-3 flex-wrap justify-center">
            {/* Camera Presets */}
            <div className="flex items-center gap-1">
              {(['iso', 'top', 'front', 'qdc'] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  onClick={() => applyPreset(preset)}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-line bg-surface hover:bg-surface-muted text-ink whitespace-nowrap shrink-0"
                >
                  {preset === 'iso' ? 'Isométrica' : preset === 'top' ? 'Planta' : preset === 'front' ? 'Frontal' : 'QDC'}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-line hidden sm:block" />

            {/* Color coding mode */}
            <select
              value={colorMode}
              onChange={(e) => setColorMode(e.target.value as ColorMode)}
              className="px-2.5 py-1.5 text-[11px] font-medium border border-line rounded-md bg-surface text-ink"
            >
              <option value="type">Cor: Tipo de Circuito</option>
              <option value="section">Cor: Bitola (mm²)</option>
              <option value="drop">Cor: Queda ΔV%</option>
            </select>

            <div className="h-5 w-px bg-line hidden sm:block" />

            {/* Wall X-Ray Slider */}
            <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
              <span>Paredes</span>
              <input
                type="range"
                min={0.12}
                max={0.95}
                step={0.05}
                value={wallOpacity}
                onChange={(e) => setWallOpacity(Number(e.target.value))}
                className="w-20 accent-blueprint"
              />
            </label>

            <div className="h-5 w-px bg-line hidden sm:block" />

            {/* Layer Toggles */}
            <button
              onClick={() => setShowWalls((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 ${
                showWalls ? 'bg-slate-900 text-white border-slate-900' : 'bg-surface text-ink-secondary border-line'
              }`}
            >
              <Layers className="w-3 h-3" /> Paredes
            </button>
            <button
              onClick={() => setShowConduits((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 ${
                showConduits ? 'bg-blueprint text-white border-blueprint' : 'bg-surface text-ink-secondary border-line'
              }`}
            >
              <Eye className="w-3 h-3" /> Eletrodutos
            </button>
            <button
              onClick={() => setShowFlow((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 ${
                showFlow ? 'bg-amber-600 text-white border-amber-600' : 'bg-surface text-ink-secondary border-line'
              }`}
            >
              <Zap className="w-3 h-3" /> Corrente
            </button>
            <button
              onClick={() => setShowLabels((v) => !v)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 ${
                showLabels ? 'bg-surface-muted text-ink border-line-strong' : 'bg-surface text-ink-muted border-line'
              }`}
            >
              Legenda
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
