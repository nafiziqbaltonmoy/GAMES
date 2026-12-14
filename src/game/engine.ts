import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RacingAudioEngine } from './audio';
import { MISSIONS, PAINT_FINISHES, VEHICLES } from './catalog';
import { PooledParticleSystem } from './particles';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type {
  ActiveMissionHUD,
  CameraMode,
  GamePhase,
  HUDTelemetry,
  InputState,
  MinimapEntity,
  MissionDef,
  MissionResultData,
  PaintFinish,
  TimeOfDay,
  VehicleSpec,
} from './types';
import { buildTrafficCar, buildVehicleRig, type VehicleRig } from './vehicleBuilder';
import { buildOpenWorld, type BuiltWorld } from './worldBuilder';
import {
  baseTerrainHeight,
  getDistrictName,
  getWorldLayout,
  sampleDriveSurface,
  STUNT_RAMPS,
} from './worldData';

interface EngineCallbacks {
  onTelemetry: (telemetry: HUDTelemetry) => void;
  onMissionResult: (result: MissionResultData) => void;
  onDistanceDelta: (km: number, bestDrift: number, longestJump: number) => void;
  onShortcut: (action: 'pause' | 'missions' | 'camera' | 'reset') => void;
}

interface TrafficAgent {
  mesh: THREE.Group;
  t: number; // 0..1 on highway spline
  speedT: number;
  laneOffset: number;
  dir: 1 | -1;
  nearMissCooldown: number;
}

interface RivalAgent {
  rig: VehicleRig;
  t: number;
  lapProgress: number;
  laneOffset: number;
  baseSpeedMs: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

interface ActiveMissionRuntime {
  def: MissionDef;
  timeRemaining: number;
  waypointIndex: number;
  completedWaypoints: Set<number>;
  driftScore: number;
  stuntMeters: number;
  damageIntegrity: number;
  playerSplineT: number;
  playerRaceProgress: number;
}

// Reusable scratch math objects (zero GC in animation loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _v3C = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class OpenWorldRacingEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly headSpotLight: THREE.SpotLight;

  private readonly textures: ProceduralTexturePack;
  private readonly world: BuiltWorld;
  private readonly particles: PooledParticleSystem;
  public readonly audio: RacingAudioEngine;

  // Player vehicle state
  private currentSpec: VehicleSpec;
  private currentPaint: PaintFinish;
  private playerRig: VehicleRig;

  private px = 0;
  private py = 0.2;
  private pz = 340;
  private heading = Math.PI * 0.5; // Facing east down Sunset Boulevard
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private steerVisual = 0;
  private nitro = 100;
  private isGrounded = true;
  private takeoffX = 0;
  private takeoffZ = 0;
  private currentAirtimeM = 0;
  private onRampLastFrame = false;

  // Drift scoring state
  private isDrifting = false;
  private driftChainPoints = 0;
  private driftComboTime = 0;
  private driftMultiplier = 1;
  private driftGraceTimer = 0;

  // Game feel juice
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private eventBanner: { text: string; subtext?: string; accent: string; ttl: number } | null = null;

  // World agents
  private readonly traffic: TrafficAgent[] = [];
  private readonly rivals: RivalAgent[] = [];
  private readonly waypointMarker: THREE.Group;
  private readonly navArrow: THREE.Group;

  // Modes & input
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private timeOfDay: TimeOfDay = 'sunset';
  private activeMission: ActiveMissionRuntime | null = null;

