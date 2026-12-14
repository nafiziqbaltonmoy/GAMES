import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';
import type { PaintFinish, VehicleSpec } from './types';

export interface VehicleRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  paintMaterial: THREE.MeshPhysicalMaterial;
  tailLightMat: THREE.MeshStandardMaterial;
  headLightMat: THREE.MeshStandardMaterial;
  headLightBeams: THREE.Mesh[];
  nitroFlames: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  contactShadow: THREE.Mesh;
  applyPaint: (paint: PaintFinish) => void;
  updateVisuals: (opts: {
    dt: number;
    speedMs: number;
    steerAngle: number;
    isBraking: boolean;
    isNitro: boolean;
    pitchRad: number;
    rollRad: number;
    isNight: boolean;
    heightAboveGround: number;
  }) => void;
}

export function buildVehicleRig(
  spec: VehicleSpec,
  paint: PaintFinish,
  textures: ProceduralTexturePack,
): VehicleRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const isBaja = spec.silhouette === 'baja';
  const isHyper = spec.silhouette === 'hyper';
  const isDrift = spec.silhouette === 'drift';

  const bodyLen = isHyper ? 4.82 : isBaja ? 4.58 : 4.6;
  const bodyWidth = isHyper ? 2.18 : isBaja ? 2.24 : 2.06;
  const rideHeight = isBaja ? 0.56 : 0.34;
  const wheelRadius = isBaja ? 0.54 : 0.41;
  const wheelWidth = isBaja ? 0.4 : 0.32;

  // Photorealistic Automotive Clearcoat Metallic Paint
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paint.hex),
    metalness: paint.metalness,
    roughness: Math.max(0.14, paint.roughness * 0.85),
    clearcoat: paint.clearcoat,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.7,
  });

  // Authentic 2x2 Twill Carbon Fiber Weave (Albedo + Normal Map)
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: textures.carbonMap,
    normalMap: textures.carbonNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.36,
    metalness: 0.25,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
  });

  // Deep Automotive Tinted Windshield Glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#070e1c',
    metalness: 0.15,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.2,
  });

  // Machined Forged Alloy / Brushed Titanium
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e5ebf2',
    metalness: 0.96,
    roughness: 0.12,
    envMapIntensity: 1.75,
  });

  // Ventilated Steel Brake Rotor Disc
  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#8f98a3',
    metalness: 0.88,
    roughness: 0.28,
  });

  // Sculpted Rubber Tire Tread (with procedural tireNormal!)
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#171a21',
    normalMap: textures.tireNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.86,
    metalness: 0.06,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(paint.accentHex),
    roughness: 0.26,
    metalness: 0.7,
  });

  const headLightMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#e0f2fe',
    emissiveIntensity: 1.8,
    roughness: 0.08,
  });

  const tailLightMat = new THREE.MeshStandardMaterial({
    color: '#7f1d1d',
    emissive: '#ef4444',
    emissiveIntensity: 1.35,
    roughness: 0.15,
  });

  // 1. Primary Silhouette: Sculpted Aerodynamic Extruded Chassis
  const profile = new THREE.Shape();
  const hl = bodyLen * 0.5;
  if (isHyper) {
    profile.moveTo(-hl, 0.04);
    profile.lineTo(hl - 0.14, 0.04);
    profile.lineTo(hl, 0.23);
    profile.quadraticCurveTo(hl - 0.55, 0.54, 0.78, 0.61);
    profile.quadraticCurveTo(0.14, 1.02, -0.58, 0.99);
    profile.lineTo(-hl + 0.34, 0.72);
    profile.lineTo(-hl, 0.55);
    profile.closePath();
  } else if (isBaja) {
    profile.moveTo(-hl, 0.08);
    profile.lineTo(hl - 0.12, 0.08);
    profile.lineTo(hl, 0.42);
    profile.lineTo(hl - 0.85, 0.72);
    profile.lineTo(0.45, 1.28);
    profile.lineTo(-0.95, 1.26);
    profile.lineTo(-hl + 0.1, 0.82);
    profile.lineTo(-hl, 0.45);
    profile.closePath();
  } else {
    profile.moveTo(-hl, 0.05);
    profile.lineTo(hl - 0.1, 0.05);
    profile.lineTo(hl, 0.3);
    profile.quadraticCurveTo(hl - 0.6, 0.65, 0.68, 0.68);
    profile.quadraticCurveTo(0.1, 1.12, -0.68, 1.08);
    profile.lineTo(-hl + 0.22, 0.74);
    profile.lineTo(-hl, 0.54);
    profile.closePath();
  }

  const extrudeWidth = bodyWidth * 0.84;
  const chassisGeo = new THREE.ExtrudeGeometry(profile, {
    depth: extrudeWidth,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 12,
  });
  chassisGeo.translate(0, 0, -extrudeWidth * 0.5);
  chassisGeo.rotateY(-Math.PI / 2);

  const chassisMesh = new THREE.Mesh(chassisGeo, paintMaterial);
  chassisMesh.position.y = rideHeight;
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  bodyPivot.add(chassisMesh);

  // 2. Widebody Sculpted Fender Haunches & Side Air Intake Scoops
  const frontFender = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 1.02, 0.42, 1.2),
    paintMaterial,
  );
  frontFender.position.set(0, rideHeight + 0.32, bodyLen * 0.31);
  frontFender.castShadow = true;

  const rearFender = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * (isDrift || isHyper ? 1.09 : 1.04), 0.48, 1.36),
    paintMaterial,
  );
  rearFender.position.set(0, rideHeight + 0.36, -bodyLen * 0.3);
  rearFender.castShadow = true;

  // Recessed side carbon cooling ducts
  const intakeGeo = new THREE.BoxGeometry(bodyWidth * 1.01, 0.24, 0.72);
  const sideIntakes = new THREE.Mesh(intakeGeo, carbonMat);
  sideIntakes.position.set(0, rideHeight + 0.34, -0.35);

  // Aerodynamic Wing Mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.24, 0.12, 0.22);
  const mirrorL = new THREE.Mesh(mirrorGeo, carbonMat);
  mirrorL.position.set(-bodyWidth * 0.52, rideHeight + 0.74, 0.55);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = bodyWidth * 0.52;

  bodyPivot.add(frontFender, rearFender, sideIntakes, mirrorL, mirrorR);

  // 3. Tinted Reflective Glass Cabin Canopy + Carbon Hood Vent + Front Grille
  const canopyLen = isBaja ? 1.85 : 2.18;
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.74, isBaja ? 0.56 : 0.46, canopyLen),
    glassMat,
  );
  canopy.position.set(0, rideHeight + (isBaja ? 0.92 : 0.82), isHyper ? 0.08 : -0.14);

  const hoodVent = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.44, 0.07, 0.98),
    carbonMat,
  );
  hoodVent.position.set(0, rideHeight + (isBaja ? 0.72 : 0.62), bodyLen * 0.24);
  hoodVent.rotation.x = 0.11;

  const frontGrille = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.68, 0.22, 0.14),
    carbonMat,
  );
  frontGrille.position.set(0, rideHeight + 0.2, hl - 0.03);
  bodyPivot.add(canopy, hoodVent, frontGrille);

  // 4. Twill Carbon Front Splitter, Side Skirts & Finned Rear Diffuser
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 1.05, 0.09, 0.6),
    carbonMat,
  );
  splitter.position.set(0, rideHeight + 0.04, hl - 0.12);

  const skirtGeo = new THREE.BoxGeometry(0.14, 0.13, bodyLen * 0.56);
  const leftSkirt = new THREE.Mesh(skirtGeo, carbonMat);
  leftSkirt.position.set(-bodyWidth * 0.5, rideHeight + 0.08, 0);
  const rightSkirt = leftSkirt.clone();
  rightSkirt.position.x = bodyWidth * 0.5;

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.94, 0.25, 0.44),
    carbonMat,
  );
  diffuser.position.set(0, rideHeight + 0.14, -hl + 0.12);
  bodyPivot.add(splitter, leftSkirt, rightSkirt, diffuser);

  // 5. Rear Carbon GT Wing Spoiler (or Baja Lightbar)
  if (!isBaja) {
    const wingSpan = isDrift ? bodyWidth * 1.12 : isHyper ? bodyWidth * 1.08 : bodyWidth * 0.98;
    const wingY = rideHeight + (isDrift ? 1.18 : 1.02);
    const wingZ = -hl + 0.22;
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(wingSpan, 0.075, 0.38), carbonMat);
    wingBlade.position.set(0, wingY, wingZ);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;

    const strutGeo = new THREE.BoxGeometry(0.07, 0.42, 0.22);
    const leftStrut = new THREE.Mesh(strutGeo, carbonMat);
    leftStrut.position.set(-wingSpan * 0.28, wingY - 0.2, wingZ + 0.04);
    const rightStrut = leftStrut.clone();
    rightStrut.position.x = wingSpan * 0.28;

    const endplateGeo = new THREE.BoxGeometry(0.055, 0.28, 0.45);
    const leftPlate = new THREE.Mesh(endplateGeo, paintMaterial);
    leftPlate.position.set(-wingSpan * 0.5, wingY - 0.02, wingZ);
    const rightPlate = leftPlate.clone();
    rightPlate.position.x = wingSpan * 0.5;

    bodyPivot.add(wingBlade, leftStrut, rightStrut, leftPlate, rightPlate);
  } else {
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.18), headLightMat);
    lightBar.position.set(0, rideHeight + 1.32, 0.35);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 1.2), carbonMat);
    rack.position.set(0, rideHeight + 1.28, -0.3);
    bodyPivot.add(lightBar, rack);
  }

  // 6. Signature LED Headlight Blades, Volumetric Headlight Beams & Taillight Bar
  const hlGeo = new THREE.BoxGeometry(0.48, 0.1, 0.24);
  const hlLeft = new THREE.Mesh(hlGeo, headLightMat);
  hlLeft.position.set(-bodyWidth * 0.32, rideHeight + 0.38, hl - 0.12);
  hlLeft.rotation.y = 0.18;
  const hlRight = new THREE.Mesh(hlGeo, headLightMat);
  hlRight.position.set(bodyWidth * 0.32, rideHeight + 0.38, hl - 0.12);
  hlRight.rotation.y = -0.18;

  // Subtle volumetric light beam cones for night/sunset realism
  const beamGeo = new THREE.ConeGeometry(2.4, 14, 12, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 7.2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(-bodyWidth * 0.32, rideHeight + 0.35, hl - 0.05);
  beamL.rotation.x = 0.05;
  const beamR = beamL.clone();
  beamR.position.x = bodyWidth * 0.32;
  const headLightBeams = [beamL, beamR];

  const tailBar = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.88, 0.13, 0.12),
    tailLightMat,
  );
  tailBar.position.set(0, rideHeight + 0.5, -hl - 0.02);

  // Rear license plate detail
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.16, 0.04),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 }),
  );
  plate.position.set(0, rideHeight + 0.32, -hl - 0.02);

  bodyPivot.add(hlLeft, hlRight, beamL, beamR, tailBar, plate);

  // 7. Quad / Twin Chrome Exhaust Tips + Dynamic Nitro Flame Cones
  const exhaustGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.32, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.15, 1.5, 10);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.8);
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const nitroFlames: THREE.Mesh[] = [];
  for (const ex of [-0.44, 0.44]) {
    const tip = new THREE.Mesh(exhaustGeo, chromeMat);
    tip.position.set(ex, rideHeight + 0.16, -hl - 0.06);
    bodyPivot.add(tip);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, rideHeight + 0.16, -hl - 0.12);
    flame.visible = false;
    bodyPivot.add(flame);
    nitroFlames.push(flame);
  }

  // 8. Four Detailed Wheel Assemblies (Treaded Tire + Brake Rotor + Caliper + Forged 5-Spoke Rim)
  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Object3D[] = [];
  const wheelPositions: Array<{ x: number; z: number; isFront: boolean }> = [
    { x: -bodyWidth * 0.49, z: bodyLen * 0.31, isFront: true },
    { x: bodyWidth * 0.49, z: bodyLen * 0.31, isFront: true },
    { x: -bodyWidth * 0.51, z: -bodyLen * 0.3, isFront: false },
    { x: bodyWidth * 0.51, z: -bodyLen * 0.3, isFront: false },
  ];

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(
    wheelRadius * 0.68,
    wheelRadius * 0.68,
    wheelWidth + 0.015,
    18,
  );
  rimGeo.rotateZ(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(
    wheelRadius * 0.56,
    wheelRadius * 0.56,
    0.05,
    16,
  );
  rotorGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.035, wheelRadius * 1.18, 0.07);
  const caliperGeo = new THREE.BoxGeometry(0.12, wheelRadius * 0.48, 0.19);

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wheelRadius, wp.z);

    // Non-spinning brake rotor & painted performance caliper
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wp.x < 0 ? 0.04 : -0.04, 0.06, -0.14);
    pivot.add(rotor, caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    const spoke1 = new THREE.Mesh(spokeGeo, chromeMat);
    const spoke2 = new THREE.Mesh(spokeGeo, chromeMat);
    spoke2.rotation.x = Math.PI / 3;
    const spoke3 = new THREE.Mesh(spokeGeo, chromeMat);
    spoke3.rotation.x = (2 * Math.PI) / 3;
    spinGroup.add(tire, rim, spoke1, spoke2, spoke3);

    pivot.add(spinGroup);
    root.add(pivot);
    wheelMeshes.push(spinGroup);
    if (wp.isFront) frontWheelPivots.push(pivot);
  }

  // 9. Grounded Soft Radial Contact Shadow Plane
  const shadowGeo = new THREE.PlaneGeometry(bodyWidth * 1.52, bodyLen * 1.26);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.06;
  root.add(contactShadow);

  const applyPaint = (nextPaint: PaintFinish) => {
    paintMaterial.color.set(nextPaint.hex);
    paintMaterial.metalness = nextPaint.metalness;
    paintMaterial.roughness = Math.max(0.14, nextPaint.roughness * 0.85);
    paintMaterial.clearcoat = nextPaint.clearcoat;
    caliperMat.color.set(nextPaint.accentHex);
  };

  let spinAngle = 0;
  const updateVisuals: VehicleRig['updateVisuals'] = ({
    dt,
    speedMs,
    steerAngle,
    isBraking,
    isNitro,
    pitchRad,
    rollRad,
    isNight,
    heightAboveGround,
  }) => {
    spinAngle += (speedMs / wheelRadius) * dt;
    for (let i = 0; i < wheelMeshes.length; i++) {
      wheelMeshes[i].rotation.x = spinAngle;
    }
    for (let i = 0; i < frontWheelPivots.length; i++) {
      frontWheelPivots[i].rotation.y = steerAngle;
    }

    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, pitchRad, 9, dt);
    bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, rollRad, 9, dt);

    tailLightMat.emissiveIntensity = isBraking ? 3.5 : isNight ? 2.1 : 1.2;
    headLightMat.emissiveIntensity = isNight ? 3.4 : 1.4;

    beamMat.opacity = isNight ? 0.16 : 0.035;
    for (let i = 0; i < headLightBeams.length; i++) {
      headLightBeams[i].visible = isNight;
    }

    for (let i = 0; i < nitroFlames.length; i++) {
      const f = nitroFlames[i];
      f.visible = isNitro;
      if (isNitro) {
        f.scale.set(1, 1, 0.85 + Math.random() * 0.45);
      }
    }

    const groundFade = THREE.MathUtils.clamp(1 - heightAboveGround / 12, 0.1, 1);
    shadowMat.opacity = 0.78 * groundFade;
    contactShadow.position.y = Math.max(-heightAboveGround + 0.08, -8);
  };

  return {
    root,
    bodyPivot,
    paintMaterial,
    tailLightMat,
    headLightMat,
    headLightBeams,
    nitroFlames,
    frontWheelPivots,
    wheelMeshes,
    contactShadow,
    applyPaint,
    updateVisuals,
  };
}

