import type { MissionDef, PaintFinish, SaveData, VehicleSpec } from './types';

export const PAINT_FINISHES: PaintFinish[] = [
  {
    id: 'solaris_red',
    name: 'Solaris Crimson',
    hex: '#e12d39',
    accentHex: '#f59e0b',
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 1.0,
  },
  {
    id: 'riviera_cyan',
    name: 'Riviera Azure',
    hex: '#0ea5e9',
    accentHex: '#38bdf8',
    metalness: 0.82,
    roughness: 0.18,
    clearcoat: 1.0,
  },
  {
    id: 'canyon_gold',
    name: 'Canyon Amber',
    hex: '#f59e0b',
    accentHex: '#fde047',
    metalness: 0.86,
    roughness: 0.2,
    clearcoat: 1.0,
  },
  {
    id: 'emerald_gt',
    name: 'Emerald Corsa',
    hex: '#10b981',
    accentHex: '#a7f3d0',
    metalness: 0.8,
    roughness: 0.22,
    clearcoat: 1.0,
  },
  {
    id: 'pearl_white',
    name: 'Glacier Pearl',
    hex: '#f1f5f9',
    accentHex: '#ef4444',
    metalness: 0.45,
    roughness: 0.16,
    clearcoat: 1.0,
  },
  {
    id: 'obsidian_stealth',
    name: 'Obsidian Carbon',
    hex: '#1e2430',
    accentHex: '#f97316',
    metalness: 0.65,
    roughness: 0.36,
    clearcoat: 0.7,
  },
];

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'veloce_gtr',
    name: 'Veloce GT-R',
    category: 'Grand Tourer',
    price: 0,
    maxSpeedKmh: 268,
    accel: 32,
    handling: 2.85,
    driftFactor: 1.0,
    nitroPower: 1.32,
    jumpBoost: 1.0,
    defaultPaintId: 'solaris_red',
    stats: { speed: 78, accel: 76, handling: 82, nitro: 78 },
    silhouette: 'gt',
  },
  {
    id: 'kaze_driftx',
    name: 'Kaze Drift-X',
    category: 'Street Drift Coupe',
    price: 1400,
    maxSpeedKmh: 262,
    accel: 35,
    handling: 3.35,
    driftFactor: 1.35,
    nitroPower: 1.36,
    jumpBoost: 1.05,
    defaultPaintId: 'riviera_cyan',
    stats: { speed: 75, accel: 84, handling: 96, nitro: 82 },
    silhouette: 'drift',
  },
  {
    id: 'titan_baja',
    name: 'Titan Baja V10',
    category: 'Canyon Raid Buggy',
    price: 2200,
    maxSpeedKmh: 256,
    accel: 36,
    handling: 3.05,
    driftFactor: 1.12,
    nitroPower: 1.38,
    jumpBoost: 1.34,
    defaultPaintId: 'canyon_gold',
    stats: { speed: 74, accel: 86, handling: 85, nitro: 88 },
    silhouette: 'baja',
  },
  {
    id: 'apex_stradale',
    name: 'Apex Stradale',
    category: 'Hypercar Prototype',
    price: 3400,
    maxSpeedKmh: 318,
    accel: 42,
    handling: 3.15,
    driftFactor: 1.15,
    nitroPower: 1.48,
    jumpBoost: 1.18,
    defaultPaintId: 'pearl_white',
    stats: { speed: 98, accel: 96, handling: 90, nitro: 97 },
    silhouette: 'hyper',
  },
];

