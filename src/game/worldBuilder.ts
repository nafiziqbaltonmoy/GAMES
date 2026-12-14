import * as THREE from 'three';
import { MISSIONS } from './catalog';
import type { ProceduralTexturePack } from './textures';
import type { TimeOfDay } from './types';
import {
  baseTerrainHeight,
  getDistanceToHighwayApprox,
  getRoadFlatnessMask,
  getWorldLayout,
  STUNT_RAMPS,
} from './worldData';

export interface BuiltWorld {
  root: THREE.Group;
  skyMesh: THREE.Mesh;
  skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uCloudLightColor: { value: THREE.Color };
    uCloudShadowColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
    uTime: { value: number };
  };
  waterTimeUniform: { value: number };
  windTurbineRotors: THREE.Object3D[];
  lighthouseBeam: THREE.Object3D;
  missionBeacons: Map<string, THREE.Group>;
  streetLampMat: THREE.MeshStandardMaterial;
  buildingMat: THREE.MeshStandardMaterial;
  roadMat: THREE.MeshStandardMaterial;
  setTimeOfDay: (
    tod: TimeOfDay,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    scene: THREE.Scene,
  ) => void;
  updateDynamicWorld: (dt: number, elapsed: number, playerX: number, playerZ: number) => void;
}

