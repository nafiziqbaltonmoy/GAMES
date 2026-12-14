import {
  Camera,
  Car,
  Flag,
  Gamepad2,
  Pause,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CameraMode, HUDTelemetry, TimeOfDay } from '../game/types';
import { RadarMinimap } from './RadarMinimap';

interface GameHUDProps {
  telemetry: HUDTelemetry;
  credits: number;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  muted: boolean;
  touchEnabled: boolean;
  onCycleCamera: () => void;
  onCycleTime: () => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onOpenMissions: () => void;
  onOpenGarage: () => void;
  onPause: () => void;
  onResetCar: () => void;
  onStartNearbyBeacon: (missionId: string) => void;
  onAbortMission: () => void;
}

export function GameHUD({
  telemetry,
  credits,
  cameraMode,
  timeOfDay,
  muted,
  touchEnabled,
  onCycleCamera,
  onCycleTime,
  onToggleMute,
  onToggleTouch,
  onOpenMissions,
  onOpenGarage,
  onPause,
  onResetCar,
  onStartNearbyBeacon,
  onAbortMission,
}: GameHUDProps) {
  const am = telemetry.activeMission;
  const speedFillPct = Math.min(100, (telemetry.speedKmh / 315) * 100);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* TOP PERIMETER BAR */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Radar Minimap + District & Credits */}
        <div className="flex items-start gap-3">
          <RadarMinimap
            playerX={telemetry.playerX}
            playerZ={telemetry.playerZ}
            playerHeading={telemetry.playerHeading}
            entities={telemetry.minimapEntities}
          />
          <div className="hidden rounded-xl border border-white/12 bg-[#0b101c]/82 px-3.5 py-2.5 sm:block">
            <div className="text-xs font-semibold text-white">{telemetry.district}</div>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-300 tabular-nums">
              <span className="font-semibold text-amber-400">{credits.toLocaleString()} CR</span>
              <span aria-hidden="true">·</span>
              <span>{am ? am.title : 'Free Roam'}</span>
            </div>
          </div>
        </div>

        {/* Top-Center: Active Mission Tracker OR Event Toast Banner */}
        <div className="flex max-w-sm flex-1 flex-col items-center gap-2">
          {am && (
            <div className="pointer-events-auto w-full max-w-xs rounded-xl border border-white/15 bg-[#0b101c]/88 px-4 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-white">{am.title}</span>
                <div className="flex items-center gap-2">
                  <span
                    className={`font-display text-sm font-extrabold tabular-nums ${
                      am.timeRemaining < 12 ? 'text-red-400' : 'text-amber-400'
                    }`}
                  >
                    {am.timeRemaining.toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    onClick={onAbortMission}
                    title="Exit mission to Free Roam"
                    aria-label="Exit mission"
                    className="flex h-6 w-6 items-center justify-center rounded bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-xs text-slate-200 tabular-nums">
                <span>
                  {am.progressCurrent.toLocaleString()} / {am.progressTarget.toLocaleString()} {am.progressUnit}
                </span>
                {am.racePosition !== undefined && (
                  <span className="font-display font-bold text-amber-300">
                    POS {am.racePosition}/{am.raceTotal}
                  </span>
                )}
                {am.damageIntegrity !== undefined && (
                  <span
                    className={`font-semibold ${
                      am.damageIntegrity < 60 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    HP {am.damageIntegrity}%
                  </span>
                )}
              </div>

              {/* Mission progress track */}
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full bg-sky-400 transition-transform duration-150"
                  style={{
                    width: `${Math.min(100, (am.progressCurrent / Math.max(1, am.progressTarget)) * 100)}%`,
                  }}
                />
              </div>
              <p className="mt-1 truncate text-[11px] text-slate-300">{am.objectiveHint}</p>
            </div>
          )}

          {/* Dynamic Drift Chain or Big Air Live Readout */}
          {telemetry.currentDriftPoints > 40 && (
            <div className="rounded-lg border border-amber-400/40 bg-[#0b101c]/88 px-3.5 py-1.5 text-center">
              <div className="font-display text-lg font-extrabold text-amber-400 tabular-nums">
                +{telemetry.currentDriftPoints.toLocaleString()} DRIFT{' '}
                <span className="text-sm text-white">x{telemetry.driftMultiplier}</span>
              </div>
            </div>
          )}

          {telemetry.airtimeMeters >= 8 && (
            <div className="rounded-lg border border-purple-400/40 bg-[#0b101c]/88 px-3.5 py-1 text-center">
              <div className="font-display text-base font-extrabold text-purple-300 tabular-nums">
                AIRTIME {telemetry.airtimeMeters}m
              </div>
            </div>
          )}

          {/* Momentary Action Event Banner */}
          {telemetry.eventBanner && (
            <div className="rounded-xl border border-white/15 bg-[#0b101c]/90 px-4 py-2 text-center">
              <div
                className="font-display text-sm font-extrabold tracking-wide sm:text-base"
                style={{ color: telemetry.eventBanner.accent }}
              >
                {telemetry.eventBanner.text}
              </div>
              {telemetry.eventBanner.subtext && (
                <div className="text-[11px] font-medium text-slate-200">
                  {telemetry.eventBanner.subtext}
                </div>
              )}
            </div>
          )}

          {/* Free Roam Nearby Mission Beacon Prompt */}
          {!am && telemetry.nearbyBeaconMissionId && telemetry.nearbyBeaconTitle && (
            <button
              type="button"
              onClick={() => onStartNearbyBeacon(telemetry.nearbyBeaconMissionId!)}
              className="pointer-events-auto font-display flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-400 bg-amber-500 px-4 py-2 text-xs font-extrabold tracking-wide text-slate-950 shadow-lg hover:bg-amber-400"
            >
              <Flag className="h-4 w-4" />
              Start {telemetry.nearbyBeaconTitle}
            </button>
          )}
        </div>

        {/* Top-Right: Compact Action Utility Strip */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenMissions}
            title="Open Missions (M)"
            className="flex min-h-[42px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b101c]/85 px-2.5 text-xs font-semibold text-white hover:bg-[#162036]"
          >
            <Flag className="h-4 w-4 text-sky-400" />
            <span className="hidden md:inline">Missions</span>
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            title="Open Garage"
            className="flex min-h-[42px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b101c]/85 px-2.5 text-xs font-semibold text-white hover:bg-[#162036]"
          >
            <Car className="h-4 w-4 text-amber-400" />
            <span className="hidden md:inline">Garage</span>
          </button>

          <button
            type="button"
            onClick={onCycleCamera}
            title={`Camera: ${cameraMode} (C)`}
            aria-label="Switch Camera"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/15 bg-[#0b101c]/85 text-slate-100 hover:bg-[#162036]"
          >
            <Camera className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onCycleTime}
            title={`Atmosphere: ${timeOfDay}`}
            aria-label="Switch Time of Day"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/15 bg-[#0b101c]/85 text-slate-100 hover:bg-[#162036]"
          >
            <Sun className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTouch}
            title={touchEnabled ? 'Hide Android Touch Controls' : 'Show Android Touch Controls'}
            aria-label="Toggle Touch Controls"
            className={`flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border transition-colors ${
              touchEnabled
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                : 'border-white/15 bg-[#0b101c]/85 text-slate-200 hover:bg-[#162036]'
            }`}
          >
            <Gamepad2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onResetCar}
            title="Reset Car to Road (R)"
            aria-label="Reset Vehicle"
            className="hidden min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/15 bg-[#0b101c]/85 text-slate-100 hover:bg-[#162036] sm:flex"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute' : 'Mute'}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="hidden min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/15 bg-[#0b101c]/85 text-slate-100 hover:bg-[#162036] sm:flex"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            title="Pause (Esc)"
            aria-label="Pause Game"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/15 bg-[#0b101c]/85 text-slate-100 hover:bg-[#162036]"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM CLUSTER: Compact Digital Speedometer + Nitro Gauge */}
      {/* Positioned cleanly at bottom-center when Android touch pads occupy left/right thumbs, or bottom-right on keyboard */}
      <div
        className={`flex items-end ${
          touchEnabled ? 'justify-center pb-2' : 'justify-end'
        }`}
      >
        <div className="w-[178px] rounded-2xl border border-white/14 bg-[#0b101c]/86 px-4 py-3 sm:w-[216px]">
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-3xl font-extrabold leading-none text-white tabular-nums sm:text-4xl">
                {telemetry.speedKmh}
              </span>
              <span className="text-[11px] font-semibold text-slate-400">KM/H</span>
            </div>
            <div className="font-display text-sm font-bold text-amber-400 tabular-nums">
              G{telemetry.gear}
            </div>
          </div>

          {/* RPM / Speed Bar */}
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${speedFillPct}%`,
                background:
                  telemetry.rpmRatio > 0.85
                    ? '#ef4444'
                    : 'linear-gradient(90deg, #f59e0b 0%, #fb923c 100%)',
              }}
            />
          </div>

          {/* Nitro Gauge */}
          <div className="mt-2 flex items-center justify-between text-[10px] font-semibold text-sky-300 tabular-nums">
            <span>NITRO</span>
            <span>{telemetry.nitro}%</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full rounded-full bg-sky-400 transition-all duration-75"
              style={{ width: `${telemetry.nitro}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
