import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Flame, Octagon, SlidersHorizontal } from 'lucide-react';
import type { InputState, SteerMode } from '../game/types';

interface AndroidTouchControlsProps {
  steerMode: SteerMode;
  nitro: number;
  onToggleSteerMode: () => void;
  onInputChange: (partial: Partial<InputState>) => void;
}

/**
 * Multi-touch Android racing controls with independent pointer tracking
 * so players can simultaneously steer, accelerate, drift, and trigger Nitro.
 */
export function AndroidTouchControls({
  steerMode,
  nitro,
  onToggleSteerMode,
  onInputChange,
}: AndroidTouchControlsProps) {
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const [gasPressed, setGasPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [driftPressed, setDriftPressed] = useState(false);
  const [nitroPressed, setNitroPressed] = useState(false);
  const [sliderValue, setSliderValue] = useState(0);

  const leftPointers = useRef(new Set<number>());
  const rightPointers = useRef(new Set<number>());
  const gasPointers = useRef(new Set<number>());
  const brakePointers = useRef(new Set<number>());
  const driftPointers = useRef(new Set<number>());
  const nitroPointers = useRef(new Set<number>());
  const sliderTrackRef = useRef<HTMLDivElement | null>(null);
  const sliderPointerId = useRef<number | null>(null);

  const syncButtonSteer = () => {
    const l = leftPointers.current.size > 0;
    const r = rightPointers.current.size > 0;
    setLeftPressed(l);
    setRightPressed(r);
    onInputChange({ steer: (r ? 1 : 0) - (l ? 1 : 0) });
  };

  const updateSliderFromClientX = (clientX: number) => {
    const el = sliderTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
    const clamped = Math.max(-1, Math.min(1, norm));
    setSliderValue(clamped);
    onInputChange({ steer: clamped });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-4 sm:px-6 sm:pb-6">
      {/* Left Thumb Zone: Steering Controls */}
      <div className="pointer-events-auto flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={onToggleSteerMode}
          className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b101c]/82 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
          {steerMode === 'buttons' ? 'Pad Steer' : 'Analog Steer'}
        </button>

        {steerMode === 'buttons' ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Steer Left"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                leftPointers.current.add(e.pointerId);
                syncButtonSteer();
              }}
              onPointerUp={(e) => {
                leftPointers.current.delete(e.pointerId);
                syncButtonSteer();
              }}
              onPointerCancel={(e) => {
                leftPointers.current.delete(e.pointerId);
                syncButtonSteer();
              }}
              className={`touch-control-surface flex h-[74px] w-[78px] items-center justify-center rounded-2xl border transition-transform ${
                leftPressed
                  ? 'scale-95 border-amber-400 bg-amber-500/35 text-white'
                  : 'border-white/20 bg-[#0b101c]/80 text-slate-100'
              }`}
            >
              <ArrowLeft className="h-8 w-8" />
            </button>

            <button
              type="button"
              aria-label="Steer Right"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                rightPointers.current.add(e.pointerId);
                syncButtonSteer();
              }}
              onPointerUp={(e) => {
                rightPointers.current.delete(e.pointerId);
                syncButtonSteer();
              }}
              onPointerCancel={(e) => {
                rightPointers.current.delete(e.pointerId);
                syncButtonSteer();
              }}
              className={`touch-control-surface flex h-[74px] w-[78px] items-center justify-center rounded-2xl border transition-transform ${
                rightPressed
                  ? 'scale-95 border-amber-400 bg-amber-500/35 text-white'
                  : 'border-white/20 bg-[#0b101c]/80 text-slate-100'
              }`}
            >
              <ArrowRight className="h-8 w-8" />
            </button>
          </div>
        ) : (
          <div
            ref={sliderTrackRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              sliderPointerId.current = e.pointerId;
              updateSliderFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (sliderPointerId.current === e.pointerId) {
                updateSliderFromClientX(e.clientX);
              }
            }}
            onPointerUp={(e) => {
              if (sliderPointerId.current === e.pointerId) {
                sliderPointerId.current = null;
                setSliderValue(0);
                onInputChange({ steer: 0 });
              }
            }}
            onPointerCancel={(e) => {
              if (sliderPointerId.current === e.pointerId) {
                sliderPointerId.current = null;
                setSliderValue(0);
                onInputChange({ steer: 0 });
              }
            }}
            className="touch-control-surface relative flex h-[74px] w-[178px] items-center rounded-2xl border border-white/20 bg-[#0b101c]/82 px-3"
          >
            <div className="h-1.5 w-full rounded-full bg-white/15" />
            <div
              className="pointer-events-none absolute top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-amber-400 bg-[#141c2f] text-xs font-bold text-amber-300 shadow"
              style={{ left: `${50 + sliderValue * 36}%` }}
            >
              STEER
            </div>
          </div>
        )}
      </div>

      {/* Right Thumb Zone: Nitro, Drift, Brake & Gas Pedals */}
      <div className="pointer-events-auto flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Handbrake Drift"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              driftPointers.current.add(e.pointerId);
              setDriftPressed(true);
              onInputChange({ handbrake: true });
            }}
            onPointerUp={(e) => {
              driftPointers.current.delete(e.pointerId);
              const active = driftPointers.current.size > 0;
              setDriftPressed(active);
              onInputChange({ handbrake: active });
            }}
            onPointerCancel={(e) => {
              driftPointers.current.delete(e.pointerId);
              const active = driftPointers.current.size > 0;
              setDriftPressed(active);
              onInputChange({ handbrake: active });
            }}
            className={`touch-control-surface font-display flex h-[54px] min-w-[74px] items-center justify-center rounded-xl border px-3 text-xs font-bold tracking-wider transition-transform ${
              driftPressed
                ? 'scale-95 border-amber-400 bg-amber-500/40 text-white'
                : 'border-white/20 bg-[#0b101c]/82 text-amber-300'
            }`}
          >
            DRIFT
          </button>

          <button
            type="button"
            aria-label="Nitro Boost"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              nitroPointers.current.add(e.pointerId);
              setNitroPressed(true);
              onInputChange({ nitro: true });
            }}
            onPointerUp={(e) => {
              nitroPointers.current.delete(e.pointerId);
              const active = nitroPointers.current.size > 0;
              setNitroPressed(active);
              onInputChange({ nitro: active });
            }}
            onPointerCancel={(e) => {
              nitroPointers.current.delete(e.pointerId);
              const active = nitroPointers.current.size > 0;
              setNitroPressed(active);
              onInputChange({ nitro: active });
            }}
            className={`touch-control-surface font-display flex h-[54px] min-w-[82px] items-center justify-center gap-1 rounded-xl border px-3 text-xs font-bold tracking-wider transition-transform ${
              nitroPressed
                ? 'scale-95 border-sky-300 bg-sky-500/45 text-white'
                : nitro > 15
                  ? 'border-sky-400/50 bg-[#0b1829]/88 text-sky-300'
                  : 'border-white/15 bg-[#0b101c]/70 text-slate-400'
            }`}
          >
            <Flame className="h-4 w-4" />
            NOS
          </button>
        </div>

        <div className="flex items-end gap-3">
          {/* Brake / Reverse Pedal */}
          <button
            type="button"
            aria-label="Brake or Reverse"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              brakePointers.current.add(e.pointerId);
              setBrakePressed(true);
              onInputChange({ brake: 1 });
            }}
            onPointerUp={(e) => {
              brakePointers.current.delete(e.pointerId);
              const active = brakePointers.current.size > 0;
              setBrakePressed(active);
              onInputChange({ brake: active ? 1 : 0 });
            }}
            onPointerCancel={(e) => {
              brakePointers.current.delete(e.pointerId);
              const active = brakePointers.current.size > 0;
              setBrakePressed(active);
              onInputChange({ brake: active ? 1 : 0 });
            }}
            className={`touch-control-surface font-display flex h-[68px] w-[72px] flex-col items-center justify-center rounded-2xl border text-[11px] font-bold tracking-wide transition-transform ${
              brakePressed
                ? 'scale-95 border-red-400 bg-red-600/45 text-white'
                : 'border-white/20 bg-[#0b101c]/82 text-red-300'
            }`}
          >
            <Octagon className="mb-0.5 h-5 w-5" />
            BRAKE
          </button>

          {/* Tall Gas / Throttle Pedal */}
          <button
            type="button"
            aria-label="Accelerate"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              gasPointers.current.add(e.pointerId);
              setGasPressed(true);
              onInputChange({ throttle: 1 });
            }}
            onPointerUp={(e) => {
              gasPointers.current.delete(e.pointerId);
              const active = gasPointers.current.size > 0;
              setGasPressed(active);
              onInputChange({ throttle: active ? 1 : 0 });
            }}
            onPointerCancel={(e) => {
              gasPointers.current.delete(e.pointerId);
              const active = gasPointers.current.size > 0;
              setGasPressed(active);
              onInputChange({ throttle: active ? 1 : 0 });
            }}
            className={`touch-control-surface font-display flex h-[92px] w-[78px] flex-col items-center justify-center rounded-2xl border text-xs font-extrabold tracking-wider transition-transform ${
              gasPressed
                ? 'scale-95 border-emerald-300 bg-emerald-500/45 text-white'
                : 'border-emerald-400/45 bg-[#0a1c1a]/88 text-emerald-300'
            }`}
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
}