export function buildOpenWorld(
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
): BuiltWorld {
  const layout = getWorldLayout();
  layout.colliders = [];
  const root = new THREE.Group();

  // =========================================================================
  // 1. ATMOSPHERIC SKY DOME WITH RAYLEIGH/MIE SCATTERING + DRIFTING CLOUDS
  // =========================================================================
  const skyUniforms = {
    uTopColor: { value: new THREE.Color('#193664') },
    uMidColor: { value: new THREE.Color('#5a7da8') },
    uHorizonColor: { value: new THREE.Color('#f4a26c') },
    uSunColor: { value: new THREE.Color('#fff1cc') },
    uCloudLightColor: { value: new THREE.Color('#ffd3a8') },
    uCloudShadowColor: { value: new THREE.Color('#525b78') },
    uSunDir: { value: new THREE.Vector3(0.6, 0.2, -0.77).normalize() },
    uNightFactor: { value: 0.0 },
    uTime: { value: 0.0 },
  };
  const skyGeo = new THREE.SphereGeometry(1320, 36, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uCloudLightColor;
      uniform vec3 uCloudShadowColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbmCloud(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.03 + vec2(1.7, 9.2);
          a *= 0.48;
        }
        return v;
      }

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Multi-band Rayleigh sky gradient
        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uTopColor, smoothstep(0.22, 0.88, h));

        // Mie forward scattering solar halo + crisp sun disc
        vec3 sDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sDir), 0.0);
        float horizonHaze = pow(1.0 - h, 4.5);
        sky += uSunColor * pow(sunDot, 7.0) * 0.32 * (1.0 - uNightFactor * 0.72);
        sky += uSunColor * pow(sunDot, 48.0) * 0.55 * (1.0 - uNightFactor * 0.6);
        sky += uSunColor * smoothstep(0.9975, 0.9994, sunDot) * (1.85 - uNightFactor * 0.8);
        sky = mix(sky, uHorizonColor * 1.06, horizonHaze * 0.35);

        // Layered drifting cumulus/cirrus clouds projected onto upper sky dome
        if (dir.y > 0.035) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45;
          cloudUv += vec2(uTime * 0.0085, uTime * 0.0032);
          float c1 = fbmCloud(cloudUv);
          float c2 = fbmCloud(cloudUv * 2.2 - vec2(uTime * 0.005, 0.0));
          float density = smoothstep(0.46, 0.76, c1 * 0.72 + c2 * 0.28);
          float horizonFade = smoothstep(0.035, 0.22, dir.y);
          density *= horizonFade * (1.0 - uNightFactor * 0.45);

          // Cloud self-lighting toward sun direction
          float lit = clamp(0.35 + pow(sunDot, 2.5) * 0.75 + (c2 - 0.4) * 0.6, 0.0, 1.0);
          vec3 cloudCol = mix(uCloudShadowColor, uCloudLightColor, lit);
          sky = mix(sky, cloudCol, density * 0.82);
        }

        // Crisp starfield at night
        if (uNightFactor > 0.15 && dir.y > 0.08) {
          vec3 grid = floor(dir * 290.0);
          float s = hash3(grid);
          if (s > 0.9968) {
            float twinkle = 0.7 + 0.3 * sin(uTime * 2.0 + s * 90.0);
            sky += vec3(0.88, 0.94, 1.0) * uNightFactor * twinkle * smoothstep(0.08, 0.35, dir.y);
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyMesh);

  // =========================================================================
  // 2. SLOPE-AWARE REALISTIC BIOME TERRAIN WITH NORMAL & MICRO-DETAIL MAPS
  // =========================================================================
  const terrainSize = 1580;
  const terrainSegs = 156;
  const terGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terGeo.rotateX(-Math.PI / 2);

  const posAttr = terGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, baseTerrainHeight(vx, vz, false));
  }
  terGeo.computeVertexNormals();

  // Slope-aware realistic biome coloring (uses real vertex normal Y for rock cliff exposures!)
  const normAttr = terGeo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const cMeadowDark = new THREE.Color('#3c5938');
  const cMeadowWarm = new THREE.Color('#5a6f3d');
  const cDrySand = new THREE.Color('#d2ba8e');
  const cWetSand = new THREE.Color('#8c7856');
  const cCanyonSand = new THREE.Color('#aa6342');
  const cCliffRock = new THREE.Color('#6b5344');
  const cCanyonCliff = new THREE.Color('#803e28');
  const cRoadShoulder = new THREE.Color('#5f6260');
  const cTemp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const ny = normAttr.getY(i); // 1 = flat, < 0.85 = steep cliff
    const slopeRock = THREE.MathUtils.smoothstep(1 - ny, 0.08, 0.34);

    // Organic low-frequency meadow patch variation
    const patch = Math.sin(vx * 0.015) * Math.cos(vz * 0.013) * 0.5 + 0.5;
    cTemp.copy(cMeadowDark).lerp(cMeadowWarm, patch);

    // Red Rock Canyon western transition
    const canyonW = THREE.MathUtils.smoothstep(-vx, 70, 275);
    cTemp.lerp(cCanyonSand, canyonW);

    // Steep slopes expose sedimentary rock cliffs
    const rockCol = canyonW > 0.45 ? cCanyonCliff : cCliffRock;
    cTemp.lerp(rockCol, slopeRock * 0.9);
    if (vy > 18) {
      cTemp.lerp(rockCol, THREE.MathUtils.clamp((vy - 18) / 22, 0, 0.72));
    }

    // Coastal beach sand & wet shoreline near Emerald Bay ocean
    const beachW = THREE.MathUtils.smoothstep(vx + vz * 0.22, 345, 435);
    cTemp.lerp(cDrySand, beachW);
    if (vy < 0.8 && beachW > 0.25) {
      cTemp.lerp(cWetSand, THREE.MathUtils.clamp((0.8 - vy) / 2.2, 0, 0.85));
    }

    // Gravel / concrete verge around plaza & highways
    const roadMask = getRoadFlatnessMask(vx, vz);
    cTemp.lerp(cRoadShoulder, roadMask * 0.65);

    colors[i * 3] = cTemp.r;
    colors[i * 3 + 1] = cTemp.g;
    colors[i * 3 + 2] = cTemp.b;
  }
  terGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.93,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // =========================================================================
  // 3. PHOTOREALISTIC SHIMMERING COASTAL OCEAN + MARINA PIER & LUXURY YACHTS
  // =========================================================================
  const waterTimeUniform = { value: 0 };
  const oceanGeo = new THREE.PlaneGeometry(1650, 2100, 56, 56);
  oceanGeo.rotateX(-Math.PI / 2);

  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0a5268'),
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.09,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.85,
    transparent: true,
    opacity: 0.94,
  });

  if (!isSoftwareGl) {
    oceanMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = waterTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.y += sin(position.x * 0.055 + uWaterTime * 1.35) * 0.26
                          + cos(position.z * 0.048 + uWaterTime * 1.05) * 0.22;`,
        );
    };
  }
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(1210, -1.6, 50);
  oceanMesh.receiveShadow = true;
  root.add(oceanMesh);

  // Emerald Bay Concrete & Timber Marina Pier + Docked Luxury Yachts
  const pierGroup = buildMarinaPierAndYachts(textures);
  pierGroup.position.set(446, -1.2, 62);
  root.add(pierGroup);

  // =========================================================================
  // 4. WEATHERED PBR ASPHALT HIGHWAY + CROSS BOULEVARDS + GUARDRAILS + SIGNS
  // =========================================================================
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.74,
    metalness: 0.08,
    envMapIntensity: 1.1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const highwayMesh = buildRoadRibbon(layout.highwayCurve, 280, layout.highwayWidth, roadMat);
  highwayMesh.receiveShadow = true;
  root.add(highwayMesh);

  // North-South & East-West Boulevards
  const nsPts: THREE.Vector3[] = [];
  for (let z = -370; z <= 345; z += 35) {
    nsPts.push(new THREE.Vector3(0, baseTerrainHeight(0, z, false), z));
  }
  const nsCurve = new THREE.CatmullRomCurve3(nsPts, false);
  const nsRoad = buildRoadRibbon(nsCurve, 74, layout.crossRoadWidth, roadMat);
  nsRoad.receiveShadow = true;
  root.add(nsRoad);

  const ewPts: THREE.Vector3[] = [];
  for (let x = -380; x <= 394; x += 35) {
    ewPts.push(new THREE.Vector3(x, baseTerrainHeight(x, 0, false), 0));
  }
  const ewCurve = new THREE.CatmullRomCurve3(ewPts, false);
  const ewRoad = buildRoadRibbon(ewCurve, 74, layout.crossRoadWidth, roadMat);
  ewRoad.receiveShadow = true;
  root.add(ewRoad);

  // Concrete & Asphalt Central Solaris Plaza Roundabout
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.84,
    metalness: 0.06,
  });
  const plazaPad = new THREE.Mesh(
    new THREE.CylinderGeometry(52, 54, 0.36, 48),
    new THREE.MeshStandardMaterial({
      color: '#343a44',
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.72,
      metalness: 0.08,
    }),
  );
  plazaPad.position.set(0, baseTerrainHeight(0, 0, false) - 0.05, 0);
  plazaPad.receiveShadow = true;
  root.add(plazaPad);

  // Central Plaza Landscaped Concrete Fountain Island (visual centerpiece)
  const islandCurb = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 14.2, 0.65, 32), concreteMat);
  islandCurb.position.set(0, baseTerrainHeight(0, 0, false) + 0.3, 0);
  islandCurb.receiveShadow = true;
  root.add(islandCurb);
  layout.colliders.push({ x: 0, z: 0, radius: 13.8, kind: 'prop' });

  const fountainPool = new THREE.Mesh(
    new THREE.CylinderGeometry(11.6, 11.6, 0.52, 32),
    new THREE.MeshPhysicalMaterial({
      color: '#0e7490',
      normalMap: textures.waterNormal,
      roughness: 0.08,
      clearcoat: 1.0,
    }),
  );
  fountainPool.position.set(0, baseTerrainHeight(0, 0, false) + 0.45, 0);
  root.add(fountainPool);

  // Highway W-Beam Metallic Guardrails along Outer Coastal & Canyon Highway Edges
  addHighwayGuardrails(root, layout.highwaySamples, layout.highwayTangents, layout.highwayWidth);

  // Realistic Overhead Highway Gantries (Start/Finish + Coastal Sign Gantry)
  const gantry = buildFinishGantry(textures);
  gantry.position.set(0, baseTerrainHeight(0, 340, true), 340);
  gantry.rotation.y = Math.PI * 0.5;
  root.add(gantry);

  const coastalSign = buildHighwaySignGantry(textures.highwaySignMap);
  coastalSign.position.set(392, baseTerrainHeight(392, 18, true), 18);
  coastalSign.rotation.y = 0.05;
  root.add(coastalSign);

  // =========================================================================
  // 5. PHOTOREALISTIC GLASS SKYSCRAPERS WITH NORMAL & EMISSIVE WINDOWS
  // =========================================================================
  const buildingMat = new THREE.MeshStandardMaterial({
    map: textures.buildingFacade,
    normalMap: textures.buildingNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.34,
    roughness: 0.22,
    metalness: 0.62,
    envMapIntensity: 1.45,
  });
  const trimAccentMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    emissive: '#f59e0b',
    emissiveIntensity: 0.42,
    roughness: 0.28,
    metalness: 0.78,
  });

  const towerSpecs: Array<{ x: number; z: number; w: number; d: number; h: number }> = [
    { x: 96, z: 262, w: 26, d: 24, h: 78 },
    { x: 148, z: 246, w: 22, d: 28, h: 106 },
    { x: 205, z: 220, w: 28, d: 24, h: 66 },
    { x: 64, z: 185, w: 22, d: 22, h: 88 },
    { x: 132, z: 150, w: 30, d: 24, h: 118 },
    { x: 235, z: 135, w: 26, d: 26, h: 60 },
    { x: -78, z: 240, w: 24, d: 26, h: 80 },
    { x: -138, z: 205, w: 28, d: 24, h: 96 },
    { x: -72, z: 155, w: 22, d: 22, h: 64 },
    { x: -120, z: 95, w: 26, d: 22, h: 56 },
    { x: 88, z: 90, w: 24, d: 24, h: 72 },
    { x: 165, z: 75, w: 24, d: 28, h: 54 },
    { x: 112, z: -102, w: 28, d: 22, h: 58 },
    { x: 192, z: -135, w: 24, d: 24, h: 70 },
    { x: 122, z: -215, w: 32, d: 26, h: 50 },
    { x: 245, z: -185, w: 24, d: 24, h: 46 },
  ];

  for (const spec of towerSpecs) {
    const tower = buildCompositeTower(
      spec.w,
      spec.d,
      spec.h,
      buildingMat,
      concreteMat,
      trimAccentMat,
    );
    const ty = baseTerrainHeight(spec.x, spec.z, false);
    tower.position.set(spec.x, ty - 0.35, spec.z);
    root.add(tower);
    layout.colliders.push({
      x: spec.x,
      z: spec.z,
      radius: Math.max(spec.w, spec.d) * 0.56,
      kind: 'building',
    });
  }

  // =========================================================================
  // 6. EMERALD BAY LIGHTHOUSE + STRATIFIED RED-ROCK SANDSTONE CANYON
  // =========================================================================
  const { group: lighthouseGroup, beam: lighthouseBeam } = buildLighthouse(concreteMat);
  const lhX = 432;
  const lhZ = -195;
  lighthouseGroup.position.set(lhX, baseTerrainHeight(lhX, lhZ, false) - 0.5, lhZ);
  root.add(lighthouseGroup);
  layout.colliders.push({ x: lhX, z: lhZ, radius: 10, kind: 'building' });

  // Realistic Stratified Red-Rock Sandstone Material (Smooth normals + Sobel Sandstone Normal Map!)
  const sandstoneMat = new THREE.MeshStandardMaterial({
    map: textures.sandstoneMap,
    normalMap: textures.sandstoneNormal,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughness: 0.9,
    metalness: 0.03,
  });
  const sandstoneCapMat = new THREE.MeshStandardMaterial({
    map: textures.sandstoneMap,
    normalMap: textures.sandstoneNormal,
    normalScale: new THREE.Vector2(1.6, 1.6),
    color: new THREE.Color('#c7967d'),
    roughness: 0.94,
    metalness: 0.02,
  });

  const mesaPositions: Array<[number, number, number, number]> = [
    [-255, -70, 26, 38],
    [-220, -170, 32, 48],
    [-110, -235, 24, 34],
    [-270, 120, 22, 32],
    [-185, 165, 19, 28],
    [-455, -140, 48, 72],
    [-475, 45, 52, 78],
    [-425, 235, 44, 62],
    [-310, -370, 42, 66],
  ];
  for (const [mx, mz, rad, h] of mesaPositions) {
    const mesa = buildStratifiedMesa(rad, h, sandstoneMat, sandstoneCapMat);
    mesa.position.set(mx, baseTerrainHeight(mx, mz, false) - 1.8, mz);
    root.add(mesa);
    layout.colliders.push({ x: mx, z: mz, radius: rad * 0.82, kind: 'rock' });
  }

  // Sculpted Natural Red-Rock Arch spanning the West Canyon Highway
  const archGroup = buildCanyonArch(sandstoneMat);
  archGroup.position.set(-378, baseTerrainHeight(-378, -20, true) - 0.6, -20);
  archGroup.rotation.y = Math.PI * 0.52;
  root.add(archGroup);

  // Distant Mountain Silhouette Ring along West/North Horizon for Epic Open-World Depth
  addDistantMountainRange(root, sandstoneMat);

  // =========================================================================
  // 7. APEX HARBOR WIND TURBINES + CORRUGATED STEEL CONTAINERS + STUNT RAMPS
  // =========================================================================
  const windTurbineRotors: THREE.Object3D[] = [];
  const turbineSpots: Array<[number, number]> = [
    [-65, -285],
    [72, -290],
    [188, -268],
    [-210, -285],
  ];
  for (const [tx, tz] of turbineSpots) {
    const { group, rotor } = buildWindTurbine();
    group.position.set(tx, baseTerrainHeight(tx, tz, false) - 0.3, tz);
    root.add(group);
    windTurbineRotors.push(rotor);
    layout.colliders.push({ x: tx, z: tz, radius: 4.5, kind: 'prop' });
  }

  const containerColors = ['#a82824', '#165a8a', '#b36b19', '#1c6b4d'];
  const containerSpots: Array<[number, number, number]> = [
    [-75, -110, 0.2],
    [-108, -145, -0.4],
    [62, -238, 0.1],
    [-46, -242, 0.0],
    [165, -315, 0.45],
  ];
  const containerGeo = new THREE.BoxGeometry(14, 5.2, 5.4);
  containerSpots.forEach(([cx, cz, rot], idx) => {
    const stack = new THREE.Group();
    const m1 = new THREE.MeshStandardMaterial({
      color: containerColors[idx % containerColors.length],
      map: textures.containerMap,
      normalMap: textures.containerNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.62,
      metalness: 0.42,
    });
    const m2 = new THREE.MeshStandardMaterial({
      color: containerColors[(idx + 2) % containerColors.length],
      map: textures.containerMap,
      normalMap: textures.containerNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.62,
      metalness: 0.42,
    });
    const bottom = new THREE.Mesh(containerGeo, m1);
    bottom.position.y = 2.6;
    bottom.castShadow = true;
    bottom.receiveShadow = true;
    const top = new THREE.Mesh(containerGeo, m2);
    top.position.set(0.6, 7.8, 0);
    top.rotation.y = 0.06;
    top.castShadow = true;
    stack.add(bottom, top);
    stack.position.set(cx, baseTerrainHeight(cx, cz, false), cz);
    stack.rotation.y = rot;
    root.add(stack);
    layout.colliders.push({ x: cx, z: cz, radius: 8.2, kind: 'building' });
  });

  // 6 Mega Stunt Ramps
  const rampDeckMat = new THREE.MeshStandardMaterial({
    map: textures.rampDeck,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.44,
    metalness: 0.42,
  });
  const rampFrameMat = new THREE.MeshStandardMaterial({
    color: '#2e3748',
    roughness: 0.48,
    metalness: 0.74,
  });
  const rampGlowMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.2,
  });
  for (const r of STUNT_RAMPS) {
    const rampObj = buildStuntRamp(r.width, r.length, r.height, rampDeckMat, rampFrameMat, rampGlowMat);
    rampObj.position.set(r.x, baseTerrainHeight(r.x, r.z, false), r.z);
    rampObj.rotation.y = r.heading;
    root.add(rampObj);
  }

  // =========================================================================
  // 8. REALISTIC ARCHING MULTI-FROND PALM TREES, MEDITERRANEAN PINES & BOULDERS
  // =========================================================================
  addRealisticPalmTrees(root, textures);
  addRealisticPinesAndBoulders(root, textures, sandstoneMat);

  // =========================================================================
  // 9. ARCHITECTURAL STREETLAMPS + WORLD MISSION BEACONS
  // =========================================================================
  const streetLampMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fbbf24',
    emissiveIntensity: 0.8,
    roughness: 0.15,
  });
  addInstancedStreetlamps(
    root,
    layout.highwaySamples,
    layout.highwayTangents,
    layout.highwayWidth,
    streetLampMat,
  );

  const missionBeacons = new Map<string, THREE.Group>();
  for (const m of MISSIONS) {
    const beacon = buildMissionBeacon(m.color);
    const by = baseTerrainHeight(m.beaconPos.x, m.beaconPos.z, false);
    beacon.position.set(m.beaconPos.x, by + 0.15, m.beaconPos.z);
    root.add(beacon);
    missionBeacons.set(m.id, beacon);
  }

  // =========================================================================
  // 10. PHYSICALLY CALIBRATED TIME-OF-DAY ATMOSPHERE PRESETS
  // =========================================================================
  const setTimeOfDay = (
    tod: TimeOfDay,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    scene: THREE.Scene,
  ) => {
    if (tod === 'sunset') {
      skyUniforms.uTopColor.value.set('#16315e');
      skyUniforms.uMidColor.value.set('#5a7ba6');
      skyUniforms.uHorizonColor.value.set('#f29e65');
      skyUniforms.uSunColor.value.set('#fff1c4');
      skyUniforms.uCloudLightColor.value.set('#ffd4a6');
      skyUniforms.uCloudShadowColor.value.set('#4c5875');
      skyUniforms.uSunDir.value.set(0.62, 0.19, -0.76).normalize();
      skyUniforms.uNightFactor.value = 0.0;

      sunLight.color.set('#ffd096');
      sunLight.intensity = 2.85;
      sunLight.position.set(165, 68, -195);

      hemiLight.color.set('#84b4e3');
      hemiLight.groundColor.set('#5c412e');
      hemiLight.intensity = 0.88;

      oceanMat.color.set('#0b5369');
      roadMat.roughness = 0.68; // Warm golden sunset sheen on tire tracks
      scene.background = new THREE.Color('#de966d');
      scene.fog = new THREE.FogExp2('#da936c', 0.00105);
      streetLampMat.emissiveIntensity = 0.85;
      buildingMat.emissiveIntensity = 0.36;
    } else if (tod === 'day') {
      skyUniforms.uTopColor.value.set('#155cc4');
      skyUniforms.uMidColor.value.set('#5ea8e8');
      skyUniforms.uHorizonColor.value.set('#cbe7fa');
      skyUniforms.uSunColor.value.set('#ffffff');
      skyUniforms.uCloudLightColor.value.set('#ffffff');
      skyUniforms.uCloudShadowColor.value.set('#9ab4cf');
      skyUniforms.uSunDir.value.set(0.36, 0.82, -0.44).normalize();
      skyUniforms.uNightFactor.value = 0.0;

      sunLight.color.set('#fffaf0');
      sunLight.intensity = 3.05;
      sunLight.position.set(115, 225, -125);

      hemiLight.color.set('#b7e0ff');
      hemiLight.groundColor.set('#6e685c');
      hemiLight.intensity = 1.05;

      oceanMat.color.set('#0a6a87');
      roadMat.roughness = 0.82;
      scene.background = new THREE.Color('#c2e3fa');
      scene.fog = new THREE.FogExp2('#c0e0f7', 0.00085);
      streetLampMat.emissiveIntensity = 0.08;
      buildingMat.emissiveIntensity = 0.06;
    } else {
      // Crisp Coastal Moonlit Night with Rich City Glow
      skyUniforms.uTopColor.value.set('#050914');
      skyUniforms.uMidColor.value.set('#101d38');
      skyUniforms.uHorizonColor.value.set('#1e3154');
      skyUniforms.uSunColor.value.set('#b4d2ff');
      skyUniforms.uCloudLightColor.value.set('#334d75');
      skyUniforms.uCloudShadowColor.value.set('#0c1424');
      skyUniforms.uSunDir.value.set(-0.45, 0.36, -0.8).normalize();
      skyUniforms.uNightFactor.value = 1.0;

      sunLight.color.set('#a8ccff');
      sunLight.intensity = 1.2;
      sunLight.position.set(-120, 110, -190);

      hemiLight.color.set('#3a588c');
      hemiLight.groundColor.set('#131b2c');
      hemiLight.intensity = 0.68;

      oceanMat.color.set('#07293b');
      roadMat.roughness = 0.52; // Crisp night damp asphalt specular reflections!
      scene.background = new THREE.Color('#162440');
      scene.fog = new THREE.FogExp2('#15223b', 0.00135);
      streetLampMat.emissiveIntensity = 2.6;
      buildingMat.emissiveIntensity = 1.25;
    }
  };

  const updateDynamicWorld = (dt: number, elapsed: number, playerX: number, playerZ: number) => {
    waterTimeUniform.value = elapsed;
    skyUniforms.uTime.value = elapsed;
    skyMesh.position.set(playerX, 0, playerZ);

    // Smoothly scroll ocean wave normal map for realistic sparkling sea swells
    textures.waterNormal.offset.x = (elapsed * 0.018) % 1;
    textures.waterNormal.offset.y = (elapsed * 0.012) % 1;

    for (let i = 0; i < windTurbineRotors.length; i++) {
      windTurbineRotors[i].rotation.z -= dt * (1.1 + (i % 2) * 0.25);
    }
    lighthouseBeam.rotation.y += dt * 0.85;

    missionBeacons.forEach((beacon) => {
      const ring = beacon.children[1];
      if (ring) {
        ring.rotation.y += dt * 1.4;
        ring.position.y = 2.8 + Math.sin(elapsed * 2.4) * 0.45;
      }
    });
  };

  return {
    root,
    skyMesh,
    skyUniforms,
    waterTimeUniform,
    windTurbineRotors,
    lighthouseBeam,
    missionBeacons,
    streetLampMat,
    buildingMat,
    roadMat,
    setTimeOfDay,
    updateDynamicWorld,
  };
}

function buildRoadRibbon(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  material: THREE.Material,
): THREE.Mesh {
  const halfW = width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const totalLen = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t % 1);
    const tan = curve.getTangentAt(t % 1).normalize();
    right.crossVectors(tan, up).normalize();

    const yLift = 0.14;
    positions.push(pt.x - right.x * halfW, pt.y + yLift, pt.z - right.z * halfW);
    positions.push(pt.x + right.x * halfW, pt.y + yLift, pt.z + right.z * halfW);

    normals.push(0, 1, 0, 0, 1, 0);
    const vCoord = (t * totalLen) / 24;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, material);
}

function addHighwayGuardrails(
  root: THREE.Group,
  samples: THREE.Vector3[],
  tangents: THREE.Vector3[],
  roadWidth: number,
): void {
  const step = 2;
  const segments: Array<{ pos: THREE.Vector3; rotY: number; len: number }> = [];
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();

  for (let i = 0; i < samples.length; i += step) {
    const a = samples[i];
    const b = samples[(i + step) % samples.length];
    const tan = tangents[i];
    right.crossVectors(tan, up).normalize();

    // Place metallic W-beam guardrails along outer scenic perimeter of the Grand Loop
    const offset = roadWidth * 0.5 + 1.25;
    const midX = (a.x + b.x) * 0.5 + right.x * offset;
    const midY = (a.y + b.y) * 0.5 + 0.14;
    const midZ = (a.z + b.z) * 0.5 + right.z * offset;

    // Leave clean openings where cross-roads intersect
    if (Math.abs(midX) < 28 || Math.abs(midZ) < 28) continue;

    const len = Math.hypot(b.x - a.x, b.z - a.z) * 1.02;
    const rotY = Math.atan2(b.x - a.x, b.z - a.z);
    segments.push({ pos: new THREE.Vector3(midX, midY, midZ), rotY, len });
  }

  const railMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.36,
    metalness: 0.78,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.55,
    metalness: 0.65,
  });

  const railGeo = new THREE.BoxGeometry(0.18, 0.34, 1);
  railGeo.translate(0, 0.76, 0);
  const postGeo = new THREE.BoxGeometry(0.16, 0.9, 0.16);
  postGeo.translate(0, 0.45, 0);

  const rails = new THREE.InstancedMesh(railGeo, railMat, segments.length);
  const posts = new THREE.InstancedMesh(postGeo, postMat, segments.length);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    dummy.position.copy(s.pos);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.scale.set(1, 1, s.len);
    dummy.updateMatrix();
    rails.setMatrixAt(i, dummy.matrix);

    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  rails.instanceMatrix.needsUpdate = true;
  posts.instanceMatrix.needsUpdate = true;
  rails.computeBoundingSphere();
  posts.computeBoundingSphere();
  rails.frustumCulled = false;
  posts.frustumCulled = false;
  root.add(rails, posts);
}

function buildFinishGantry(textures: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#dce3ec',
    roughness: 0.3,
    metalness: 0.82,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: textures.carbonMap,
    normalMap: textures.carbonNormal,
    roughness: 0.42,
    metalness: 0.38,
  });
  const amberGlow = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 1.5,
    roughness: 0.18,
  });

  const pillarGeo = new THREE.BoxGeometry(2.1, 13.8, 2.4);
  const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
  leftPillar.position.set(-14.6, 6.9, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
  rightPillar.position.set(14.6, 6.9, 0);
  rightPillar.castShadow = true;

  const beam = new THREE.Mesh(new THREE.BoxGeometry(31.8, 2.8, 3.1), carbonMat);
  beam.position.set(0, 12.6, 0);
  beam.castShadow = true;

  const strip = new THREE.Mesh(new THREE.BoxGeometry(28, 0.45, 3.25), amberGlow);
  strip.position.set(0, 12.6, 0);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(26, 0.6, 4.4), steelMat);
  fin.position.set(0, 14.3, 0);

  g.add(leftPillar, rightPillar, beam, strip, fin);
  return g;
}

function buildHighwaySignGantry(signMap: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const galvMat = new THREE.MeshStandardMaterial({
    color: '#b8c4d0',
    roughness: 0.38,
    metalness: 0.8,
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: signMap,
    roughness: 0.35,
    metalness: 0.15,
  });

  const postGeo = new THREE.CylinderGeometry(0.42, 0.52, 11.5, 10);
  const leftPost = new THREE.Mesh(postGeo, galvMat);
  leftPost.position.set(-14.2, 5.75, 0);
  const rightPost = new THREE.Mesh(postGeo, galvMat);
  rightPost.position.set(14.2, 5.75, 0);

  const trussTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 29.2, 8), galvMat);
  trussTop.rotation.z = Math.PI / 2;
  trussTop.position.set(0, 10.8, 0);

  const trussBot = trussTop.clone();
  trussBot.position.y = 9.2;

  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(15.5, 3.6, 0.26), signMat);
  signBoard.position.set(0, 10.0, 0.38);

  g.add(leftPost, rightPost, trussTop, trussBot, signBoard);
  return g;
}

function buildMarinaPierAndYachts(textures: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    color: '#c7b8a1',
    roughness: 0.82,
  });
  const pilingMat = new THREE.MeshStandardMaterial({ color: '#4a3d31', roughness: 0.9 });
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: '#f8fafc',
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const yachtGlass = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.06,
    metalness: 0.3,
    clearcoat: 1.0,
  });

  // Main pier boardwalk extending out into Emerald Bay
  const deck = new THREE.Mesh(new THREE.BoxGeometry(58, 0.6, 8.5), deckMat);
  deck.position.set(24, 1.5, 0);
  deck.receiveShadow = true;
  g.add(deck);

  // Support pilings
  const pilingGeo = new THREE.CylinderGeometry(0.32, 0.36, 5, 8);
  for (let x = 2; x <= 50; x += 8) {
    for (const z of [-3.6, 3.6]) {
      const p = new THREE.Mesh(pilingGeo, pilingMat);
      p.position.set(x, -0.8, z);
      g.add(p);
    }
  }

  // Two sleek luxury motor yachts moored beside the pier
  for (const [yx, yz, rot] of [
    [28, -11, 0.12],
    [42, 12, -0.08],
  ] as const) {
    const yacht = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(15, 1.9, 4.4), hullMat);
    hull.position.y = 0.5;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(2.25, 4.5, 4), hullMat);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.position.set(9.6, 0.75, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.4, 3.4), yachtGlass);
    cabin.position.set(-0.5, 2.0, 0);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.65, 2.8), hullMat);
    bridge.position.set(-1.2, 3.0, 0);
    yacht.add(hull, bow, cabin, bridge);
    yacht.position.set(yx, -0.4, yz);
    yacht.rotation.y = rot;
    g.add(yacht);
  }

  return g;
}

function buildCompositeTower(
  w: number,
  d: number,
  h: number,
  glassMat: THREE.Material,
  concreteMat: THREE.Material,
  accentMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  const podiumH = Math.min(11, h * 0.16);
  const podium = new THREE.Mesh(
    new THREE.BoxGeometry(w * 1.1, podiumH, d * 1.1),
    concreteMat,
  );
  podium.position.y = podiumH * 0.5;
  podium.castShadow = true;
  podium.receiveShadow = true;

  const shaftH = h * 0.72;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, shaftH, d), glassMat);
  shaft.position.y = podiumH + shaftH * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;

  const upperH = h * 0.2;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, upperH, d * 0.72), glassMat);
  upper.position.y = podiumH + shaftH + upperH * 0.5;
  upper.castShadow = true;

  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.76, 1.1, d * 0.76),
    concreteMat,
  );
  roofCap.position.y = podiumH + shaftH + upperH + 0.55;

  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.77, 0.45, d * 0.77),
    accentMat,
  );
  crown.position.y = podiumH + shaftH + upperH + 1.15;

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.48, h * 0.16, 8),
    concreteMat,
  );
  spire.position.y = podiumH + shaftH + upperH + 1.4 + h * 0.08;

  g.add(podium, shaft, upper, roofCap, crown, spire);
  return g;
}

function buildLighthouse(concreteMat: THREE.Material): {
  group: THREE.Group;
  beam: THREE.Object3D;
} {
  const group = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.74 });
  const redMat = new THREE.MeshStandardMaterial({ color: '#b92b27', roughness: 0.68 });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.42,
    metalness: 0.65,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 9.0, 5.2, 20), concreteMat);
  base.position.y = 2.6;
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.6, 11, 20), whiteMat);
  b1.position.y = 10.6;
  b1.castShadow = true;
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(4.7, 5.6, 10, 20), redMat);
  b2.position.y = 21.1;
  b2.castShadow = true;
  const b3 = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.7, 10, 20), whiteMat);
  b3.position.y = 31.1;
  b3.castShadow = true;

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.2, 1.4, 20), darkMat);
  deck.position.y = 36.8;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 5.2, 16), lanternMat);
  lantern.position.y = 40.1;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.5, 5.5, 16), redMat);
  roof.position.y = 45.3;

  const beamPivot = new THREE.Group();
  beamPivot.position.y = 40.1;
  const coneGeo = new THREE.ConeGeometry(16, 98, 16, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 49);
  const coneMat = new THREE.MeshBasicMaterial({
    color: '#fef08a',
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beamMesh1 = new THREE.Mesh(coneGeo, coneMat);
  const beamMesh2 = beamMesh1.clone();
  beamMesh2.rotation.y = Math.PI;
  beamPivot.add(beamMesh1, beamMesh2);

  group.add(base, b1, b2, b3, deck, lantern, roof, beamPivot);
  return { group, beam: beamPivot };
}

function buildStratifiedMesa(
  radius: number,
  height: number,
  bodyMat: THREE.Material,
  capMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  // Sculpted organic eroded talus slope & layered sedimentary cliffs
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.82, radius * 1.18, height * 0.34, 14),
    capMat,
  );
  skirt.position.y = height * 0.17;
  skirt.receiveShadow = true;

  const cliff = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.68, radius * 0.82, height * 0.44, 14),
    bodyMat,
  );
  cliff.position.y = height * 0.56;
  cliff.rotation.y = 0.4;
  cliff.castShadow = true;
  cliff.receiveShadow = true;

  const plateau = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.62, radius * 0.72, height * 0.24, 14),
    capMat,
  );
  plateau.position.y = height * 0.88;
  plateau.rotation.y = 0.85;
  plateau.castShadow = true;

  g.add(skirt, cliff, plateau);
  return g;
}

function buildCanyonArch(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const leftBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 8.8, 22, 12), mat);
  leftBase.position.set(-22, 11, 0);
  leftBase.rotation.z = -0.15;
  const rightBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 8.8, 22, 12), mat);
  rightBase.position.set(22, 11, 0);
  rightBase.rotation.z = 0.15;

  const span = new THREE.Mesh(new THREE.TorusGeometry(21, 4.7, 10, 22, Math.PI), mat);
  span.position.set(0, 17, 0);
  span.scale.set(1.05, 0.72, 1.35);
  span.castShadow = true;

  g.add(leftBase, rightBase, span);
  return g;
}

function addDistantMountainRange(root: THREE.Group, sandstoneMat: THREE.Material): void {
  const mountainMat = new THREE.MeshStandardMaterial({
    color: '#6b6470',
    map: (sandstoneMat as THREE.MeshStandardMaterial).map,
    roughness: 0.96,
    metalness: 0.02,
  });

  const peaks = 18;
  for (let i = 0; i < peaks; i++) {
    // Arc around west, north, and south horizons (leave east ocean wide open!)
    const angle = Math.PI * 0.36 + (i / (peaks - 1)) * Math.PI * 1.28;
    const dist = 690 + (i % 3) * 55;
    const mx = Math.cos(angle) * dist;
    const mz = Math.sin(angle) * dist;
    const h = 115 + ((i * 37) % 95);
    const rad = 110 + ((i * 29) % 65);
    const peak = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 9), mountainMat);
    peak.position.set(mx, h * 0.42 - 8, mz);
    peak.rotation.y = i * 0.7;
    peak.scale.set(1.3, 1, 0.9);
    root.add(peak);
  }
}

function buildWindTurbine(): { group: THREE.Group; rotor: THREE.Object3D } {
  const group = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({
    color: '#eef2f6',
    roughness: 0.32,
    metalness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.42,
  });

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 2.35, 52, 16), whiteMat);
  tower.position.y = 26;
  tower.castShadow = true;

  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 6.8), whiteMat);
  nacelle.position.set(0, 52.5, -0.8);

  const rotor = new THREE.Group();
  rotor.position.set(0, 52.5, 3.0);
  const hub = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 14), accentMat);
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);

  const bladeGeo = new THREE.BoxGeometry(1.15, 22, 0.32);
  bladeGeo.translate(0, 11.5, 0);
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(bladeGeo, whiteMat);
    blade.rotation.z = (i * Math.PI * 2) / 3;
    rotor.add(blade);
  }

  group.add(tower, nacelle, rotor);
  return { group, rotor };
}

function buildStuntRamp(
  width: number,
  length: number,
  height: number,
  deckMat: THREE.Material,
  frameMat: THREE.Material,
  glowMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(-length * 0.5, 0);
  shape.lineTo(length * 0.5, 0);
  shape.lineTo(length * 0.5, height);
  shape.quadraticCurveTo(0, height * 0.38, -length * 0.5, 0.12);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    curveSegments: 10,
  });
  extrudeGeo.translate(0, 0, -width * 0.5);
  extrudeGeo.rotateY(-Math.PI / 2);

  const wedge = new THREE.Mesh(extrudeGeo, frameMat);
  wedge.castShadow = true;
  wedge.receiveShadow = true;
  g.add(wedge);

  const hyp = Math.hypot(length, height);
  const angle = Math.atan2(height, length);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.22, hyp), deckMat);
  deck.position.set(0, height * 0.5 + 0.06, 0);
  deck.rotation.x = -angle;
  g.add(deck);

  const railGeo = new THREE.BoxGeometry(0.42, 0.52, hyp);
  const leftRail = new THREE.Mesh(railGeo, glowMat);
  leftRail.position.set(-width * 0.48, height * 0.5 + 0.24, 0);
  leftRail.rotation.x = -angle;
  const rightRail = leftRail.clone();
  rightRail.position.x = width * 0.48;
  g.add(leftRail, rightRail);

  return g;
}

function buildMissionBeacon(hexColor: string): THREE.Group {
  const g = new THREE.Group();
  const color = new THREE.Color(hexColor);

  const pillarGeo = new THREE.CylinderGeometry(4.2, 4.6, 26, 20, 1, true);
  pillarGeo.translate(0, 13, 0);
  const pillarMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);

  const ringGeo = new THREE.TorusGeometry(4.6, 0.32, 10, 28);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 2.8;

  const groundRingGeo = new THREE.RingGeometry(4.2, 5.4, 28);
  groundRingGeo.rotateX(-Math.PI / 2);
  const groundRingMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const groundRing = new THREE.Mesh(groundRingGeo, groundRingMat);
  groundRing.position.y = 0.25;

  g.add(pillar, ring, groundRing);
  return g;
}

/**
 * Realistic multi-frond arching Coastal Palm Trees using curved bark trunks +
 * 7 arching pinnate feathered frond blades per palm via InstancedMesh!
 */
function addRealisticPalmTrees(root: THREE.Group, textures: ProceduralTexturePack): void {
  const spots: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  let seed = 101;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 420 && spots.length < 135; i++) {
    const x = -110 + rand() * 535;
    const z = -255 + rand() * 635;
    if (Math.hypot(x, z) > 442) continue;
    if (getRoadFlatnessMask(x, z) > 0.26) continue;
    if (x + z * 0.25 > 432) continue;
    spots.push({ x, z, scale: 0.85 + rand() * 0.38, rot: rand() * Math.PI * 2 });
  }

  const count = spots.length;

  // Gently curved slender palm trunk using TubeGeometry
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.35, 3.8, 0.15),
    new THREE.Vector3(0.85, 7.6, 0.35),
    new THREE.Vector3(1.15, 11.2, 0.45),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 8, 0.36, 7, false);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.palmBarkMap,
    roughness: 0.92,
  });

  // Single arched pinnate frond geometry (bent downward gracefully along its length)
  const frondGeo = new THREE.PlaneGeometry(2.35, 5.4, 2, 6);
  const fPos = frondGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i++) {
    const y = fPos.getY(i); // -2.7 .. +2.7
    const t = (y + 2.7) / 5.4; // 0 at stem, 1 at tip
    const archY = Math.sin(t * Math.PI * 0.82) * 1.45 - t * t * 1.65;
    const forwardZ = t * 5.2;
    fPos.setY(i, archY);
    fPos.setZ(i, forwardZ);
  }
  frondGeo.computeVertexNormals();

  const frondMat = new THREE.MeshStandardMaterial({
    map: textures.palmFrondMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.04,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const frondsPerTree = 7;
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, count * frondsPerTree);

  const dummy = new THREE.Object3D();
  const frondDummy = new THREE.Object3D();
  const crownTop = new THREE.Vector3(1.15, 11.2, 0.45);
  const worldCrown = new THREE.Vector3();
  const tint = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const s = spots[i];
    const y = baseTerrainHeight(s.x, s.z, false);

    dummy.position.set(s.x, y - 0.25, s.z);
    dummy.rotation.set(0, s.rot, 0);
    dummy.scale.setScalar(s.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    // Compute world position of trunk crown top
    worldCrown.copy(crownTop).multiplyScalar(s.scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
    worldCrown.x += s.x;
    worldCrown.y += y - 0.25;
    worldCrown.z += s.z;

    tint.setHSL(0.28 + (i % 6) * 0.014, 0.42, 0.72 + (i % 4) * 0.05);
    for (let f = 0; f < frondsPerTree; f++) {
      const fIdx = i * frondsPerTree + f;
      const yaw = s.rot + (f / frondsPerTree) * Math.PI * 2 + (f % 2) * 0.14;
      const droop = (f % 2 === 0 ? 0.12 : -0.18);
      frondDummy.position.copy(worldCrown);
      frondDummy.rotation.set(droop, yaw, 0);
      frondDummy.scale.setScalar(s.scale * (0.92 + (f % 3) * 0.08));
      frondDummy.updateMatrix();
      fronds.setMatrixAt(fIdx, frondDummy.matrix);
      fronds.setColorAt(fIdx, tint);
    }
  }

  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  fronds.computeBoundingSphere();
  trunks.frustumCulled = false;
  fronds.frustumCulled = false;
  root.add(trunks, fronds);
}

/**
 * Adds Mediterranean Cypress/Pine trees + stratified normal-mapped Canyon Boulders.
 */
function addRealisticPinesAndBoulders(
  root: THREE.Group,
  textures: ProceduralTexturePack,
  sandstoneMat: THREE.Material,
): void {
  let seed = 409;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // 1. Stratified Canyon Boulders
  const rockSpots: Array<{ x: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];
  for (let i = 0; i < 380 && rockSpots.length < 115; i++) {
    const x = -468 + rand() * 355;
    const z = -415 + rand() * 755;
    if (getRoadFlatnessMask(x, z) > 0.25) continue;
    if (getDistanceToHighwayApprox(x, z) < 22) continue;
    rockSpots.push({
      x,
      z,
      sx: 2.2 + rand() * 4.8,
      sy: 1.5 + rand() * 3.8,
      sz: 2.2 + rand() * 4.8,
      rot: rand() * Math.PI * 2,
    });
  }

  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  rockGeo.translate(0, 0.5, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, sandstoneMat, rockSpots.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let i = 0; i < rockSpots.length; i++) {
    const r = rockSpots[i];
    const y = baseTerrainHeight(r.x, r.z, false);
    dummy.position.set(r.x, y - 0.55, r.z);
    dummy.rotation.set(0.15, r.rot, 0.1);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    col.setRGB(0.86 + (i % 5) * 0.04, 0.8 + (i % 4) * 0.04, 0.76 + (i % 3) * 0.04);
    rocks.setColorAt(i, col);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  rocks.frustumCulled = false;
  root.add(rocks);

  // 2. Mediterranean Cypress / Coastal Pines on lush hills
  const pineSpots: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  for (let i = 0; i < 280 && pineSpots.length < 80; i++) {
    const x = -180 + rand() * 460;
    const z = -340 + rand() * 580;
    if (Math.hypot(x, z) > 430) continue;
    if (getRoadFlatnessMask(x, z) > 0.22) continue;
    if (x + z * 0.25 > 395) continue;
    pineSpots.push({ x, z, scale: 0.8 + rand() * 0.55, rot: rand() * Math.PI * 2 });
  }

  const pTrunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 3.8, 7);
  pTrunkGeo.translate(0, 1.9, 0);
  const pTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.palmBarkMap,
    color: '#5c4632',
    roughness: 0.94,
  });

  // Layered multi-tier conifer foliage
  const tier1Geo = new THREE.ConeGeometry(2.8, 5.2, 9);
  tier1Geo.translate(0, 5.2, 0);
  const tier2Geo = new THREE.ConeGeometry(2.0, 4.8, 9);
  tier2Geo.translate(0, 8.2, 0);

  const foliageMat = new THREE.MeshStandardMaterial({
    map: textures.pineFoliageMap,
    roughness: 0.86,
  });

  const pTrunks = new THREE.InstancedMesh(pTrunkGeo, pTrunkMat, pineSpots.length);
  const pTier1 = new THREE.InstancedMesh(tier1Geo, foliageMat, pineSpots.length);
  const pTier2 = new THREE.InstancedMesh(tier2Geo, foliageMat, pineSpots.length);

  for (let i = 0; i < pineSpots.length; i++) {
    const p = pineSpots[i];
    const y = baseTerrainHeight(p.x, p.z, false);
    dummy.position.set(p.x, y - 0.25, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);
    pTier1.setMatrixAt(i, dummy.matrix);
    pTier2.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.34 + (i % 5) * 0.015, 0.34, 0.65 + (i % 4) * 0.06);
    pTier1.setColorAt(i, col);
    pTier2.setColorAt(i, col);
  }
  pTrunks.instanceMatrix.needsUpdate = true;
  pTier1.instanceMatrix.needsUpdate = true;
  pTier2.instanceMatrix.needsUpdate = true;
  if (pTier1.instanceColor) pTier1.instanceColor.needsUpdate = true;
  if (pTier2.instanceColor) pTier2.instanceColor.needsUpdate = true;
  pTrunks.computeBoundingSphere();
  pTier1.computeBoundingSphere();
  pTier2.computeBoundingSphere();
  pTrunks.frustumCulled = false;
  pTier1.frustumCulled = false;
  pTier2.frustumCulled = false;
  root.add(pTrunks, pTier1, pTier2);
}

function addInstancedStreetlamps(
  root: THREE.Group,
  samples: THREE.Vector3[],
  tangents: THREE.Vector3[],
  roadWidth: number,
  bulbMat: THREE.Material,
): void {
  const step = 6;
  const positions: Array<{ pos: THREE.Vector3; rotY: number }> = [];
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();

  for (let i = 0; i < samples.length; i += step) {
    const pt = samples[i];
    const tan = tangents[i];
    right.crossVectors(tan, up).normalize();
    const offset = roadWidth * 0.5 + 2.3;
    const side = (i / step) % 2 === 0 ? 1 : -1;
    const p = new THREE.Vector3(
      pt.x + right.x * offset * side,
      pt.y,
      pt.z + right.z * offset * side,
    );
    const rotY = Math.atan2(-right.x * side, -right.z * side);
    positions.push({ pos: p, rotY });
  }

  // Curved architectural highway lamp pole
  const poleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 8.2, 0),
    new THREE.Vector3(0, 9.6, 0.9),
    new THREE.Vector3(0, 9.8, 2.2),
  ]);
  const poleGeo = new THREE.TubeGeometry(poleCurve, 8, 0.16, 6, false);
  const poleMat = new THREE.MeshStandardMaterial({
    color: '#526072',
    roughness: 0.38,
    metalness: 0.78,
  });

  const bulbGeo = new THREE.BoxGeometry(0.85, 0.24, 1.55);
  bulbGeo.translate(0, 9.66, 2.05);

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, positions.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, positions.length);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < positions.length; i++) {
    dummy.position.copy(positions[i].pos);
    dummy.rotation.set(0, positions[i].rotY, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    bulbs.setMatrixAt(i, dummy.matrix);
  }
  poles.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  poles.frustumCulled = false;
  bulbs.frustumCulled = false;
  root.add(poles, bulbs);
}
