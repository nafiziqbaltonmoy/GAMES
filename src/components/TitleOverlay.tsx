import { useEffect } from 'react';
import { Car, Flag, Play, Volume2, VolumeX } from 'lucide-react';
import type { SaveData, TimeOfDay } from '../game/types';
import { MISSIONS } from '../game/catalog';

interface TitleOverlayProps {
  saveData: SaveData;
  muted: boolean;
  timeOfDay: TimeOfDay;
  onStartFreeRoam: () => void;
  onOpenMissions: () => void;
  onOpenGarage: () => void;
  onToggleMute: () => void;
  onCycleTime: () => void;
}

export function TitleOverlay({
  saveData,
  muted,
  timeOfDay,
  onStartFreeRoam,
  onOpenMissions,
  onOpenGarage,
  onToggleMute,
  onCycleTime,
}: TitleOverlayProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStartFreeRoam();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStartFreeRoam]);

  const completedCount = Object.values(saveData.missionRecords).filter((r) => r.completed).length;
  const totalStars = Object.values(saveData.missionRecords).reduce((sum, r) => sum + r.stars, 0);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 lg:p-10">
      {/* Soft top-left & bottom-left editorial scrim so text maintains >= 4.5:1 contrast over bright sky */}
      <div
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            'linear-gradient(125deg, rgba(8,12,22,0.82) 0%, rgba(8,12,22,0.36) 42%, rgba(8,12,22,0.08) 70%, rgba(8,12,22,0.65) 100%)',
        }}
      />

      {/* Top Row: Bespoke SVG Brand Lockup + Quick Audio/Atmosphere Controls */}
      <div className="flex items-start justify-between gap-4">
        <div className="max-w-lg">
          {/* Bespoke Inline SVG Title Lockup */}
          <svg
            viewBox="0 0 420 92"
            className="h-16 w-auto sm:h-20"
            role="img"
            aria-label="Solaris Horizon"
          >
            <defs>
              <linearGradient id="solarisGold" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="55%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
            </defs>
            {/* Geometric Horizon Sun & Speed Slash Emblem */}
            <path d="M6 52 L54 52 L44 62 L6 62 Z" fill="url(#solarisGold)" />
            <path d="M12 38 A22 22 0 0 1 56 38 Z" fill="url(#solarisGold)" opacity="0.92" />
            <path d="M6 44 L62 44" stroke="#0b0f19" strokeWidth="3.5" />
            {/* Wordmark */}
            <text
              x="72"
              y="46"
              fill="#f8fafc"
              fontFamily="Oxanium, sans-serif"
              fontWeight="800"
              fontSize="40"
              letterSpacing="3.5"
            >
              SOLARIS
            </text>
            <text
              x="74"
              y="74"
              fill="url(#solarisGold)"
              fontFamily="Oxanium, sans-serif"
              fontWeight="700"
              fontSize="21"
              letterSpacing="8.5"
            >
              HORIZON
            </text>
          </svg>

          <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-200 sm:text-base">
            Open-world coastal and canyon racing built for Android touch and desktop. Roam freely, chain drifts, hit stunt ramps, and master six street missions.
          </p>

          {/* Clean unboxed progress summary */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-300 tabular-nums sm:text-sm">
            <span className="text-amber-400 font-semibold">{saveData.credits.toLocaleString()} CR</span>
            <span aria-hidden="true">·</span>
            <span>
              {completedCount}/{MISSIONS.length} Missions
            </span>
            <span aria-hidden="true">·</span>
            <span>{totalStars}/{MISSIONS.length * 3} Stars</span>
          </div>
        </div>

        {/* Top-Right Compact Utility Buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onCycleTime}
            className="min-h-[44px] rounded-lg border border-white/15 bg-[#0b101c]/85 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-[#162036] whitespace-nowrap"
          >
            {timeOfDay === 'sunset' ? 'Sunset' : timeOfDay === 'day' ? 'Midday' : 'Night'}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#0b101c]/85 text-slate-100 transition-colors hover:bg-[#162036]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Bottom Row: Primary CTA + Secondary Shortcuts + Flat Single Control Hint Line */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStartFreeRoam}
            className="font-display flex min-h-[52px] items-center gap-2.5 rounded-xl bg-amber-500 px-7 py-3 text-base font-bold tracking-wide text-slate-950 shadow-lg transition-transform hover:bg-amber-400 active:scale-[0.98] whitespace-nowrap"
          >
            <Play className="h-5 w-5 fill-current" />
            Start Driving
          </button>

          <button
            type="button"
            onClick={onOpenMissions}
            className="flex min-h-[52px] items-center gap-2 rounded-xl border border-white/15 bg-[#0b101c]/90 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#172138] whitespace-nowrap"
          >
            <Flag className="h-4 w-4 text-sky-400" />
            Missions
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="flex min-h-[52px] items-center gap-2 rounded-xl border border-white/15 bg-[#0b101c]/90 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#172138] whitespace-nowrap"
          >
            <Car className="h-4 w-4 text-amber-400" />
            Garage
          </button>
        </div>

        <p className="text-xs font-medium text-slate-300/90">
          WASD / Touch Steer · Space Drift · Shift Nitro · M Missions · C Camera · Esc Pause
        </p>
      </div>
    </div>
  );
}
