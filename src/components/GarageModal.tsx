import { Check, Lock, Play, X } from 'lucide-react';
import { PAINT_FINISHES, VEHICLES } from '../game/catalog';
import type { SaveData } from '../game/types';

interface GarageModalProps {
  saveData: SaveData;
  onSelectVehicle: (vehicleId: string) => void;
  onUnlockVehicle: (vehicleId: string, price: number) => void;
  onSelectPaint: (paintId: string) => void;
  onCloseAndDrive: () => void;
}

/**
 * Ergonomic Bottom-Dock Garage: keeps the center 3D viewport completely open
 * while orbiting the live clearcoat supercar as you swap chassis & paint finishes.
 */
export function GarageModal({
  saveData,
  onSelectVehicle,
  onUnlockVehicle,
  onSelectPaint,
  onCloseAndDrive,
}: GarageModalProps) {
  const activeVehicle =
    VEHICLES.find((v) => v.id === saveData.selectedVehicleId) ?? VEHICLES[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Minimal Garage Header */}
      <div className="pointer-events-auto flex items-center justify-between gap-4">
        <div className="rounded-xl border border-white/15 bg-[#0b101c]/90 px-4 py-2.5">
          <div className="font-display text-base font-bold text-white sm:text-lg">
            Solaris Garage · {activeVehicle.name}
          </div>
          <div className="text-xs text-slate-300 tabular-nums">
            {activeVehicle.category} ·{' '}
            <span className="font-semibold text-amber-400">
              {saveData.credits.toLocaleString()} CR
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onCloseAndDrive}
          className="font-display flex min-h-[46px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400 whitespace-nowrap"
        >
          <Play className="h-4 w-4 fill-current" />
          Drive Now
        </button>
      </div>

      {/* Bottom Dock: Vehicles + Paint Swatches + Performance Stats */}
      <div className="pointer-events-auto mx-auto w-full max-w-4xl rounded-2xl border border-white/15 bg-[#0b101c]/92 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Vehicle Selector Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:flex-1">
            {VEHICLES.map((v) => {
              const unlocked = saveData.unlockedVehicles.includes(v.id);
              const selected = saveData.selectedVehicleId === v.id;
              const canAfford = saveData.credits >= v.price;

              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    if (unlocked) {
                      onSelectVehicle(v.id);
                    } else if (canAfford) {
                      onUnlockVehicle(v.id, v.price);
                    }
                  }}
                  className={`flex min-h-[76px] flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500/15'
                      : unlocked
                        ? 'border-white/12 bg-white/5 hover:border-white/30'
                        : canAfford
                          ? 'border-emerald-400/50 bg-emerald-500/10 hover:bg-emerald-500/20'
                          : 'border-white/10 bg-white/[0.03] opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display truncate text-xs font-bold text-white sm:text-sm">
                      {v.name}
                    </span>
                    {selected ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    ) : !unlocked ? (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-300 tabular-nums">
                    {unlocked
                      ? `${v.maxSpeedKmh} km/h`
                      : `Unlock · ${v.price.toLocaleString()} CR`}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Paint Swatches + Active Spec Bars */}
          <div className="flex flex-col gap-3 border-t border-white/10 pt-3 lg:w-72 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-300">
                <span>Clearcoat Paint</span>
                <span className="text-white">
                  {PAINT_FINISHES.find((p) => p.id === saveData.selectedPaintId)?.name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {PAINT_FINISHES.map((paint) => {
                  const active = saveData.selectedPaintId === paint.id;
                  return (
                    <button
                      key={paint.id}
                      type="button"
                      title={paint.name}
                      aria-label={paint.name}
                      onClick={() => onSelectPaint(paint.id)}
                      className={`h-9 w-9 rounded-full border-2 transition-transform ${
                        active ? 'scale-110 border-white' : 'border-white/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: paint.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Compact 4-Stat Grid */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] tabular-nums">
              {(
                [
                  ['Top Speed', activeVehicle.stats.speed],
                  ['Accel', activeVehicle.stats.accel],
                  ['Handling', activeVehicle.stats.handling],
                  ['Nitro', activeVehicle.stats.nitro],
                ] as const
              ).map(([label, val]) => (
                <div key={label}>
                  <div className="flex justify-between text-slate-300">
                    <span>{label}</span>
                    <span className="font-semibold text-white">{val}</span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/12">
                    <div
                      className="h-full rounded-full bg-amber-400"
                      style={{ width: `${val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Dismiss footer row on mobile */}
        <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-xs text-slate-400">
          <span>Complete open-world missions to earn credits and unlock every supercar.</span>
          <button
            type="button"
            onClick={onCloseAndDrive}
            className="ml-3 flex items-center gap-1 font-semibold text-slate-200 hover:text-white whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
