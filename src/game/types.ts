export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'garage'
  | 'missions'
  | 'mission_result';

export type CameraMode = 'chase' | 'close' | 'hood';

export type TimeOfDay = 'sunset' | 'day' | 'night';

export type SteerMode = 'buttons' | 'wheel';

export type MissionType =
  | 'checkpoint'
  | 'race'
  | 'drift'
  | 'speedtrap'
  | 'stunt'
  | 'delivery';

export interface Vec2 {
  x: number;
  z: number;
}

export interface VehicleSpec {
  id: string;
  name: string;
  category: string;
  price: number;
  maxSpeedKmh: number;
  accel: number;
  handling: number;
  driftFactor: number;
  nitroPower: number;
  jumpBoost: number;
  defaultPaintId: string;
  stats: {
    speed: number; // 1-100
    accel: number;
    handling: number;
    nitro: number;
  };
  silhouette: 'gt' | 'drift' | 'hyper' | 'baja';
}

export interface PaintFinish {
  id: string;
  name: string;
  hex: string;
  accentHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export interface MissionWaypoint {
  x: number;
  z: number;
  radius?: number;
  targetSpeedKmh?: number;
  label?: string;
}

export interface MissionDef {
  id: string;
  title: string;
  subtitle: string;
  type: MissionType;
  district: string;
  difficulty: 'Rookie' | 'Pro' | 'Elite';
  timeLimitSec: number;
  rewardCredits: number;
  startPos: { x: number; z: number; heading: number };
  beaconPos: { x: number; z: number };
  waypoints: MissionWaypoint[];
  targetScore?: number; // for drift points or stunt meters
  targetLabel: string;
  description: string;
  color: string;
}

export interface MissionRecord {
  completed: boolean;
  stars: number; // 0..3
  bestValue: number; // best time remaining, drift score, jump meters, etc.
}

export interface SaveData {
  credits: number;
  unlockedVehicles: string[];
  selectedVehicleId: string;
  selectedPaintId: string;
  missionRecords: Record<string, MissionRecord>;
  totalDistanceKm: number;
  bestDriftScore: number;
  longestJumpM: number;
}

export interface ActiveMissionHUD {
  missionId: string;
  title: string;
  type: MissionType;
  timeRemaining: number;
  progressCurrent: number;
  progressTarget: number;
  progressUnit: string;
  objectiveHint: string;
  racePosition?: number;
  raceTotal?: number;
  damageIntegrity?: number; // 0..100 for delivery mission
}

export interface MissionResultData {
  missionId: string;
  title: string;
  success: boolean;
  stars: number;
  creditsEarned: number;
  summaryMetricLabel: string;
  summaryMetricValue: string;
  reason: string;
}

export interface MinimapEntity {
  x: number;
  z: number;
  heading?: number;
  kind: 'player' | 'rival' | 'traffic' | 'waypoint' | 'beacon' | 'ramp';
  color?: string;
  label?: string;
}

export interface HUDTelemetry {
  speedKmh: number;
  rpmRatio: number; // 0..1
  gear: number; // 1..6
  nitro: number; // 0..100
  isNitroActive: boolean;
  isDrifting: boolean;
  currentDriftPoints: number;
  driftMultiplier: number;
  airtimeMeters: number;
  district: string;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  activeMission: ActiveMissionHUD | null;
  nearbyBeaconMissionId: string | null;
  nearbyBeaconTitle: string | null;
  eventBanner: { text: string; subtext?: string; accent: string } | null;
  minimapEntities: MinimapEntity[];
  fpsWarning?: boolean;
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (negative = left, positive = right)
  handbrake: boolean;
  nitro: boolean;
}
