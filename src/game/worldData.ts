import * as THREE from 'three';

export interface StuntRampDef {
  id: string;
  x: number;
  z: number;
  heading: number; // radians, direction of launch (+sin(h), +cos(h))
  width: number;
  length: number;
  height: number;
  label: string;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  kind: 'building' | 'rock' | 'prop';
}

export interface WorldLayout {
  highwayCurve: THREE.CatmullRomCurve3;
  highwaySamples: THREE.Vector3[];
  highwayTangents: THREE.Vector3[];
  highwayWidth: number;
  crossRoadWidth: number;
  ramps: StuntRampDef[];
  colliders: CircleCollider[];
  worldRadius: number;
}

// Grand Coastal-Canyon-Harbor Highway Loop Control Points (counter-clockwise around map)
const HIGHWAY_CONTROL_POINTS: [number, number][] = [
  [-30, 342],
  [165, 335],
  [335, 235],
  [396, 45],
  [362, -165],
  [235, -318],
  [45, -372],
  [-155, -342],
  [-320, -210],
  [-380, -10],
  [-345, 185],
  [-215, 308],
];

// 6 Mega Stunt Ramps across the open world
export const STUNT_RAMPS: StuntRampDef[] = [
  {
    id: 'ramp_boulevard',
    x: 0,
    z: 120,
    heading: 0,
    width: 12,
    length: 26,
    height: 5.2,
    label: 'Boulevard Launch',
  },
  {
    id: 'ramp_marina',
    x: 185,
    z: 0,
    heading: Math.PI * 0.5,
    width: 12,
    length: 26,
    height: 5.5,
    label: 'Marina Jump',
  },
  {
    id: 'ramp_harbor',
    x: 0,
    z: -170,
    heading: Math.PI,
    width: 12,
    length: 28,
    height: 5.8,
    label: 'Harbor Vault',
  },
  {
    id: 'ramp_canyon',
    x: -190,
    z: 20,
    heading: -Math.PI * 0.5,
    width: 13,
    length: 28,
    height: 6.2,
    label: 'Canyon Mesa Jump',
  },
  {
    id: 'ramp_bay_highway',
    x: 360,
    z: 140,
    heading: Math.PI * 0.85,
    width: 11,
    length: 24,
    height: 4.6,
    label: 'Emerald Bay Kicker',
  },
  {
    id: 'ramp_plaza_east',
    x: 92,
    z: 225,
    heading: Math.PI * 0.25,
    width: 11,
    length: 24,
    height: 4.8,
    label: 'Sunset Plaza Ramp',
  },
];

let cachedLayout: WorldLayout | null = null;

export function getWorldLayout(): WorldLayout {
  if (cachedLayout) return cachedLayout;

  const pts3 = HIGHWAY_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const highwayCurve = new THREE.CatmullRomCurve3(pts3, true, 'catmullrom', 0.5);

  const sampleCount = 240;
  const highwaySamples: THREE.Vector3[] = [];
  const highwayTangents: THREE.Vector3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const p = highwayCurve.getPointAt(t);
    p.y = baseTerrainHeight(p.x, p.z, true);
    highwaySamples.push(p);
    highwayTangents.push(highwayCurve.getTangentAt(t).normalize());
  }

  // Re-bake exact Y into curve control points for silky road geometry
  const refinedPts = HIGHWAY_CONTROL_POINTS.map(
    ([x, z]) => new THREE.Vector3(x, baseTerrainHeight(x, z, true), z),
  );
  const refinedCurve = new THREE.CatmullRomCurve3(refinedPts, true, 'catmullrom', 0.5);

  cachedLayout = {
    highwayCurve: refinedCurve,
    highwaySamples,
    highwayTangents,
    highwayWidth: 24,
    crossRoadWidth: 18,
    ramps: STUNT_RAMPS,
    colliders: [],
    worldRadius: 560,
  };
  return cachedLayout;
}

/**
 * Smooth rolling open-world heightfield.
 * Keeps highway and cross-boulevards cleanly graded while sculpting coastal cliffs,
 * canyon mesas, and ocean shelf naturally around the perimeter.
 */
export function baseTerrainHeight(x: number, z: number, forceRoadLevel = false): number {
  const distFromCenter = Math.hypot(x, z);

  // Subtle canyon elevation rise in the western/northwestern quadrant
  const canyonInfluence = THREE.MathUtils.smoothstep(-x, 120, 420);
  const gentleHills =
    Math.sin(x * 0.008) * Math.cos(z * 0.008) * 3.8 +
    Math.sin(x * 0.017 + 1.2) * Math.sin(z * 0.014) * 2.1;

  // Road height profile: smooth gentle canyon climb up to 7.5m, flat 0m along coast/downtown
  const roadElevation = canyonInfluence * 7.5;
  if (forceRoadLevel) {
    return roadElevation;
  }

  // Compute road proximity mask so terrain flattens cleanly right under the roads
  const roadBlend = getRoadFlatnessMask(x, z);

  // Coastal ocean basin on the far East / Southeast side (x > 435)
  const oceanDrop = THREE.MathUtils.smoothstep(x + z * 0.25, 445, 520) * -6.5;

  // Natural perimeter mountain / canyon rim outside the playable ring (dist > 445, non-ocean)
  const rimStart = 445;
  let outerRim = 0;
  if (distFromCenter > rimStart && x + z * 0.25 < 440) {
    const rimT = THREE.MathUtils.clamp((distFromCenter - rimStart) / 180, 0, 1);
    const ridged =
      Math.abs(Math.sin(x * 0.019) * Math.cos(z * 0.017)) * 34 +
      Math.sin(x * 0.009 - z * 0.011) * 14;
    outerRim = rimT * rimT * (44 + ridged);
  }

  // Interior mesa mounds (avoiding central plaza and cross-roads)
  const centerPlazaClear = THREE.MathUtils.smoothstep(distFromCenter, 55, 130);
  const interiorVariation = (gentleHills + canyonInfluence * 12) * centerPlazaClear;

  const rawTerrain = Math.max(-5.5, roadElevation + interiorVariation + oceanDrop + outerRim);
  return THREE.MathUtils.lerp(rawTerrain, roadElevation, roadBlend);
}

