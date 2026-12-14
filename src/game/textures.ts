import * as THREE from 'three';

export interface ProceduralTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRoughness: THREE.CanvasTexture;

  terrainDetail: THREE.CanvasTexture;
  terrainNormal: THREE.DataTexture;

  sandstoneMap: THREE.CanvasTexture;
  sandstoneNormal: THREE.DataTexture;

  concreteMap: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;

  buildingFacade: THREE.CanvasTexture;
  buildingNormal: THREE.DataTexture;
  buildingEmissive: THREE.CanvasTexture;

  waterNormal: THREE.DataTexture;

  containerMap: THREE.CanvasTexture;
  containerNormal: THREE.DataTexture;

  palmBarkMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  pineFoliageMap: THREE.CanvasTexture;

  carbonMap: THREE.CanvasTexture;
  carbonNormal: THREE.DataTexture;
  tireNormal: THREE.DataTexture;

  highwaySignMap: THREE.CanvasTexture;
  rampDeck: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;

  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Fast deterministic hash for repeatable organic noise
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

// Tileable 2D value noise (period = period)
function tileNoise(x: number, y: number, period: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const ix1 = (ix + 1) % period;
  const iy1 = (iy + 1) % period;

  const a = hash2(ix, iy);
  const b = hash2(ix1, iy);
  const c = hash2(ix, iy1);
  const d = hash2(ix1, iy1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileFbm(u: number, v: number, basePeriod: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = basePeriod;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u * freq, v * freq, freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Converts a scalar heightfield Float32Array (size x size) into a tileable tangent-space Normal DataTexture.
 */
function heightFieldToNormalMap(
  heights: Float32Array,
  size: number,
  strength: number,
  aniso: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = heights[ym * size + xm];
      const t = heights[ym * size + x];
      const tr = heights[ym * size + xp];
      const l = heights[y * size + xm];
      const r = heights[y * size + xp];
      const bl = heights[yp * size + xm];
      const b = heights[yp * size + x];
      const br = heights[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 16));

  // =========================================================================
  // 1. REALISTIC WEATHERED HIGHWAY ASPHALT (1024x1024 Albedo + Normal + Roughness)
  // =========================================================================
  const roadSize = 1024;
  const [roadCanvas, rCtx] = makeCanvas(roadSize, roadSize);
  const roadImg = rCtx.createImageData(roadSize, roadSize);
  const roadData = roadImg.data;

  const aspNormSize = 256;
  const aspHeights = new Float32Array(aspNormSize * aspNormSize);

  for (let y = 0; y < roadSize; y++) {
    const v = y / roadSize;
    for (let x = 0; x < roadSize; x++) {
      const u = x / roadSize;
      const macro = tileFbm(u, v, 8, 3);
      const grain = hash2(x * 1.13, y * 1.17);
      const stone = grain > 0.86 ? 16 : grain < 0.14 ? -12 : (grain - 0.5) * 14;
      const base = 42 + macro * 20 + stone;

      // Subtle bitumen color variation (cool grey-charcoal)
      const idx = (y * roadSize + x) * 4;
      roadData[idx] = Math.max(18, Math.min(95, base));
      roadData[idx + 1] = Math.max(20, Math.min(98, base + 2));
      roadData[idx + 2] = Math.max(24, Math.min(105, base + 6));
      roadData[idx + 3] = 255;
    }
  }
  rCtx.putImageData(roadImg, 0, 0);

  // Subtle asphalt tar crack seams
  rCtx.strokeStyle = 'rgba(15, 17, 22, 0.55)';
  rCtx.lineWidth = 2;
  for (let c = 0; c < 6; c++) {
    let cx = 120 + c * 155;
    let cy = (c * 197) % roadSize;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    for (let s = 0; s < 14; s++) {
      cx += (hash2(c * 31, s * 7) - 0.5) * 28;
      cy += 18 + hash2(s, c) * 20;
      rCtx.lineTo(cx, cy);
    }
    rCtx.stroke();
  }

  // Realistic rubber tire wear ruts in all 4 lanes
  const laneTracks = [165, 225, 345, 405, 619, 679, 799, 859];
  for (const cx of laneTracks) {
    const grad = rCtx.createLinearGradient(cx - 26, 0, cx + 26, 0);
    grad.addColorStop(0, 'rgba(14, 16, 20, 0)');
    grad.addColorStop(0.5, 'rgba(14, 16, 20, 0.38)');
    grad.addColorStop(1, 'rgba(14, 16, 20, 0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(cx - 26, 0, 52, roadSize);
  }

  // Concrete outer gutter + subtle red/white motorsport shoulder curbs
  rCtx.fillStyle = '#8b929a';
  rCtx.fillRect(0, 0, 42, roadSize);
  rCtx.fillRect(roadSize - 42, 0, 42, roadSize);
  for (let y = 0; y < roadSize; y += 64) {
    const isRed = (y / 64) % 2 === 0;
    rCtx.fillStyle = isRed ? '#b63430' : '#d8dde3';
    rCtx.fillRect(10, y, 24, 64);
    rCtx.fillRect(roadSize - 34, y, 24, 64);
  }

  // Slightly weathered crisp road paint lines
  rCtx.fillStyle = 'rgba(235, 238, 242, 0.88)';
  rCtx.fillRect(58, 0, 10, roadSize);
  rCtx.fillRect(roadSize - 68, 0, 10, roadSize);

  // Double warm highway yellow center divider
  rCtx.fillStyle = 'rgba(234, 179, 58, 0.92)';
  rCtx.fillRect(496, 0, 10, roadSize);
  rCtx.fillRect(518, 0, 10, roadSize);

  // Dashed lane separators
  rCtx.fillStyle = 'rgba(236, 240, 245, 0.84)';
  for (let y = 24; y < roadSize; y += 160) {
    rCtx.fillRect(284, y, 9, 86);
    rCtx.fillRect(731, y, 9, 86);
  }

  // Asphalt micro-aggregate heightfield -> Normal Map
  for (let y = 0; y < aspNormSize; y++) {
    for (let x = 0; x < aspNormSize; x++) {
      const u = x / aspNormSize;
      const v = y / aspNormSize;
      const fine = hash2(x * 3.1, y * 5.7) * 0.55;
      const mid = tileFbm(u, v, 16, 3) * 0.45;
      // Gutter curb elevation step at edges
      const edgeBump = u < 0.045 || u > 0.955 ? 0.5 : 0;
      aspHeights[y * aspNormSize + x] = fine + mid + edgeBump;
    }
  }
  const asphaltNormal = heightFieldToNormalMap(aspHeights, aspNormSize, 1.35, aniso);

  const asphaltMap = new THREE.CanvasTexture(roadCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.anisotropy = aniso;

  // Asphalt Roughness Map (polished rubber tire ruts catch golden sunset speculars!)
  const [roughCanvas, rgCtx] = makeCanvas(256, 256);
  rgCtx.fillStyle = '#c8c8c8'; // ~0.78 roughness base
  rgCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const px = hash2(i, 1.2) * 256;
    const py = hash2(2.3, i) * 256;
    const v = 165 + Math.floor(hash2(i, i * 0.7) * 65);
    rgCtx.fillStyle = `rgb(${v},${v},${v})`;
    rgCtx.fillRect(px, py, 2, 2);
  }
  for (const cx of [48, 94, 162, 208]) {
    const grad = rgCtx.createLinearGradient(cx - 20, 0, cx + 20, 0);
    grad.addColorStop(0, 'rgba(95,95,95,0)');
    grad.addColorStop(0.5, 'rgba(82,82,82,0.72)'); // ~0.38 glossy tire path
    grad.addColorStop(1, 'rgba(95,95,95,0)');
    rgCtx.fillStyle = grad;
    rgCtx.fillRect(cx - 20, 0, 40, 256);
  }
  const asphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.anisotropy = aniso;

  // =========================================================================
  // 2. NATURAL TERRAIN MICRO-DETAIL + NORMAL MAP (organic grass/soil/sand grain)
  // =========================================================================
  const terSize = 256;
  const [terCanvas, tCtx] = makeCanvas(terSize, terSize);
  const terImg = tCtx.createImageData(terSize, terSize);
  const terHeights = new Float32Array(terSize * terSize);

  for (let y = 0; y < terSize; y++) {
    const v = y / terSize;
    for (let x = 0; x < terSize; x++) {
      const u = x / terSize;
      const n1 = tileFbm(u, v, 8, 4);
      const n2 = tileNoise(u * 48, v * 48, 48);
      const h = n1 * 0.65 + n2 * 0.35;
      terHeights[y * terSize + x] = h;

      // Subtle neutral value modulation (keeps vertex biome hues rich & natural)
      const shade = Math.round(192 + (h - 0.5) * 92);
      const idx = (y * terSize + x) * 4;
      terImg.data[idx] = shade;
      terImg.data[idx + 1] = shade;
      terImg.data[idx + 2] = Math.max(0, shade - 4);
      terImg.data[idx + 3] = 255;
    }
  }
  tCtx.putImageData(terImg, 0, 0);
  const terrainDetail = new THREE.CanvasTexture(terCanvas);
  terrainDetail.colorSpace = THREE.SRGBColorSpace;
  terrainDetail.wrapS = THREE.RepeatWrapping;
  terrainDetail.wrapT = THREE.RepeatWrapping;
  terrainDetail.repeat.set(58, 58);
  terrainDetail.anisotropy = aniso;

  const terrainNormal = heightFieldToNormalMap(terHeights, terSize, 1.85, aniso);
  terrainNormal.repeat.set(58, 58);

  // =========================================================================
  // 3. STRATIFIED RED-ROCK SANDSTONE PBR SET (Canyon Mesas, Arch & Boulders)
  // =========================================================================
  const rockSize = 256;
  const [rockCanvas, rkCtx] = makeCanvas(rockSize, rockSize);
  const rockImg = rkCtx.createImageData(rockSize, rockSize);
  const rockHeights = new Float32Array(rockSize * rockSize);

  for (let y = 0; y < rockSize; y++) {
    const v = y / rockSize;
    for (let x = 0; x < rockSize; x++) {
      const u = x / rockSize;
      const warp = tileFbm(u, v, 4, 3) * 0.14;
      const strata = Math.sin((v + warp) * Math.PI * 16) * 0.5 + 0.5;
      const strata2 = Math.sin((v * 2.5 - warp) * Math.PI * 10) * 0.5 + 0.5;
      const cracks = tileFbm(u, v, 12, 4);
      const h = strata * 0.42 + strata2 * 0.22 + cracks * 0.36;
      rockHeights[y * rockSize + x] = h;

      // Rich Utah terracotta / ochre / iron-oxide desert varnish palette
      const r = Math.round(126 + strata * 68 + (cracks - 0.5) * 34);
      const g = Math.round(62 + strata * 44 + (cracks - 0.5) * 24);
      const b = Math.round(42 + strata2 * 24 + (cracks - 0.5) * 16);
      const idx = (y * rockSize + x) * 4;
      rockImg.data[idx] = Math.max(40, Math.min(220, r));
      rockImg.data[idx + 1] = Math.max(25, Math.min(155, g));
      rockImg.data[idx + 2] = Math.max(20, Math.min(115, b));
      rockImg.data[idx + 3] = 255;
    }
  }
  rkCtx.putImageData(rockImg, 0, 0);
  const sandstoneMap = new THREE.CanvasTexture(rockCanvas);
  sandstoneMap.colorSpace = THREE.SRGBColorSpace;
  sandstoneMap.wrapS = THREE.RepeatWrapping;
  sandstoneMap.wrapT = THREE.RepeatWrapping;
  sandstoneMap.repeat.set(2.5, 2.5);
  sandstoneMap.anisotropy = aniso;

  const sandstoneNormal = heightFieldToNormalMap(rockHeights, rockSize, 2.6, aniso);
  sandstoneNormal.repeat.set(2.5, 2.5);

  // =========================================================================
  // 4. ARCHITECTURAL POURED CONCRETE (Bridges, Podiums, Barriers, Piers)
  // =========================================================================
  const concSize = 256;
  const [concCanvas, cCtx] = makeCanvas(concSize, concSize);
  const concImg = cCtx.createImageData(concSize, concSize);
  const concHeights = new Float32Array(concSize * concSize);

  for (let y = 0; y < concSize; y++) {
    const v = y / concSize;
    for (let x = 0; x < concSize; x++) {
      const u = x / concSize;
      const n = tileFbm(u, v, 8, 4);
      const seamX = x % 128 < 2 ? -0.35 : 0;
      const seamY = y % 64 < 2 ? -0.35 : 0;
      const h = n * 0.6 + seamX + seamY;
      concHeights[y * concSize + x] = h;

      const val = Math.round(168 + (n - 0.5) * 46 + (seamX + seamY) * 75);
      const idx = (y * concSize + x) * 4;
      concImg.data[idx] = val;
      concImg.data[idx + 1] = val;
      concImg.data[idx + 2] = Math.min(255, val + 4);
      concImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(concImg, 0, 0);
  const concreteMap = new THREE.CanvasTexture(concCanvas);
  concreteMap.colorSpace = THREE.SRGBColorSpace;
  concreteMap.wrapS = THREE.RepeatWrapping;
  concreteMap.wrapT = THREE.RepeatWrapping;
  concreteMap.anisotropy = aniso;
  const concreteNormal = heightFieldToNormalMap(concHeights, concSize, 1.5, aniso);

  // =========================================================================
  // 5. PHOTOREALISTIC GLASS SKYSCRAPER CURTAIN WALL (Albedo + Normal + Emissive)
  // =========================================================================
  const [bCanvas, bCtx] = makeCanvas(512, 512);
  const [eCanvas, eCtx] = makeCanvas(512, 512);
  const bHeights = new Float32Array(256 * 256);

  bCtx.fillStyle = '#2b3442';
  bCtx.fillRect(0, 0, 512, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 16;
  const cw = 512 / cols;
  const rh = 512 / rows;

  for (let r = 0; r < rows; r++) {
    // Architectural aluminum floor spandrel
    const spGrad = bCtx.createLinearGradient(0, r * rh, 0, r * rh + 8);
    spGrad.addColorStop(0, '#64748b');
    spGrad.addColorStop(1, '#334155');
    bCtx.fillStyle = spGrad;
    bCtx.fillRect(0, r * rh, 512, 8);

    for (let c = 0; c < cols; c++) {
      const seed = hash2(r * 13.7 + 1, c * 7.9 + 3);
      const lit = seed > 0.54;
      const warm = seed > 0.72;
      const blinds = hash2(r + 10, c + 20) > 0.55;

      const gx = c * cw + 4;
      const gy = r * rh + 9;
      const gw = cw - 8;
      const gh = rh - 11;

      // Sky-tinted reflective glass pane gradient
      const paneGrad = bCtx.createLinearGradient(gx, gy, gx + gw, gy + gh);
      if (lit) {
        paneGrad.addColorStop(0, warm ? '#bfa584' : '#7ea8cf');
        paneGrad.addColorStop(1, warm ? '#82694f' : '#4a6b8c');
      } else {
        paneGrad.addColorStop(0, '#364b63');
        paneGrad.addColorStop(0.5, '#1e2c3d');
        paneGrad.addColorStop(1, '#121c29');
      }
      bCtx.fillStyle = paneGrad;
      bCtx.fillRect(gx, gy, gw, gh);

      // Subtle interior blinds / ceiling lines
      if (blinds) {
        bCtx.fillStyle = 'rgba(15, 23, 42, 0.35)';
        bCtx.fillRect(gx, gy, gw, gh * 0.38);
      }

      if (lit) {
        const eGrad = eCtx.createLinearGradient(gx, gy, gx, gy + gh);
        eGrad.addColorStop(0, warm ? '#fde68a' : '#bae6fd');
        eGrad.addColorStop(1, warm ? '#d97706' : '#0284c7');
        eCtx.fillStyle = eGrad;
        eCtx.fillRect(gx + 1, gy + 1, gw - 2, gh - 2);
      }
    }
  }

  // Mullion relief heightfield for buildingNormal
  for (let y = 0; y < 256; y++) {
    const inSpandrel = (y % 16) < 3;
    for (let x = 0; x < 256; x++) {
      const inMullion = (x % 32) < 2;
      bHeights[y * 256 + x] = inSpandrel || inMullion ? 0.9 : 0.2;
    }
  }

  const buildingFacade = new THREE.CanvasTexture(bCanvas);
  buildingFacade.colorSpace = THREE.SRGBColorSpace;
  buildingFacade.wrapS = THREE.RepeatWrapping;
  buildingFacade.wrapT = THREE.RepeatWrapping;
  buildingFacade.anisotropy = aniso;

  const buildingEmissive = new THREE.CanvasTexture(eCanvas);
  buildingEmissive.colorSpace = THREE.SRGBColorSpace;
  buildingEmissive.wrapS = THREE.RepeatWrapping;
  buildingEmissive.wrapT = THREE.RepeatWrapping;
  buildingEmissive.anisotropy = aniso;

  const buildingNormal = heightFieldToNormalMap(bHeights, 256, 1.4, aniso);

  // =========================================================================
  // 6. REALISTIC OCEAN WAVE NORMAL MAP (Tileable dual-scale sea swells + ripples)
  // =========================================================================
  const wSize = 256;
  const wHeights = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    const v = y / wSize;
    for (let x = 0; x < wSize; x++) {
      const u = x / wSize;
      const swell1 = Math.sin((u * 3 + v * 2) * Math.PI * 2) * 0.25;
      const swell2 = Math.cos((u * 5 - v * 4) * Math.PI * 2) * 0.18;
      const ripples = tileFbm(u, v, 10, 4) * 0.57;
      wHeights[y * wSize + x] = swell1 + swell2 + ripples;
    }
  }
  const waterNormal = heightFieldToNormalMap(wHeights, wSize, 1.75, aniso);
  waterNormal.repeat.set(32, 40);

  // =========================================================================
  // 7. CORRUGATED STEEL SHIPPING CONTAINER (Albedo + Normal)
  // =========================================================================
  const [ctCanvas, ctCtx] = makeCanvas(256, 128);
  const ctHeights = new Float32Array(128 * 128);
  ctCtx.fillStyle = '#dcdcdc';
  ctCtx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 8) {
    ctCtx.fillStyle = 'rgba(0,0,0,0.22)';
    ctCtx.fillRect(x, 6, 3, 116);
    ctCtx.fillStyle = 'rgba(255,255,255,0.16)';
    ctCtx.fillRect(x + 3, 6, 2, 116);
  }
  // Subtle industrial weathering & top/bottom frame beams
  ctCtx.fillStyle = 'rgba(20, 24, 30, 0.25)';
  ctCtx.fillRect(0, 0, 256, 8);
  ctCtx.fillRect(0, 120, 256, 8);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      ctHeights[y * 128 + x] = Math.sin((x / 4) * Math.PI * 2) * 0.5 + 0.5;
    }
  }
  const containerMap = new THREE.CanvasTexture(ctCanvas);
  containerMap.colorSpace = THREE.SRGBColorSpace;
  containerMap.anisotropy = aniso;
  const containerNormal = heightFieldToNormalMap(ctHeights, 128, 2.2, aniso);

  // =========================================================================
  // 8. REALISTIC PALM BARK, FEATHERED PALM FROND & PINE FOLIAGE TEXTURES
  // =========================================================================
  const [barkCanvas, bkCtx] = makeCanvas(128, 256);
  bkCtx.fillStyle = '#6f5842';
  bkCtx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 10) {
    bkCtx.fillStyle = y % 20 === 0 ? '#55412e' : '#856c52';
    bkCtx.fillRect(0, y, 128, 5);
    bkCtx.fillStyle = 'rgba(30,20,12,0.35)';
    bkCtx.fillRect(0, y + 4, 128, 2);
  }
  const palmBarkMap = new THREE.CanvasTexture(barkCanvas);
  palmBarkMap.colorSpace = THREE.SRGBColorSpace;
  palmBarkMap.wrapS = THREE.RepeatWrapping;
  palmBarkMap.wrapT = THREE.RepeatWrapping;
  palmBarkMap.repeat.set(1, 5);
  palmBarkMap.anisotropy = aniso;

  // Feathered Pinnate Palm Frond (alpha-masked realistic leaflets!)
  const [frondCanvas, frCtx] = makeCanvas(256, 512);
  frCtx.clearRect(0, 0, 256, 512);
  // Central stem rachis
  frCtx.strokeStyle = '#4e7731';
  frCtx.lineWidth = 8;
  frCtx.beginPath();
  frCtx.moveTo(128, 510);
  frCtx.lineTo(128, 18);
  frCtx.stroke();
  // Individual slender arched palm leaflets on both sides
  for (let i = 0; i < 34; i++) {
    const t = i / 33;
    const y = 490 - t * 465;
    const widthFactor = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const leafLen = 18 + widthFactor * 105;
    const hueShift = (i % 3) * 8;
    frCtx.fillStyle = `rgb(${42 + hueShift}, ${106 + Math.round(t * 28)}, ${38 + hueShift})`;
    for (const side of [-1, 1]) {
      frCtx.beginPath();
      frCtx.moveTo(128, y);
      frCtx.quadraticCurveTo(128 + side * leafLen * 0.55, y - 14, 128 + side * leafLen, y - 28);
      frCtx.quadraticCurveTo(128 + side * leafLen * 0.52, y - 4, 128, y + 9);
      frCtx.closePath();
      frCtx.fill();
    }
  }
  const palmFrondMap = new THREE.CanvasTexture(frondCanvas);
  palmFrondMap.colorSpace = THREE.SRGBColorSpace;
  palmFrondMap.anisotropy = aniso;

  // Cypress / Pine Foliage Cluster Texture
  const [pineCanvas, pCtx] = makeCanvas(128, 128);
  pCtx.fillStyle = '#254a2c';
  pCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    const x = hash2(i, 3.1) * 128;
    const y = hash2(5.7, i) * 128;
    const shade = Math.floor(hash2(i * 2.1, i * 0.9) * 35);
    pCtx.fillStyle = `rgb(${28 + shade}, ${66 + shade}, ${34 + Math.floor(shade * 0.6)})`;
    pCtx.fillRect(x, y, 4, 6);
  }
  const pineFoliageMap = new THREE.CanvasTexture(pineCanvas);
  pineFoliageMap.colorSpace = THREE.SRGBColorSpace;
  pineFoliageMap.wrapS = THREE.RepeatWrapping;
  pineFoliageMap.wrapT = THREE.RepeatWrapping;
  pineFoliageMap.anisotropy = aniso;

  // =========================================================================
  // 9. CARBON FIBER 2x2 TWILL WEAVE + SCULPTED TIRE TREAD NORMAL MAP
  // =========================================================================
  const [carbCanvas, cbCtx] = makeCanvas(64, 64);
  const cbHeights = new Float32Array(64 * 64);
  cbCtx.fillStyle = '#151921';
  cbCtx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 4) {
    for (let x = 0; x < 64; x += 4) {
      const diag = ((x / 4 + y / 4) % 2) === 0;
      cbCtx.fillStyle = diag ? '#2a3140' : '#12161e';
      cbCtx.fillRect(x, y, 4, 4);
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          cbHeights[(y + dy) * 64 + (x + dx)] = diag ? 0.78 : 0.25;
        }
      }
    }
  }
  const carbonMap = new THREE.CanvasTexture(carbCanvas);
  carbonMap.colorSpace = THREE.SRGBColorSpace;
  carbonMap.wrapS = THREE.RepeatWrapping;
  carbonMap.wrapT = THREE.RepeatWrapping;
  carbonMap.repeat.set(6, 6);
  carbonMap.anisotropy = aniso;

  const carbonNormal = heightFieldToNormalMap(cbHeights, 64, 1.3, aniso);
  carbonNormal.repeat.set(6, 6);

  // Tire tread normal map (circumferential rain grooves + angled sipes)
  const tireHeights = new Float32Array(128 * 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const u = x / 128;
      const groove = (Math.abs(u - 0.28) < 0.04 || Math.abs(u - 0.5) < 0.045 || Math.abs(u - 0.72) < 0.04) ? 0.1 : 0.8;
      const sipe = ((y + Math.round(Math.abs(x - 64) * 0.6)) % 14) < 3 ? 0.22 : 1.0;
      tireHeights[y * 128 + x] = groove * sipe;
    }
  }
  const tireNormal = heightFieldToNormalMap(tireHeights, 128, 2.0, aniso);
  tireNormal.repeat.set(1, 5);

  // =========================================================================
  // 10. REALISTIC OVERHEAD HIGHWAY GANTRY SIGN
  // =========================================================================
  const [signCanvas, sgCtx] = makeCanvas(512, 128);
  sgCtx.fillStyle = '#0d4f3c';
  sgCtx.fillRect(0, 0, 512, 128);
  sgCtx.strokeStyle = '#f8fafc';
  sgCtx.lineWidth = 6;
  sgCtx.strokeRect(8, 8, 496, 112);

  sgCtx.fillStyle = '#f8fafc';
  sgCtx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  sgCtx.textAlign = 'center';
  sgCtx.fillText('SOLARIS COAST HWY  ·  EXIT 01', 256, 56);
  sgCtx.fillStyle = '#fde047';
  sgCtx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  sgCtx.fillText('EMERALD BAY    |    RED ROCK CANYON', 256, 96);
  const highwaySignMap = new THREE.CanvasTexture(signCanvas);
  highwaySignMap.colorSpace = THREE.SRGBColorSpace;
  highwaySignMap.anisotropy = aniso;

  // =========================================================================
  // 11. STUNT RAMP CHEVRON DECK, CONTACT SHADOW & SMOKE PUFF
  // =========================================================================
  const [rampCanvas, rmCtx] = makeCanvas(256, 512);
  rmCtx.fillStyle = '#1f2633';
  rmCtx.fillRect(0, 0, 256, 512);
  // Textured steel diamond-plate dots
  rmCtx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < 512; y += 16) {
    for (let x = 24; x < 232; x += 16) {
      rmCtx.fillRect(x, y, 4, 4);
    }
  }
  rmCtx.fillStyle = '#f59e0b';
  rmCtx.fillRect(0, 0, 18, 512);
  rmCtx.fillRect(238, 0, 18, 512);
  rmCtx.strokeStyle = '#38bdf8';
  rmCtx.lineWidth = 16;
  for (let y = 44; y < 512; y += 92) {
    rmCtx.beginPath();
    rmCtx.moveTo(46, y + 48);
    rmCtx.lineTo(128, y);
    rmCtx.lineTo(210, y + 48);
    rmCtx.stroke();
  }
  const rampDeck = new THREE.CanvasTexture(rampCanvas);
  rampDeck.colorSpace = THREE.SRGBColorSpace;
  rampDeck.anisotropy = aniso;

  const [shCanvas, sCtx] = makeCanvas(128, 256);
  sCtx.clearRect(0, 0, 128, 256);
  const sGrad = sCtx.createRadialGradient(64, 128, 10, 64, 128, 62);
  sGrad.addColorStop(0, 'rgba(3, 6, 12, 0.92)');
  sGrad.addColorStop(0.55, 'rgba(3, 6, 12, 0.58)');
  sGrad.addColorStop(1, 'rgba(3, 6, 12, 0)');
  sCtx.save();
  sCtx.scale(1, 2);
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  sCtx.restore();
  const contactShadow = new THREE.CanvasTexture(shCanvas);

  const [smCanvas, smCtx] = makeCanvas(64, 64);
  const smGrad = smCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
  smGrad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
  smGrad.addColorStop(0.48, 'rgba(235, 240, 245, 0.42)');
  smGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 64, 64);
  const smokePuff = new THREE.CanvasTexture(smCanvas);

  return {
    asphaltMap,
    asphaltNormal,
    asphaltRoughness,
    terrainDetail,
    terrainNormal,
    sandstoneMap,
    sandstoneNormal,
    concreteMap,
    concreteNormal,
    buildingFacade,
    buildingNormal,
    buildingEmissive,
    waterNormal,
    containerMap,
    containerNormal,
    palmBarkMap,
    palmFrondMap,
    pineFoliageMap,
    carbonMap,
    carbonNormal,
    tireNormal,
    highwaySignMap,
    rampDeck,
    contactShadow,
    smokePuff,
    dispose: () => {
      asphaltMap.dispose();
      asphaltNormal.dispose();
      asphaltRoughness.dispose();
      terrainDetail.dispose();
      terrainNormal.dispose();
      sandstoneMap.dispose();
      sandstoneNormal.dispose();
      concreteMap.dispose();
      concreteNormal.dispose();
      buildingFacade.dispose();
      buildingNormal.dispose();
      buildingEmissive.dispose();
      waterNormal.dispose();
      containerMap.dispose();
      containerNormal.dispose();
      palmBarkMap.dispose();
      palmFrondMap.dispose();
      pineFoliageMap.dispose();
      carbonMap.dispose();
      carbonNormal.dispose();
      tireNormal.dispose();
      highwaySignMap.dispose();
      rampDeck.dispose();
      contactShadow.dispose();
      smokePuff.dispose();
    },
  };
}
