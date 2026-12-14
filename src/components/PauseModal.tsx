import { Car, Flag, Gamepad2, Home, Play, RotateCcw, Sun, Volume2, VolumeX } from 'lucide-react';
import type { CameraMode, SaveData, TimeOfDay } from '../game/types';

interface PauseModalProps {
  saveData: SaveData;
  hasActiveMission: boolean;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  muted: boolean;
  touchEnabled: boolean;
  onResume: () => void;
  onRestartMission: () => void;
  onOpenMissions: () => void;
  onOpenGarage: () => void;
  onResetCar: () => void;
  onCycleCamera: () => void;
  onCycleTime: () => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onExitToTitle: () => void;
}

export function PauseModal({
  saveData,
  hasActiveMission,
  cameraMode,
  timeOfDay,
  muted,
  touchEnabled,
  onResume,
  onRestartMission,
  onOpenMissions,
  onOpenGarage,
  onResetCar,
  onCycleCamera,
  onCycleTime,
  onToggleMute,
  onToggleTouch,
  onExitToTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/82 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1322] p-6">
        <h2 className="font-display text-2xl font-extrabold text-white">Paused</h2>
        <p className="mt-1 text-xs text-slate-400 tabular-nums">
          {saveData.totalDistanceKm.toFixed(1)} km driven · Best Drift{' '}
          {saveData.bestDriftScore.toLocaleString()} pts · Longest Jump {saveData.longestJumpM}m
        </p>

        {/* Primary Actions */}
        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <Play className="h-4 w-4 fill-current" />
            Resume Driving
          </button>

          {hasActiveMission && (
            <button
              type="button"
              onClick={onRestartMission}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/8 px-4 py-2 text-sm font-semibold text-white hover:bg-white/14"
            >
              <RotateCcw className="h-4 w-4" />
              Restart Mission
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenMissions}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#131b2e] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1a2540]"
            >
              <Flag className="h-4 w-4 text-sky-400" />
              Missions
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#131b2e] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1a2540]"
            >
              <Car className="h-4 w-4 text-amber-400" />
              Garage
            </button>
          </div>
        </div>

        {/* Settings Toggles */}
        <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/10 pt-4 text-xs">
          <button
            type="button"
            onClick={onCycleTime}
            className="flex min-h-[42px] items-center justify-between rounded-lg border border-white/10 bg-[#131b2e] px-3 text-slate-200 hover:bg-[#1a2540]"
          >
            <span className="flex items-center gap-1.5">
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              Time
            </span>
            <span className="font-semibold capitalize text-white">{timeOfDay}</span>
          </button>

          <button
            type="button"
            onClick={onCycleCamera}
            className="flex min-h-[42px] items-center justify-between rounded-lg border border-white/10 bg-[#131b2e] px-3 text-slate-200 hover:bg-[#1a2540]"
          >
            <span>Camera</span>
            <span className="font-semibold capitalize text-white">{cameraMode}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTouch}
            className="flex min-h-[42px] items-center justify-between rounded-lg border border-white/10 bg-[#131b2e] px-3 text-slate-200 hover:bg-[#1a2540]"
          >
            <span className="flex items-center gap-1.5">
              <Gamepad2 className="h-3.5 w-3.5 text-sky-400" />
              Touch UI
            </span>
            <span className="font-semibold text-white">{touchEnabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex min-h-[42px] items-center justify-between rounded-lg border border-white/10 bg-[#131b2e] px-3 text-slate-200 hover:bg-[#1a2540]"
          >
            <span className="flex items-center gap-1.5">
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
              Audio
            </span>
            <span className="font-semibold text-white">{muted ? 'Muted' : 'On'}</span>
          </button>
        </div>

        {/* Bottom Reset & Title Actions */}
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={onResetCar}
            className="min-h-[40px] text-xs font-semibold text-slate-300 hover:text-white"
          >
            Reset Car to Highway
          </button>
          <button
            type="button"
            onClick={onExitToTitle}
            className="flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-red-300 hover:text-red-200"
          >
            <Home className="h-3.5 w-3.5" />
            Title Screen
          </button>
        </div>
      </div>
    </div>
  );
}