/**
 * Realistic composite highway traffic sedan with clearcoat body & glass.
 */
export function buildTrafficCar(
  colorHex: string,
  textures: ProceduralTexturePack,
): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.62,
    roughness: 0.26,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#0c1526',
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#171a21',
    normalMap: textures.tireNormal,
    roughness: 0.88,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.85,
    roughness: 0.2,
  });
  const tail = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 1.6,
  });
  const head = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: '#fef3c7',
    emissiveIntensity: 1.4,
  });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.62, 4.35), paint);
  lower.position.y = 0.64;
  lower.castShadow = true;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 2.15), glass);
  cabin.position.set(0, 1.18, -0.15);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 1.78), paint);
  roof.position.set(0, 1.48, -0.18);

  const hl = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.14, 0.1), head);
  hl.position.set(0, 0.7, 2.18);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 0.1), tail);
  tl.position.set(0, 0.72, -2.18);

  const wheelGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.25, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.26, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const wheelCoords: [number, number][] = [
    [-0.96, 1.36],
    [0.96, 1.36],
    [-0.96, -1.36],
    [0.96, -1.36],
  ];
  for (const [wx, wz] of wheelCoords) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, 0.37, wz);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, 0.37, wz);
    g.add(w, r);
  }

  const shadowGeo = new THREE.PlaneGeometry(2.55, 4.85);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  shadow.position.y = 0.05;

  g.add(lower, cabin, roof, hl, tl, shadow);
  return g;
}