/**
 * Returns 1.0 directly on roads/plaza, smoothly tapering to 0.0 off-road.
 */
export function getRoadFlatnessMask(x: number, z: number): number {
  let mask = 0;

  // Central Drift/Stunt Plaza (r <= 58)
  const centerDist = Math.hypot(x, z);
  if (centerDist < 85) {
    mask = Math.max(mask, 1 - THREE.MathUtils.smoothstep(centerDist, 48, 85));
  }

  // North-South Cross Boulevard (x near 0, z between -375 and 345)
  if (z > -385 && z < 355) {
    const dx = Math.abs(x);
    if (dx < 30) {
      mask = Math.max(mask, 1 - THREE.MathUtils.smoothstep(dx, 13, 30));
    }
  }

  // East-West Promenade (z near 0, x between -385 and 395)
  if (x > -390 && x < 405) {
    const dz = Math.abs(z);
    if (dz < 30) {
      mask = Math.max(mask, 1 - THREE.MathUtils.smoothstep(dz, 13, 30));
    }
  }

  // Approximate distance to the Grand Highway Loop (elliptical ring r ~ 360-395)
  const approxDistToRing = getDistanceToHighwayApprox(x, z);
  if (approxDistToRing < 38) {
    mask = Math.max(mask, 1 - THREE.MathUtils.smoothstep(approxDistToRing, 16, 38));
  }

  return mask;
}

/**
 * Fast closest distance to sampled highway loop.
 */
export function getDistanceToHighwayApprox(x: number, z: number): number {
  const layout = cachedLayout;
  if (!layout) {
    // Analytic fallback during initial bootstrap
    const rx = x / 382;
    const rz = z / 358;
    const r = Math.hypot(rx, rz);
    return Math.abs(r - 1) * 370;
  }
  const samples = layout.highwaySamples;
  let minSq = Infinity;
  // Step by 2 for blazing speed (120 points ~ 20m spacing)
  for (let i = 0; i < samples.length; i += 2) {
    const dx = x - samples[i].x;
    const dz = z - samples[i].z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

/**
 * Returns surface height including any stunt ramp deck the car is currently driving over!
 */
export function sampleDriveSurface(x: number, z: number): {
  height: number;
  isAsphalt: boolean;
  onRamp: StuntRampDef | null;
  rampSlopeAngle: number;
} {
  const baseH = baseTerrainHeight(x, z, false);
  const roadMask = getRoadFlatnessMask(x, z);
  const isAsphalt = roadMask > 0.55;

  // Check stunt ramps
  for (let i = 0; i < STUNT_RAMPS.length; i++) {
    const r = STUNT_RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    if (dx * dx + dz * dz > (r.length * 0.75) ** 2 + (r.width * 0.75) ** 2) continue;

    // Transform into ramp local space (forward along heading)
    const sinH = Math.sin(r.heading);
    const cosH = Math.cos(r.heading);
    const localForward = dx * sinH + dz * cosH;
    const localRight = dx * cosH - dz * sinH;

    if (
      Math.abs(localRight) <= r.width * 0.52 &&
      localForward >= -r.length * 0.5 &&
      localForward <= r.length * 0.5
    ) {
      const t = (localForward + r.length * 0.5) / r.length; // 0 at base, 1 at launch lip
      const rampBaseY = baseTerrainHeight(r.x, r.z, false);
      const rampY = rampBaseY + t * t * r.height * 0.35 + t * r.height * 0.65;
      const slopeAngle = Math.atan2(r.height, r.length);
      return {
        height: Math.max(baseH, rampY),
        isAsphalt: true,
        onRamp: r,
        rampSlopeAngle: slopeAngle,
      };
    }
  }

  return {
    height: isAsphalt ? baseH + 0.08 : baseH,
    isAsphalt,
    onRamp: null,
    rampSlopeAngle: 0,
  };
}

export function getDistrictName(x: number, z: number): string {
  if (Math.hypot(x, z) < 115) return 'Solaris Central Plaza';
  if (z > 140 && x > -160) return 'Sunset Boulevard';
  if (x > 165 && z >= -200) return 'Emerald Bay Coast';
  if (z < -170) return 'Apex Harbor & Viaduct';
  if (x < -160) return 'Red Rock Canyon';
  return 'Riviera Promenade';
}