  private readonly keysHeld = new Set<string>();
  private readonly touchInput: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    nitro: false,
  };

  // Loop & camera tracking
  private frameId = 0;
  private disposed = false;
  private lastNow = performance.now();
  private elapsed = 0;
  private telemetryTimer = 0;
  private camPos = new THREE.Vector3(-12, 6, 352);
  private camLook = new THREE.Vector3(0, 1.4, 340);
  private orbitAngle = 0.55;
  private sessionDistanceAcc = 0;
  private sessionBestDrift = 0;
  private sessionLongestJump = 0;

  constructor(
    container: HTMLElement,
    initialVehicleId: string,
    initialPaintId: string,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    // Renderer configured strictly with Three.js skill standards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene + Studio Environment Reflections (RoomEnvironment on EVERY device)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Perspective Camera
    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.3, 1900);

    // Balanced 3-Point Warm Sun + Cool Hemisphere Fill Lighting
    this.hemiLight = new THREE.HemisphereLight('#84b4e3', '#5c412e', 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffd096', 2.85);
    this.sunLight.position.set(165, 68, -195);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 92;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 440;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle rim backlight for metallic bevel separation
    const rimLight = new THREE.DirectionalLight('#7cc0ff', 0.55);
    rimLight.position.set(-140, 65, 160);
    this.scene.add(rimLight);

    // Dynamic Vehicle Headlight SpotLight illuminating asphalt ahead at night/sunset
    this.headSpotLight = new THREE.SpotLight('#eef8ff', 0, 75, Math.PI * 0.24, 0.55, 1.4);
    this.scene.add(this.headSpotLight);
    this.scene.add(this.headSpotLight.target);

    // Procedural Textures + World + Audio + Particles
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildOpenWorld(this.textures, this.isSoftwareGl);
    this.scene.add(this.world.root);
    this.setTimeOfDay('sunset');

    this.particles = new PooledParticleSystem(260);
    this.scene.add(this.particles.mesh);
    this.audio = new RacingAudioEngine();

    // Player Supercar
    this.currentSpec = VEHICLES.find((v) => v.id === initialVehicleId) ?? VEHICLES[0];
    this.currentPaint = PAINT_FINISHES.find((p) => p.id === initialPaintId) ?? PAINT_FINISHES[0];
    this.playerRig = buildVehicleRig(this.currentSpec, this.currentPaint, this.textures);
    this.scene.add(this.playerRig.root);
    this.placePlayerAt(0, 340, Math.PI * 0.5);

    // Active Mission 3D Waypoint Gate + Sky Beam + Floating Navigation Arrow
    this.waypointMarker = this.createWaypointMarker();
    this.waypointMarker.visible = false;
    this.scene.add(this.waypointMarker);

    this.navArrow = this.createNavArrow();
    this.navArrow.visible = false;
    this.scene.add(this.navArrow);

    // Spawn Ambient Highway Traffic
    this.spawnTraffic();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event Listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    // Start frame loop
    this.lastNow = performance.now();
    this.tick();
  }

  private createWaypointMarker(): THREE.Group {
    const g = new THREE.Group();
    const gateColor = new THREE.Color('#38bdf8');

    const pillarMat = new THREE.MeshBasicMaterial({
      color: gateColor,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(6.5, 8.2, 65, 24, 1, true),
      pillarMat,
    );
    beam.position.y = 32.5;

    const ringMat = new THREE.MeshStandardMaterial({
      color: gateColor,
      emissive: gateColor,
      emissiveIntensity: 1.8,
      roughness: 0.15,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.5, 10, 28, Math.PI), ringMat);
    arch.position.y = 0.5;

    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(7.2, 9.2, 32),
      new THREE.MeshBasicMaterial({
        color: gateColor,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.3;

    g.add(beam, arch, baseRing);
    return g;
  }

  private createNavArrow(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.35, 4), mat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.55;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.9), mat);
    shaft.position.z = -0.35;
    g.add(tip, shaft);
    return g;
  }

  private spawnTraffic(): void {
    const colors = ['#e2e8f0', '#334155', '#2563eb', '#d97706', '#059669', '#94a3b8', '#b91c1c'];
    const count = 14;
    for (let i = 0; i < count; i++) {
      const mesh = buildTrafficCar(colors[i % colors.length], this.textures);
      this.scene.add(mesh);
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      this.traffic.push({
        mesh,
        t: (i / count + 0.07) % 1,
        speedT: (0.0065 + (i % 4) * 0.0014) * dir,
        laneOffset: dir === 1 ? 6.2 : -6.2,
        dir,
        nearMissCooldown: 0,
      });
    }
  }

  private spawnRivalsForRace(): void {
    this.clearRivals();
    const rivalSpecs = [VEHICLES[1], VEHICLES[3], VEHICLES[2]];
    const rivalPaints = [PAINT_FINISHES[1], PAINT_FINISHES[2], PAINT_FINISHES[3]];
    const laneOffsets = [-5.2, 5.2, -2.5];
    const startTs = [0.008, 0.013, 0.018];
    const speeds = [56, 62, 59]; // m/s (~200-223 km/h competitive pace)

    for (let i = 0; i < 3; i++) {
      const rig = buildVehicleRig(rivalSpecs[i], rivalPaints[i], this.textures);
      this.scene.add(rig.root);
      this.rivals.push({
        rig,
        t: startTs[i],
        lapProgress: startTs[i],
        laneOffset: laneOffsets[i],
        baseSpeedMs: speeds[i],
        x: 0,
        y: 0,
        z: 0,
        heading: Math.PI * 0.5,
      });
    }
  }

  private clearRivals(): void {
    for (const r of this.rivals) {
      this.scene.remove(r.rig.root);
    }
    this.rivals.length = 0;
  }

  // ---------------- Public Control API ----------------

  public setPhase(next: GamePhase): void {
    this.phase = next;
    if (next === 'playing') {
      this.audio.unlock();
    }
    if (next !== 'playing') {
      this.keysHeld.clear();
      this.audio.updateDriving(false, 0, 0, 0, false);
    }
  }

  public setTouchInput(partial: Partial<InputState>): void {
    if (partial.throttle !== undefined) this.touchInput.throttle = partial.throttle;
    if (partial.brake !== undefined) this.touchInput.brake = partial.brake;
    if (partial.steer !== undefined) this.touchInput.steer = partial.steer;
    if (partial.handbrake !== undefined) this.touchInput.handbrake = partial.handbrake;
    if (partial.nitro !== undefined) this.touchInput.nitro = partial.nitro;
    this.audio.unlock();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'close', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    return this.cameraMode;
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.world.setTimeOfDay(tod, this.sunLight, this.hemiLight, this.scene);
    this.renderer.toneMappingExposure = tod === 'night' ? 1.18 : tod === 'day' ? 1.04 : 1.08;
    this.headSpotLight.intensity = tod === 'night' ? 58 : tod === 'sunset' ? 16 : 0;
  }

  public cycleTimeOfDay(): TimeOfDay {
    const order: TimeOfDay[] = ['sunset', 'day', 'night'];
    const idx = order.indexOf(this.timeOfDay);
    const next = order[(idx + 1) % order.length];
    this.setTimeOfDay(next);
    return next;
  }

  public setVehicleAndPaint(vehicleId: string, paintId: string): void {
    const spec = VEHICLES.find((v) => v.id === vehicleId) ?? this.currentSpec;
    const paint = PAINT_FINISHES.find((p) => p.id === paintId) ?? this.currentPaint;
    const specChanged = spec.id !== this.currentSpec.id;
    this.currentSpec = spec;
    this.currentPaint = paint;

    if (specChanged) {
      this.scene.remove(this.playerRig.root);
      this.playerRig = buildVehicleRig(spec, paint, this.textures);
      this.scene.add(this.playerRig.root);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.set(0, this.heading, 0);
    } else {
      this.playerRig.applyPaint(paint);
    }
  }

  public startMission(missionId: string): void {
    const def = MISSIONS.find((m) => m.id === missionId);
    if (!def) return;

    this.audio.unlock();
    this.audio.playMissionStart();
    this.placePlayerAt(def.startPos.x, def.startPos.z, def.startPos.heading);
    this.nitro = 100;
    this.driftChainPoints = 0;
    this.driftMultiplier = 1;
    this.driftComboTime = 0;

    this.activeMission = {
      def,
      timeRemaining: def.timeLimitSec,
      waypointIndex: 0,
      completedWaypoints: new Set<number>(),
      driftScore: 0,
      stuntMeters: 0,
      damageIntegrity: 100,
      playerSplineT: 0,
      playerRaceProgress: 0,
    };

    if (def.type === 'race') {
      this.spawnRivalsForRace();
    } else {
      this.clearRivals();
    }

    this.updateWaypointMarkerColor(def.color);
    this.showBanner(def.title, def.subtitle, def.color, 2.8);
    this.setPhase('playing');
  }

  public abortMissionToFreeRoam(): void {
    this.activeMission = null;
    this.clearRivals();
    this.waypointMarker.visible = false;
    this.navArrow.visible = false;
    this.showBanner('Free Roam', 'Drive into glowing world beacons to launch missions', '#0ea5e9', 2.4);
  }

  public resetCarToRoad(): void {
    const layout = getWorldLayout();
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < layout.highwaySamples.length; i++) {
      const s = layout.highwaySamples[i];
      const dSq = (s.x - this.px) ** 2 + (s.z - this.pz) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const target = layout.highwaySamples[bestIdx];
    const tan = layout.highwayTangents[bestIdx];
    const h = Math.atan2(tan.x, tan.z);
    this.placePlayerAt(target.x, target.z, h);
    this.showBanner('Vehicle Reset', 'Returned to highway lane', '#38bdf8', 1.6);
  }

  public placePlayerAt(x: number, z: number, headingRad: number): void {
    this.px = x;
    this.pz = z;
    this.py = sampleDriveSurface(x, z).height + 0.04;
    this.heading = headingRad;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.isGrounded = true;
    this.currentAirtimeM = 0;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.set(0, this.heading, 0);

    // Snap camera cleanly behind car when teleporting
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    this.camPos.set(this.px - sinH * 10.5, this.py + 4.4, this.pz - cosH * 10.5);
    this.camLook.set(this.px + sinH * 8, this.py + 1.4, this.pz + cosH * 8);
  }

  private updateWaypointMarkerColor(hex: string): void {
    const col = new THREE.Color(hex);
    this.waypointMarker.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        mat.color.copy(col);
        if (mat.emissive) mat.emissive.copy(col);
      }
    });
  }

  private showBanner(text: string, subtext: string | undefined, accent: string, ttl = 2.0): void {
    this.eventBanner = { text, subtext, accent, ttl };
  }

  // ---------------- Input Handlers ----------------

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;

    this.keysHeld.add(e.code);
    this.audio.unlock();

    if (e.code === 'Escape') {
      this.callbacks.onShortcut('pause');
    } else if (e.code === 'KeyM' && this.phase === 'playing') {
      this.callbacks.onShortcut('missions');
    } else if (e.code === 'KeyC' && this.phase === 'playing') {
      this.callbacks.onShortcut('camera');
    } else if (e.code === 'KeyR' && this.phase === 'playing') {
      this.callbacks.onShortcut('reset');
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keysHeld.clear();
    this.touchInput.throttle = 0;
    this.touchInput.brake = 0;
    this.touchInput.steer = 0;
    this.touchInput.handbrake = false;
    this.touchInput.nitro = false;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private gatherInput(): InputState {
    const kGas = this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0;
    const kBrake = this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0;
    const kLeft = this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0;
    const kRight = this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0;
    const kHandbrake = this.keysHeld.has('Space');
    const kNitro = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight') || this.keysHeld.has('KeyN');

    const kSteer = kRight - kLeft;
    const steer = Math.abs(this.touchInput.steer) > 0.04 ? this.touchInput.steer : kSteer;

    return {
      throttle: Math.max(kGas, this.touchInput.throttle),
      brake: Math.max(kBrake, this.touchInput.brake),
      steer: THREE.MathUtils.clamp(steer, -1, 1),
      handbrake: kHandbrake || this.touchInput.handbrake,
      nitro: kNitro || this.touchInput.nitro,
    };
  }

  // ---------------- Core Simulation Loop ----------------

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    if (this.eventBanner) {
      this.eventBanner.ttl -= dt;
      if (this.eventBanner.ttl <= 0) this.eventBanner = null;
    }

    if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepGameplay(dt);
      }
    } else if (this.phase === 'title' || this.phase === 'garage') {
      this.stepShowcaseCamera(dt);
      this.world.updateDynamicWorld(dt, this.elapsed, this.px, this.pz);
      this.updateTraffic(dt, false);
    }

    // Keep shadow frustum anchored near player vehicle for crisp shadows everywhere
    this.sunLight.target.position.set(this.px, this.py, this.pz);
    const sunDir = this.world.skyUniforms.uSunDir.value;
    this.sunLight.position.set(
      this.px + sunDir.x * 180,
      this.py + Math.max(45, sunDir.y * 180),
      this.pz + sunDir.z * 180,
    );

    // Position dynamic forward vehicle headlight SpotLight
    if (this.headSpotLight.intensity > 0.1) {
      const sinH = Math.sin(this.heading);
      const cosH = Math.cos(this.heading);
      this.headSpotLight.position.set(
        this.px + sinH * 2.1,
        this.py + 0.95,
        this.pz + cosH * 2.1,
      );
      this.headSpotLight.target.position.set(
        this.px + sinH * 28,
        this.py - 0.5,
        this.pz + cosH * 28,
      );
    }

    this.renderer.render(this.scene, this.camera);

    // Emit HUD telemetry at ~20Hz so React stays ultra-snappy
    this.telemetryTimer += dt;
    if (this.telemetryTimer >= 0.05) {
      this.telemetryTimer = 0;
      this.emitTelemetry();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepShowcaseCamera(dt: number): void {
    this.orbitAngle += dt * (this.phase === 'garage' ? 0.34 : 0.22);
    const dist = this.phase === 'garage' ? 7.6 : 9.4;
    const height = this.phase === 'garage' ? 2.4 : 3.2;
    const targetX = this.px + Math.sin(this.orbitAngle) * dist;
    const targetZ = this.pz + Math.cos(this.orbitAngle) * dist;
    const targetY = this.py + height;

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetX, 4.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, targetY, 4.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetZ, 4.5, dt);

    this.camera.position.copy(this.camPos);
    const lookOffsetY = this.phase === 'garage' ? 1.05 : 1.55;
    this.camera.lookAt(this.px, this.py + lookOffsetY, this.pz);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
    this.camera.updateProjectionMatrix();

    this.playerRig.updateVisuals({
      dt,
      speedMs: 0,
      steerAngle: 0.22,
      isBraking: false,
      isNitro: false,
      pitchRad: 0,
      rollRad: 0,
      isNight: this.timeOfDay === 'night',
      heightAboveGround: 0,
    });
  }

  private stepGameplay(dt: number): void {
    const input = this.gatherInput();
    const spec = this.currentSpec;

    // Forward & Right unit vectors in XZ plane (+Z local is forward)
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const fwdSpeed = this.vx * sinH + this.vz * cosH;
    const latSpeed = this.vx * cosH - this.vz * sinH;
    const horizSpeed = Math.hypot(this.vx, this.vz);

    // Surface & ramp sample
    const surf = sampleDriveSurface(this.px, this.pz);
    const offRoadPenalty = surf.isAsphalt ? 1.0 : spec.silhouette === 'baja' ? 0.96 : 0.84;

    // Nitro boost logic
    const canNitro = input.nitro && this.nitro > 1.5 && input.throttle > 0.1;
    const isNitroActive = canNitro;
    if (isNitroActive) {
      this.nitro = Math.max(0, this.nitro - dt * 26);
    } else {
      // Gentle passive recharge
      this.nitro = Math.min(100, this.nitro + dt * 3.5);
    }

    const maxSpeedMs = (spec.maxSpeedKmh / 3.6) * offRoadPenalty * (isNitroActive ? spec.nitroPower : 1.0);
    const accelForce = spec.accel * (isNitroActive ? spec.nitroPower * 1.18 : 1.0) * offRoadPenalty;

    let nextFwd = fwdSpeed;
    let nextLat = latSpeed;

    if (this.isGrounded) {
      // Throttle / Brake / Reverse
      if (input.throttle > 0) {
        const speedRatio = Math.max(0, nextFwd / maxSpeedMs);
        const torqueCurve = Math.max(0.18, 1 - speedRatio * 0.72);
        nextFwd += input.throttle * accelForce * torqueCurve * dt;
      }
      if (input.brake > 0) {
        if (nextFwd > 1.8) {
          nextFwd = Math.max(0, nextFwd - input.brake * 48 * dt);
        } else {
          nextFwd = Math.max(-22, nextFwd - input.brake * 24 * dt);
        }
      }
      if (input.handbrake) {
        nextFwd *= Math.max(0, 1 - 1.15 * dt);
      }

      // Aerodynamic & rolling drag
      const drag = input.throttle > 0.05 ? 0.22 : 0.72;
      nextFwd *= Math.max(0, 1 - drag * dt);
      nextFwd = THREE.MathUtils.clamp(nextFwd, -24, maxSpeedMs);

      // Steering with responsive arcade speed scaling
      const speedFactor = THREE.MathUtils.clamp(Math.abs(nextFwd) / 14, 0, 1);
      const highSpeedDamp = THREE.MathUtils.lerp(1.0, 0.54, THREE.MathUtils.clamp(Math.abs(nextFwd) / 72, 0, 1));
      const driftTurnBoost = input.handbrake ? 1.38 : 1.0;
      const reverseSign = nextFwd >= -0.5 ? 1 : -1;

      const yawRate = -input.steer * spec.handling * speedFactor * highSpeedDamp * driftTurnBoost * reverseSign;
      this.heading += yawRate * dt;

      // Lateral tire grip (reduced during handbrake or sharp high-speed cornering for exhilarating drifts!)
      const lateralGrip = input.handbrake
        ? 1.55 / spec.driftFactor
        : Math.abs(input.steer) > 0.65 && Math.abs(nextFwd) > 30
          ? 4.4 / spec.driftFactor
          : 8.6;
      nextLat *= Math.exp(-lateralGrip * dt);

      // Induce subtle tail slide when kicking handbrake while turning
      if (input.handbrake && Math.abs(input.steer) > 0.2 && nextFwd > 14) {
        nextLat += input.steer * 14 * dt * spec.driftFactor;
      }
    } else {
      // Airborne slight aero drag + gentle midair yaw trim
      nextFwd *= Math.max(0, 1 - 0.08 * dt);
      nextLat *= Math.max(0, 1 - 0.15 * dt);
    }

    // Reconstruct world velocity
    const newSin = Math.sin(this.heading);
    const newCos = Math.cos(this.heading);
    this.vx = nextFwd * newSin + nextLat * newCos;
    this.vz = nextFwd * newCos - nextLat * newSin;

    // Integrate horizontal position
    const prevX = this.px;
    const prevZ = this.pz;
    this.px += this.vx * dt;
    this.pz += this.vz * dt;

    // Accumulate distance driven
    const stepDist = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.sessionDistanceAcc += stepDist / 1000;

    // Sample surface height at new position & handle Stunt Ramp launch / Gravity
    const nextSurf = sampleDriveSurface(this.px, this.pz);
    const groundY = nextSurf.height;

    if (this.isGrounded) {
      if (nextSurf.onRamp) {
        this.py = groundY;
        this.vy = Math.max(0, nextFwd * Math.sin(nextSurf.rampSlopeAngle) * 1.18 * spec.jumpBoost);
        this.onRampLastFrame = true;
      } else {
        if (this.onRampLastFrame && this.vy > 4.5) {
          // Launched off stunt ramp lip!
          this.isGrounded = false;
          this.takeoffX = this.px;
          this.takeoffZ = this.pz;
          this.currentAirtimeM = 0;
          this.onRampLastFrame = false;
        } else {
          this.onRampLastFrame = false;
          if (this.py > groundY + 0.65) {
            this.isGrounded = false;
            this.takeoffX = this.px;
            this.takeoffZ = this.pz;
          } else {
            this.py = groundY;
            this.vy = 0;
          }
        }
      }
    } else {
      this.vy -= 26.5 * dt; // Arcade gravity
      this.py += this.vy * dt;
      this.currentAirtimeM = Math.hypot(this.px - this.takeoffX, this.pz - this.takeoffZ);

      if (this.py <= groundY) {
        this.py = groundY;
        const impactVy = Math.abs(this.vy);
        this.vy = 0;
        this.isGrounded = true;

        // Register completed stunt jump!
        if (this.currentAirtimeM >= 14) {
          const jumpM = Math.round(this.currentAirtimeM);
          this.nitro = Math.min(100, this.nitro + Math.min(35, jumpM * 0.45));
          this.sessionLongestJump = Math.max(this.sessionLongestJump, jumpM);
          this.audio.playImpact(0.45);
          this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.65, impactVy * 0.03));

          // Dust landing burst
          for (let i = 0; i < 10; i++) {
            const ang = (i / 10) * Math.PI * 2;
            this.particles.spawn(
              this.px + Math.cos(ang) * 1.2,
              this.py + 0.25,
              this.pz + Math.sin(ang) * 1.2,
              Math.cos(ang) * 4.5,
              1.4,
              Math.sin(ang) * 4.5,
              0.55,
              0.7,
              2.2,
              0.84,
              0.78,
              0.7,
            );
          }

          if (this.activeMission?.def.type === 'stunt') {
            this.activeMission.stuntMeters += jumpM;
            this.audio.playCheckpoint();
            this.showBanner(`BIG AIR +${jumpM}m`, 'Stunt Distance Added', '#a855f7', 2.0);
          } else {
            this.showBanner(`STUNT JUMP ${jumpM}m`, '+Nitro Boost', '#38bdf8', 1.8);
          }
        }
        this.currentAirtimeM = 0;
      }
    }

    // Collisions with World Obstacles & Perimeter Rim
    this.resolveWorldCollisions(dt);

    // Drift detection & combo scoring
    const slipSpeed = Math.abs(nextLat);
    const isActivelyDrifting = this.isGrounded && slipSpeed > 5.2 && horizSpeed > 14;
    this.isDrifting = isActivelyDrifting;

    if (isActivelyDrifting) {
      this.driftComboTime += dt;
      this.driftGraceTimer = 1.25;
      this.driftMultiplier = Math.min(5, 1 + Math.floor(this.driftComboTime / 1.4));
      const gain = slipSpeed * horizSpeed * 0.95 * this.driftMultiplier * spec.driftFactor * dt;
      this.driftChainPoints += gain;
      this.nitro = Math.min(100, this.nitro + dt * 11.5);

      if (this.activeMission?.def.type === 'drift') {
        this.activeMission.driftScore += gain;
      }

      // Emit rear tire drift smoke
      const rearX = this.px - newSin * 1.6;
      const rearZ = this.pz - newCos * 1.6;
      this.particles.spawn(
        rearX - newCos * 0.9,
        this.py + 0.22,
        rearZ + newSin * 0.9,
        -this.vx * 0.1 + (Math.random() - 0.5) * 1.5,
        1.1 + Math.random() * 0.7,
        -this.vz * 0.1 + (Math.random() - 0.5) * 1.5,
        0.55,
        0.55,
        2.1,
        surf.isAsphalt ? 0.88 : 0.8,
        surf.isAsphalt ? 0.9 : 0.56,
        surf.isAsphalt ? 0.94 : 0.38,
      );
      this.particles.spawn(
        rearX + newCos * 0.9,
        this.py + 0.22,
        rearZ - newSin * 0.9,
        -this.vx * 0.1 + (Math.random() - 0.5) * 1.5,
        1.1 + Math.random() * 0.7,
        -this.vz * 0.1 + (Math.random() - 0.5) * 1.5,
        0.55,
        0.55,
        2.1,
        surf.isAsphalt ? 0.88 : 0.8,
        surf.isAsphalt ? 0.9 : 0.56,
        surf.isAsphalt ? 0.94 : 0.38,
      );
    } else if (this.driftGraceTimer > 0) {
      this.driftGraceTimer -= dt;
      if (this.driftGraceTimer <= 0) {
        if (this.driftChainPoints >= 800) {
          const banked = Math.round(this.driftChainPoints);
          this.sessionBestDrift = Math.max(this.sessionBestDrift, banked);
          this.showBanner(`DRIFT ${banked.toLocaleString()} PTS`, `x${this.driftMultiplier} Chain`, '#f59e0b', 1.7);
        }
        this.driftChainPoints = 0;
        this.driftComboTime = 0;
        this.driftMultiplier = 1;
      }
    }

    // Off-road canyon dust / nitro exhaust embers
    if (this.isGrounded && !surf.isAsphalt && horizSpeed > 15 && Math.random() < 0.55) {
      this.particles.spawn(
        this.px - newSin * 2.0,
        this.py + 0.25,
        this.pz - newCos * 2.0,
        (Math.random() - 0.5) * 2,
        1.2,
        (Math.random() - 0.5) * 2,
        0.48,
        0.5,
        1.9,
        0.78,
        0.54,
        0.38,
      );
    }
    if (isNitroActive) {
      this.particles.spawn(
        this.px - newSin * 2.5,
        this.py + 0.45,
        this.pz - newCos * 2.5,
        -newSin * 10 + (Math.random() - 0.5) * 1.5,
        0.4,
        -newCos * 10 + (Math.random() - 0.5) * 1.5,
        0.22,
        0.38,
        0.1,
        0.22,
        0.78,
        1.0,
      );
    }

    // Update Player Visual Rig (pitch, roll, steering wheels, brake lights)
    this.steerVisual = THREE.MathUtils.damp(this.steerVisual, -input.steer * 0.45, 12, dt);
    const pitchTarget = this.isGrounded
      ? nextSurf.onRamp
        ? -nextSurf.rampSlopeAngle
        : (input.brake * 0.045 - input.throttle * 0.032 - (isNitroActive ? 0.03 : 0))
      : THREE.MathUtils.clamp(-this.vy * 0.02, -0.28, 0.28);
    const rollTarget = THREE.MathUtils.clamp(nextLat * 0.012 + input.steer * 0.055 * (horizSpeed / 40), -0.14, 0.14);

    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.set(0, this.heading, 0);
    this.playerRig.updateVisuals({
      dt,
      speedMs: nextFwd,
      steerAngle: this.steerVisual,
      isBraking: input.brake > 0.1 || input.handbrake,
      isNitro: isNitroActive,
      pitchRad: pitchTarget,
      rollRad: rollTarget,
      isNight: this.timeOfDay === 'night',
      heightAboveGround: Math.max(0, this.py - groundY),
    });

    // Update Traffic, Rivals, Missions, Particles, World & Audio
    this.updateTraffic(dt, true);
    this.updateRivals(dt);
    this.updateActiveMission(dt, horizSpeed * 3.6);
    this.particles.update(dt);
    this.world.updateDynamicWorld(dt, this.elapsed, this.px, this.pz);

    // Update Chase / Action / Hood Camera
    this.updateDrivingCamera(dt, horizSpeed, isNitroActive, input.steer);

    // Update Procedural Engine Synth Audio
    const speedKmh = horizSpeed * 3.6;
    const { rpmRatio } = this.computeGearAndRpm(speedKmh);
    const driftAudio = isActivelyDrifting ? THREE.MathUtils.clamp(slipSpeed / 18, 0, 1) : 0;
    this.audio.updateDriving(true, rpmRatio, input.throttle, driftAudio, isNitroActive);

    // Flush distance & record updates periodically
    if (this.sessionDistanceAcc >= 0.08 || this.sessionBestDrift > 0 || this.sessionLongestJump > 0) {
      this.callbacks.onDistanceDelta(
        this.sessionDistanceAcc,
        this.sessionBestDrift,
        this.sessionLongestJump,
      );
      this.sessionDistanceAcc = 0;
      this.sessionBestDrift = 0;
      this.sessionLongestJump = 0;
    }
  }

  private resolveWorldCollisions(_dt: number): void {
    const layout = getWorldLayout();
    const carRadius = 2.05;

    // 1. Static architecture & canyon rock colliders
    for (let i = 0; i < layout.colliders.length; i++) {
      const c = layout.colliders[i];
      const dx = this.px - c.x;
      const dz = this.pz - c.z;
      const minDist = carRadius + c.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 0.0001) {
        const dist = Math.sqrt(dSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        this.px += nx * overlap;
        this.pz += nz * overlap;

        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          const impactSpeed = -vn;
          this.vx -= 1.45 * vn * nx;
          this.vz -= 1.45 * vn * nz;
          this.vx *= 0.72;
          this.vz *= 0.72;
          this.onVehicleImpact(impactSpeed);
        }
      }
    }

    // 2. Natural coastal ocean shoreline barrier (East coast x + z*0.25 > 448)
    const coastVal = this.px + this.pz * 0.25;
    if (coastVal > 448) {
      this.px -= (coastVal - 448) * 0.95;
      if (this.vx > 0) this.vx *= -0.35;
      this.showBanner('Coastal Shoreline', 'Stay on solid ground', '#0ea5e9', 1.2);
    }

    // 3. Outer Canyon / Mountain Perimeter (r > 470)
    const r = Math.hypot(this.px, this.pz);
    if (r > 470) {
      const nx = this.px / r;
      const nz = this.pz / r;
      this.px = nx * 470;
      this.pz = nz * 470;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        this.vx -= 1.3 * vn * nx;
        this.vz -= 1.3 * vn * nz;
      }
    }
  }

  private onVehicleImpact(impactSpeedMs: number): void {
    if (impactSpeedMs < 6) return;
    const strength = THREE.MathUtils.clamp(impactSpeedMs / 36, 0.2, 1.0);
    this.shakeIntensity = Math.max(this.shakeIntensity, strength * 0.95);
    this.audio.playImpact(strength);
    this.particles.spawnSparkBurst(this.px, this.py + 0.4, this.pz, Math.round(8 + strength * 12));

    // Brief 45ms hitstop on heavy impacts
    if (impactSpeedMs > 22) {
      this.hitstopTimer = 0.045;
    }

    // Break active drift chain on hard crash
    if (impactSpeedMs > 18) {
      this.driftChainPoints = 0;
      this.driftComboTime = 0;
      this.driftMultiplier = 1;
    }

    // Delivery mission chassis integrity loss
    if (this.activeMission?.def.type === 'delivery') {
      const dmg = Math.round(strength * 24);
      this.activeMission.damageIntegrity = Math.max(0, this.activeMission.damageIntegrity - dmg);
      if (this.activeMission.damageIntegrity < 40) {
        this.finishMission(false, 'Chassis damaged below 40% integrity!');
      }
    }
  }

  private updateTraffic(dt: number, checkCollision: boolean): void {
    const layout = getWorldLayout();
    const curve = layout.highwayCurve;

    for (let i = 0; i < this.traffic.length; i++) {
      const ag = this.traffic[i];
      ag.t = (ag.t + ag.speedT * dt + 1) % 1;
      if (ag.nearMissCooldown > 0) ag.nearMissCooldown -= dt;

      curve.getPointAt(ag.t, _v3A);
      curve.getTangentAt(ag.t, _v3B).normalize();
      _v3C.crossVectors(_v3B, _up).normalize();

      const tx = _v3A.x + _v3C.x * ag.laneOffset;
      const tz = _v3A.z + _v3C.z * ag.laneOffset;
      const ty = baseTerrainHeight(tx, tz, false) + 0.12;
      const rotY = Math.atan2(_v3B.x * ag.dir, _v3B.z * ag.dir);

      ag.mesh.position.set(tx, ty, tz);
      ag.mesh.rotation.set(0, rotY, 0);

      if (checkCollision) {
        const dx = this.px - tx;
        const dz = this.pz - tz;
        const dSq = dx * dx + dz * dz;

        if (dSq < 11.5) {
          // Traffic bump
          const dist = Math.max(0.1, Math.sqrt(dSq));
          const nx = dx / dist;
          const nz = dz / dist;
          this.px += nx * (3.4 - dist);
          this.pz += nz * (3.4 - dist);
          const impact = Math.hypot(this.vx, this.vz) * 0.5;
          this.vx = this.vx * 0.55 + nx * 12;
          this.vz = this.vz * 0.55 + nz * 12;
          this.onVehicleImpact(impact);
        } else if (dSq < 38 && ag.nearMissCooldown <= 0 && Math.hypot(this.vx, this.vz) > 32) {
          ag.nearMissCooldown = 3.5;
          this.nitro = Math.min(100, this.nitro + 9);
          this.showBanner('NEAR MISS', '+9% Nitro Boost', '#06b6d4', 1.2);
        }
      }
    }
  }

  private updateRivals(dt: number): void {
    if (this.rivals.length === 0) return;
    const layout = getWorldLayout();
    const curve = layout.highwayCurve;
    const totalLen = curve.getLength();

    const playerProgress = this.activeMission?.playerRaceProgress ?? 0;

    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      // Subtle rubber-banding keeps races thrilling right to the finish line
      const diff = playerProgress - r.lapProgress;
      const rubberMult = THREE.MathUtils.clamp(1 + diff * 1.4, 0.84, 1.18);
      const speedMs = r.baseSpeedMs * rubberMult;
      const deltaT = (speedMs / totalLen) * dt;
      r.t = (r.t + deltaT) % 1;
      r.lapProgress += deltaT;

      curve.getPointAt(r.t, _v3A);
      curve.getTangentAt(r.t, _v3B).normalize();
      _v3C.crossVectors(_v3B, _up).normalize();

      r.x = _v3A.x + _v3C.x * r.laneOffset;
      r.z = _v3A.z + _v3C.z * r.laneOffset;
      r.y = baseTerrainHeight(r.x, r.z, false) + 0.14;
      r.heading = Math.atan2(_v3B.x, _v3B.z);

      r.rig.root.position.set(r.x, r.y, r.z);
      r.rig.root.rotation.set(0, r.heading, 0);
      r.rig.updateVisuals({
        dt,
        speedMs,
        steerAngle: 0,
        isBraking: false,
        isNitro: rubberMult > 1.08,
        pitchRad: -0.02,
        rollRad: 0,
        isNight: this.timeOfDay === 'night',
        heightAboveGround: 0,
      });

      // Rival-to-player collision bump
      const dx = this.px - r.x;
      const dz = this.pz - r.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < 11.2 && dSq > 0.01) {
        const dist = Math.sqrt(dSq);
        const nx = dx / dist;
        const nz = dz / dist;
        this.px += nx * (3.35 - dist);
        this.pz += nz * (3.35 - dist);
        this.vx += nx * 8;
        this.vz += nz * 8;
        this.onVehicleImpact(14);
      }
    }
  }

  private updateActiveMission(dt: number, speedKmh: number): void {
    const am = this.activeMission;
    if (!am) {
      this.waypointMarker.visible = false;
      this.navArrow.visible = false;
      return;
    }

    am.timeRemaining -= dt;
    if (am.timeRemaining <= 0) {
      this.finishMission(false, 'Time expired before completing objective.');
      return;
    }

    const def = am.def;
    const waypoints = def.waypoints;

    if (def.type === 'drift') {
      this.waypointMarker.visible = false;
      this.navArrow.visible = false;
      const target = def.targetScore ?? 10000;
      if (am.driftScore >= target) {
        this.finishMission(true, `Drift Master! ${Math.round(am.driftScore).toLocaleString()} pts`);
      }
      return;
    }

    if (def.type === 'stunt') {
      // Point marker to nearest un-jumped ramp or loop around ramps
      let closestRamp = STUNT_RAMPS[0];
      let minDist = Infinity;
      for (const wp of waypoints) {
        const d = Math.hypot(wp.x - this.px, wp.z - this.pz);
        if (d < minDist && d > 25) {
          minDist = d;
          closestRamp = { ...STUNT_RAMPS[0], x: wp.x, z: wp.z };
        }
      }
      this.positionWaypointAndArrow(closestRamp.x, closestRamp.z);
      const targetM = def.targetScore ?? 180;
      if (am.stuntMeters >= targetM) {
        this.finishMission(true, `Airtime Champion! ${Math.round(am.stuntMeters)}m total flight`);
      }
      return;
    }

    // Sequential waypoint missions (checkpoint, race, speedtrap, delivery)
    const wp = waypoints[am.waypointIndex];
    if (!wp) return;

    this.positionWaypointAndArrow(wp.x, wp.z);

    // Update race progress smoothly for AI rival position calculation
    if (def.type === 'race') {
      const distToWp = Math.hypot(wp.x - this.px, wp.z - this.pz);
      const frac = THREE.MathUtils.clamp(1 - distToWp / 240, 0, 0.99);
      am.playerRaceProgress = (am.waypointIndex + frac) / waypoints.length;
    }

    const hitRadius = wp.radius ?? 20;
    const dist = Math.hypot(this.px - wp.x, this.pz - wp.z);

    if (dist <= hitRadius) {
      if (def.type === 'speedtrap') {
        const reqSpeed = wp.targetSpeedKmh ?? 180;
        if (speedKmh >= reqSpeed) {
          am.waypointIndex++;
          this.nitro = Math.min(100, this.nitro + 35);
          this.audio.playSpeedTrap();
          this.showBanner(
            `RADAR ${Math.round(speedKmh)} KM/H`,
            `Trap ${am.waypointIndex}/${waypoints.length} Cleared!`,
            '#06b6d4',
            1.9,
          );
          if (am.waypointIndex >= waypoints.length) {
            this.finishMission(true, 'All 4 Hyper-Speed Radars triggered!');
          }
        } else {
          this.showBanner(
            `TOO SLOW (${Math.round(speedKmh)} KM/H)`,
            `Need ${reqSpeed}+ km/h — hit Nitro!`,
            '#ef4444',
            1.5,
          );
        }
      } else {
        // Checkpoint, Race, or Delivery gate cleared
        am.waypointIndex++;
        this.nitro = Math.min(100, this.nitro + 18);
        this.audio.playCheckpoint();

        if (def.type === 'checkpoint') {
          am.timeRemaining = Math.min(def.timeLimitSec, am.timeRemaining + 4);
        }

        if (am.waypointIndex >= waypoints.length) {
          if (def.type === 'race') {
            const pos = this.computeRacePosition();
            if (pos === 1) {
              this.finishMission(true, '1st Place Victory on Solaris Grand Circuit!');
            } else {
              this.finishMission(
                pos <= 2,
                pos <= 2
                  ? `Finished 2nd! Podium secured.`
                  : `Finished ${pos}th — rivals beat you to the line.`,
              );
            }
          } else if (def.type === 'delivery') {
            this.finishMission(
              true,
              `Prototype delivered with ${am.damageIntegrity}% chassis integrity!`,
            );
          } else {
            this.finishMission(
              true,
              `Course completed with ${am.timeRemaining.toFixed(1)}s left!`,
            );
          }
        } else {
          this.showBanner(
            `GATE ${am.waypointIndex} / ${waypoints.length}`,
            def.type === 'checkpoint' ? '+4.0s Bonus Time' : 'Keep Pushing!',
            def.color,
            1.3,
          );
        }
      }
    }
  }

  private positionWaypointAndArrow(wx: number, wz: number): void {
    const wy = baseTerrainHeight(wx, wz, false);
    this.waypointMarker.position.set(wx, wy + 0.1, wz);
    this.waypointMarker.rotation.y = this.elapsed * 0.9;
    this.waypointMarker.visible = true;

    // Floating directional arrow above player car pointing to target waypoint
    this.navArrow.visible = this.cameraMode !== 'hood';
    this.navArrow.position.set(this.px, this.py + 3.15 + Math.sin(this.elapsed * 4) * 0.14, this.pz);
    const angle = Math.atan2(wx - this.px, wz - this.pz);
    this.navArrow.rotation.set(0, angle, 0);
  }

  private computeRacePosition(): number {
    if (!this.activeMission) return 1;
    let pos = 1;
    for (const r of this.rivals) {
      if (r.lapProgress > this.activeMission.playerRaceProgress) pos++;
    }
    return pos;
  }

  private finishMission(success: boolean, reason: string): void {
    const am = this.activeMission;
    if (!am) return;
    const def = am.def;

    let stars = 0;
    if (success) {
      const timeRatio = am.timeRemaining / def.timeLimitSec;
      stars = timeRatio > 0.34 ? 3 : timeRatio > 0.16 ? 2 : 1;
      if (def.type === 'delivery') {
        stars = am.damageIntegrity >= 90 ? 3 : am.damageIntegrity >= 70 ? 2 : 1;
      }
      if (def.type === 'race') {
        const pos = this.computeRacePosition();
        stars = pos === 1 ? 3 : 2;
      }
      this.audio.playMissionComplete();
    } else {
      this.audio.playMissionFailed();
    }

    const creditsEarned = success ? Math.round(def.rewardCredits * (0.7 + stars * 0.15)) : Math.round(def.rewardCredits * 0.15);

    let summaryMetricLabel = 'Time Remaining';
    let summaryMetricValue = `${Math.max(0, am.timeRemaining).toFixed(1)}s`;
    if (def.type === 'drift') {
      summaryMetricLabel = 'Drift Score';
      summaryMetricValue = `${Math.round(am.driftScore).toLocaleString()} pts`;
    } else if (def.type === 'stunt') {
      summaryMetricLabel = 'Total Jump Distance';
      summaryMetricValue = `${Math.round(am.stuntMeters)}m`;
    } else if (def.type === 'delivery') {
      summaryMetricLabel = 'Chassis Integrity';
      summaryMetricValue = `${am.damageIntegrity}%`;
    } else if (def.type === 'race') {
      const pos = this.computeRacePosition();
      summaryMetricLabel = 'Finish Position';
      summaryMetricValue = `${pos}${pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'} / 4`;
    }

    this.activeMission = null;
    this.clearRivals();
    this.waypointMarker.visible = false;
    this.navArrow.visible = false;
    this.setPhase('mission_result');

    this.callbacks.onMissionResult({
      missionId: def.id,
      title: def.title,
      success,
      stars,
      creditsEarned,
      summaryMetricLabel,
      summaryMetricValue,
      reason,
    });
  }

  private updateDrivingCamera(dt: number, speedMs: number, isNitro: boolean, steerInput: number): void {
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);

    // Decay camera shake smoothly
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity * 0.8;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.6;

    if (this.cameraMode === 'hood') {
      this.camera.position.set(
        this.px + sinH * 0.85 + shakeX * 0.35,
        this.py + 1.48 + shakeY * 0.35,
        this.pz + cosH * 0.85,
      );
      this.camera.lookAt(
        this.px + sinH * 36,
        this.py + 1.25,
        this.pz + cosH * 36,
      );
      const targetFov = 70 + Math.min(14, speedMs * 0.16) + (isNitro ? 7 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const dist = this.cameraMode === 'close' ? 6.6 : 9.4;
    const height = this.cameraMode === 'close' ? 2.55 : 3.75;
    const speedPullback = Math.min(2.4, speedMs * 0.03) + (isNitro ? 1.15 : 0);
    const sideSwing = steerInput * 1.15;

    const desiredX = this.px - sinH * (dist + speedPullback) + cosH * sideSwing;
    const desiredZ = this.pz - cosH * (dist + speedPullback) - sinH * sideSwing;
    const groundAtCam = baseTerrainHeight(desiredX, desiredZ, false);
    const desiredY = Math.max(groundAtCam + 1.4, this.py + height);

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, 8.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, 7.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, 8.5, dt);

    const lookX = this.px + sinH * 11;
    const lookY = this.py + 1.45;
    const lookZ = this.pz + cosH * 11;
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, lookX, 12, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, lookY, 12, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, lookZ, 12, dt);

    this.camera.position.set(
      this.camPos.x + shakeX,
      this.camPos.y + shakeY,
      this.camPos.z,
    );
    this.camera.lookAt(this.camLook);

    const baseFov = this.cameraMode === 'close' ? 66 : 61;
    const targetFov = baseFov + Math.min(13, speedMs * 0.16) + (isNitro ? 7.5 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
    this.camera.updateProjectionMatrix();
  }

  private computeGearAndRpm(speedKmh: number): { gear: number; rpmRatio: number } {
    const thresholds = [0, 52, 98, 146, 198, 250, 340];
    let gear = 1;
    for (let g = 1; g <= 6; g++) {
      if (speedKmh >= thresholds[g - 1]) gear = g;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    const ratio = THREE.MathUtils.clamp((speedKmh - low) / Math.max(1, high - low), 0.15, 0.98);
    return { gear, rpmRatio: ratio };
  }

  private emitTelemetry(): void {
    const speedKmh = Math.round(Math.hypot(this.vx, this.vz) * 3.6);
    const { gear, rpmRatio } = this.computeGearAndRpm(speedKmh);

    // Detect nearby World Mission Beacon in Free Roam
    let nearbyBeaconMissionId: string | null = null;
    let nearbyBeaconTitle: string | null = null;
    if (!this.activeMission && this.phase === 'playing') {
      for (const m of MISSIONS) {
        const d = Math.hypot(this.px - m.beaconPos.x, this.pz - m.beaconPos.z);
        if (d < 17) {
          nearbyBeaconMissionId = m.id;
          nearbyBeaconTitle = m.title;
          break;
        }
      }
    }

    // Build active mission HUD readout
    let activeMissionHUD: ActiveMissionHUD | null = null;
    if (this.activeMission) {
      const am = this.activeMission;
      const def = am.def;
      if (def.type === 'drift') {
        activeMissionHUD = {
          missionId: def.id,
          title: def.title,
          type: def.type,
          timeRemaining: am.timeRemaining,
          progressCurrent: Math.round(am.driftScore),
          progressTarget: def.targetScore ?? 10000,
          progressUnit: 'PTS',
          objectiveHint: 'Slide corners to build x5 drift combos',
        };
      } else if (def.type === 'stunt') {
        activeMissionHUD = {
          missionId: def.id,
          title: def.title,
          type: def.type,
          timeRemaining: am.timeRemaining,
          progressCurrent: Math.round(am.stuntMeters),
          progressTarget: def.targetScore ?? 180,
          progressUnit: 'm',
          objectiveHint: 'Hit glowing launch ramps at high speed',
        };
      } else {
        const wp = def.waypoints[am.waypointIndex];
        activeMissionHUD = {
          missionId: def.id,
          title: def.title,
          type: def.type,
          timeRemaining: am.timeRemaining,
          progressCurrent: am.waypointIndex,
          progressTarget: def.waypoints.length,
          progressUnit: def.type === 'speedtrap' ? 'TRAPS' : 'GATES',
          objectiveHint:
            def.type === 'speedtrap' && wp?.targetSpeedKmh
              ? `Target: ${wp.targetSpeedKmh}+ km/h through ${wp.label ?? 'Radar'}`
              : def.type === 'delivery'
                ? 'Keep chassis integrity above 40%'
                : 'Follow the glowing sky beacon & arrow',
          racePosition: def.type === 'race' ? this.computeRacePosition() : undefined,
          raceTotal: def.type === 'race' ? 4 : undefined,
          damageIntegrity: def.type === 'delivery' ? am.damageIntegrity : undefined,
        };
      }
    }

    // Minimap entities
    const minimapEntities: MinimapEntity[] = [];
    if (!this.activeMission) {
      for (const m of MISSIONS) {
        minimapEntities.push({
          x: m.beaconPos.x,
          z: m.beaconPos.z,
          kind: 'beacon',
          color: m.color,
        });
      }
    } else if (this.waypointMarker.visible) {
      minimapEntities.push({
        x: this.waypointMarker.position.x,
        z: this.waypointMarker.position.z,
        kind: 'waypoint',
        color: this.activeMission.def.color,
      });
    }
    for (const r of this.rivals) {
      minimapEntities.push({ x: r.x, z: r.z, kind: 'rival', color: '#ef4444' });
    }
    for (const ramp of STUNT_RAMPS) {
      minimapEntities.push({ x: ramp.x, z: ramp.z, kind: 'ramp', color: '#a855f7' });
    }

    this.callbacks.onTelemetry({
      speedKmh,
      rpmRatio,
      gear,
      nitro: Math.round(this.nitro),
      isNitroActive: this.gatherInput().nitro && this.nitro > 2 && this.phase === 'playing',
      isDrifting: this.isDrifting,
      currentDriftPoints: Math.round(this.driftChainPoints),
      driftMultiplier: this.driftMultiplier,
      airtimeMeters: Math.round(this.currentAirtimeM),
      district: getDistrictName(this.px, this.pz),
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.heading,
      activeMission: activeMissionHUD,
      nearbyBeaconMissionId,
      nearbyBeaconTitle,
      eventBanner: this.eventBanner
        ? {
            text: this.eventBanner.text,
            subtext: this.eventBanner.subtext,
            accent: this.eventBanner.accent,
          }
        : null,
      minimapEntities,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.particles.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
