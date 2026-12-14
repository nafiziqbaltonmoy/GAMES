import { Flag, Play, RotateCcw, Star, Trophy, X } from 'lucide-react';
import { MISSIONS } from '../game/catalog';
import type { MissionResultData, SaveData } from '../game/types';

interface MissionSelectModalProps {
  saveData: SaveData;
  onStartMission: (missionId: string) => void;
  onClose: () => void;
}

export function MissionSelectModal({
  saveData,
  onStartMission,
  onClose,
}: MissionSelectModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/82 p-4 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d1322]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              Open-World Missions
            </h2>
            <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
              Choose an event to teleport directly to the starting grid ·{' '}
              <span className="font-semibold text-amber-400">
                {saveData.credits.toLocaleString()} CR
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close missions"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/12 bg-white/5 text-slate-200 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 6-Mission Grid */}
        <div className="thin-scroll grid grid-cols-1 gap-3 overflow-y-auto p-5 sm:grid-cols-2 sm:p-6">
          {MISSIONS.map((m) => {
            const rec = saveData.missionRecords[m.id];
            const stars = rec?.stars ?? 0;

            return (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-xl border border-white/12 bg-[#131b2e] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-white">
                        {m.title}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        <span style={{ color: m.color }} className="font-semibold">
                          {m.targetLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{m.district}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.difficulty}</span>
                      </div>
                    </div>

                    {/* 3-Star Rating */}
                    <div className="flex items-center gap-0.5 pt-0.5" aria-label={`${stars} of 3 stars`}>
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-4 w-4 ${
                            s <= stars
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                    {m.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3">
                  <div className="text-xs font-medium text-slate-300 tabular-nums">
                    <span className="font-semibold text-amber-400">
                      +{m.rewardCredits.toLocaleString()} CR
                    </span>
                    <span className="mx-1.5 text-slate-500">·</span>
                    <span>{m.timeLimitSec}s limit</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartMission(m.id)}
                    className="font-display flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Launch
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface MissionResultModalProps {
  result: MissionResultData;
  onRetry: () => void;
  onFreeRoam: () => void;
  onOpenMissions: () => void;
}

export function MissionResultModal({
  result,
  onRetry,
  onFreeRoam,
  onOpenMissions,
}: MissionResultModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/84 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1322] p-6 text-center">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
            result.success ? 'bg-amber-500/20 text-amber-400' : 'bg-red-500/20 text-red-400'
          }`}
        >
          {result.success ? <Trophy className="h-7 w-7" /> : <Flag className="h-7 w-7" />}
        </div>

        <h2 className="font-display mt-3 text-2xl font-extrabold text-white">
          {result.success ? 'Mission Complete' : 'Mission Failed'}
        </h2>
        <p className="mt-1 text-sm font-medium text-slate-300">{result.title}</p>
        <p className="mt-1 text-xs text-slate-400">{result.reason}</p>

        {/* Stars */}
        <div className="mt-4 flex items-center justify-center gap-2">
          {[1, 2, 3].map((s) => (
            <Star
              key={s}
              className={`h-7 w-7 ${
                s <= result.stars ? 'fill-amber-400 text-amber-400' : 'text-slate-700'
              }`}
            />
          ))}
        </div>

        {/* Summary Metrics */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#131b2e] p-3.5 text-left tabular-nums">
          <div>
            <div className="text-[11px] text-slate-400">{result.summaryMetricLabel}</div>
            <div className="font-display mt-0.5 text-base font-bold text-white">
              {result.summaryMetricValue}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Credits Earned</div>
            <div className="font-display mt-0.5 text-base font-bold text-amber-400">
              +{result.creditsEarned.toLocaleString()} CR
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onRetry}
            className="font-display flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <RotateCcw className="h-4 w-4" />
            Retry
          </button>
          <button
            type="button"
            onClick={onOpenMissions}
            className="flex min-h-[46px] flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
          >
            All Missions
          </button>
          <button
            type="button"
            onClick={onFreeRoam}
            className="flex min-h-[46px] flex-1 items-center justify-center rounded-xl border border-white/12 bg-transparent px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/8 hover:text-white"
          >
            Free Roam
          </button>
        </div>
      </div>
    </div>
  );
}