// Coordinates align with the highway spline in worldData.ts (radius ~360-440m open world)
export const MISSIONS: MissionDef[] = [
  {
    id: 'coastal_sprint',
    title: 'Emerald Bay Sprint',
    subtitle: 'High-speed coastal checkpoint run',
    type: 'checkpoint',
    district: 'Sunset Boulevard',
    difficulty: 'Rookie',
    timeLimitSec: 65,
    rewardCredits: 900,
    startPos: { x: 0, z: 340, heading: Math.PI * 0.5 },
    beaconPos: { x: 24, z: 332 },
    waypoints: [
      { x: 165, z: 335, radius: 18 },
      { x: 325, z: 245, radius: 18 },
      { x: 390, z: 70, radius: 18 },
      { x: 375, z: -135, radius: 18 },
      { x: 260, z: -305, radius: 18 },
      { x: 70, z: -370, radius: 18 },
      { x: -135, z: -345, radius: 18 },
      { x: -290, z: -225, radius: 20 },
    ],
    targetLabel: '8 Checkpoints',
    description:
      'Race along the sunlit coastal promenade and Emerald Bay viaduct through 8 timed gates.',
    color: '#0ea5e9',
  },
  {
    id: 'apex_duel',
    title: 'Solaris Grand Circuit',
    subtitle: 'Full-loop street race vs 3 AI rivals',
    type: 'race',
    district: 'Downtown Marina',
    difficulty: 'Pro',
    timeLimitSec: 120,
    rewardCredits: 1500,
    startPos: { x: -45, z: 342, heading: Math.PI * 0.5 },
    beaconPos: { x: -65, z: 330 },
    waypoints: [
      { x: 165, z: 335, radius: 22 },
      { x: 345, z: 215, radius: 22 },
      { x: 395, z: 10, radius: 22 },
      { x: 330, z: -220, radius: 22 },
      { x: 125, z: -365, radius: 22 },
      { x: -125, z: -350, radius: 22 },
      { x: -330, z: -185, radius: 22 },
      { x: -375, z: 40, radius: 22 },
      { x: -265, z: 255, radius: 22 },
      { x: -30, z: 342, radius: 24 },
    ],
    targetLabel: 'Finish 1st / 4',
    description:
      'Take on three tuned rival supercars in an all-out loop across city, bay, canyon, and harbor.',
    color: '#ef4444',
  },
  {
    id: 'canyon_drift',
    title: 'Red Rock Drift King',
    subtitle: 'Chain long slides through canyon bends',
    type: 'drift',
    district: 'Red Rock Canyon',
    difficulty: 'Pro',
    timeLimitSec: 75,
    rewardCredits: 1300,
    startPos: { x: -345, z: -140, heading: -Math.PI * 0.12 },
    beaconPos: { x: -310, z: -120 },
    waypoints: [
      { x: -375, z: 40, radius: 34 },
      { x: -265, z: 255, radius: 34 },
    ],
    targetScore: 10000,
    targetLabel: '10,000 Drift Pts',
    description:
      'Hold handbrake or whip corners in Red Rock Canyon to build x5 multipliers and smash 10,000 drift points.',
    color: '#f59e0b',
  },
  {
    id: 'speed_radar',
    title: 'Hyper-Speed Radar',
    subtitle: 'Trigger 4 highway speed traps',
    type: 'speedtrap',
    district: 'Emerald Bay',
    difficulty: 'Pro',
    timeLimitSec: 95,
    rewardCredits: 1400,
    startPos: { x: 280, z: 280, heading: Math.PI * 0.85 },
    beaconPos: { x: 260, z: 295 },
    waypoints: [
      { x: 392, z: 55, radius: 22, targetSpeedKmh: 185, label: 'Bay Straight (185+ km/h)' },
      { x: 295, z: -265, radius: 22, targetSpeedKmh: 200, label: 'Lighthouse Run (200+ km/h)' },
      { x: -10, z: -368, radius: 22, targetSpeedKmh: 210, label: 'Harbor Viaduct (210+ km/h)' },
      { x: -365, z: -35, radius: 22, targetSpeedKmh: 195, label: 'Canyon Floor (195+ km/h)' },
    ],
    targetLabel: '4 Speed Traps',
    description:
      'Ignite Nitro on the coastal and viaduct straights to blast through all four radar gates above target speed.',
    color: '#06b6d4',
  },
  {
    id: 'skyline_stunts',
    title: 'Skyline Stunt Tour',
    subtitle: 'Launch off mega ramps for huge airtime',
    type: 'stunt',
    district: 'Apex Harbor',
    difficulty: 'Rookie',
    timeLimitSec: 95,
    rewardCredits: 1150,
    startPos: { x: -45, z: 0, heading: 0 },
    beaconPos: { x: -20, z: 32 },
    waypoints: [
      { x: 0, z: 120, radius: 28, label: 'Boulevard Ramp' },
      { x: 185, z: 0, radius: 28, label: 'Marina Ramp' },
      { x: 0, z: -170, radius: 28, label: 'Harbor Ramp' },
      { x: -190, z: 20, radius: 28, label: 'Canyon Mesa Ramp' },
    ],
    targetScore: 180,
    targetLabel: '180m Total Jump',
    description:
      'Hit the glowing launch ramps around the central plaza and bayfront to rack up 180 meters of cumulative flight.',
    color: '#a855f7',
  },
  {
    id: 'midnight_express',
    title: 'Express Prototype Run',
    subtitle: 'Deliver fragile hypercar across the map',
    type: 'delivery',
    district: 'Apex Harbor',
    difficulty: 'Elite',
    timeLimitSec: 70,
    rewardCredits: 1800,
    startPos: { x: 45, z: -368, heading: -Math.PI * 0.5 },
    beaconPos: { x: 65, z: -348 },
    waypoints: [
      { x: -185, z: -315, radius: 20 },
      { x: -140, z: -75, radius: 20 },
      { x: 15, z: 85, radius: 20 },
      { x: 240, z: 295, radius: 22 },
    ],
    targetLabel: 'Deliver Intact',
    description:
      'Thread through downtown and canyon traffic from Apex Harbor to Sunset Marina with at least 40% chassis integrity.',
    color: '#10b981',
  },
];

export const DEFAULT_SAVE_DATA: SaveData = {
  credits: 500,
  unlockedVehicles: ['veloce_gtr'],
  selectedVehicleId: 'veloce_gtr',
  selectedPaintId: 'solaris_red',
  missionRecords: {},
  totalDistanceKm: 0,
  bestDriftScore: 0,
  longestJumpM: 0,
};

const STORAGE_KEY = 'solaris_horizon_save_v1';

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE_DATA };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...DEFAULT_SAVE_DATA,
      ...parsed,
      unlockedVehicles: Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
        ? parsed.unlockedVehicles
        : ['veloce_gtr'],
      missionRecords: parsed.missionRecords ?? {},
    };
  } catch {
    return { ...DEFAULT_SAVE_DATA };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}
