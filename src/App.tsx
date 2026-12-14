import { useCallback, useEffect, useRef, useState } from 'react';
import { AndroidTouchControls } from './components/AndroidTouchControls';
import { GameHUD } from './components/GameHUD';
import { GarageModal } from './components/GarageModal';
import { MissionResultModal, MissionSelectModal } from './components/MissionModal';
import { PauseModal } from './components/PauseModal';
import { TitleOverlay } from './components/TitleOverlay';
import { loadSaveData, persistSaveData } from './game/catalog';
import { OpenWorldRacingEngine } from './game/engine';
import type {
  CameraMode,
  GamePhase,
  HUDTelemetry,
  InputState,
  MissionResultData,
  SaveData,
  SteerMode,
  TimeOfDay,
} from './game/types';

const INITIAL_TELEMETRY: HUDTelemetry = {
  speedKmh: 0,
  rpmRatio: 0.15,
  gear: 1,
  nitro: 100,
  isNitroActive: false,
  isDrifting: false,
  currentDriftPoints: 0,
  driftMultiplier: 1,
  airtimeMeters: 0,
  district: 'Sunset Boulevard',
  playerX: 0,
  playerZ: 340,
  playerHeading: Math.PI * 0.5,
  activeMission: null,
  nearbyBeaconMissionId: null,
  nearbyBeaconTitle: null,
  eventBanner: null,
  minimapEntities: [],
};

function detectTouchPreferred(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    (navigator.maxTouchPoints ?? 0) > 0 ||
    window.innerWidth <= 900
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OpenWorldRacingEngine | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const [phase, setPhase] = useState<GamePhase>('title');
  const [previousPhase, setPreviousPhase] = useState<GamePhase>('title');
  const [telemetry, setTelemetry] = useState<HUDTelemetry>(INITIAL_TELEMETRY);
  const [missionResult, setMissionResult] = useState<MissionResultData | null>(null);
  const [lastMissionId, setLastMissionId] = useState<string | null>(null);

  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [muted, setMuted] = useState(false);
  const [touchEnabled, setTouchEnabled] = useState<boolean>(() => detectTouchPreferred());
  const [steerMode, setSteerMode] = useState<SteerMode>('buttons');

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const updatePhase = useCallback((next: GamePhase) => {
    setPreviousPhase(phaseRef.current);
    setPhase(next);
    engineRef.current?.setPhase(next);
  }, []);

  // Persist save changes to localStorage
  useEffect(() => {
    persistSaveData(saveData);
  }, [saveData]);

  // Mount Three.js engine once in isolated container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const initialSave = loadSaveData();
    const engine = new OpenWorldRacingEngine(
      mountEl,
      initialSave.selectedVehicleId,
      initialSave.selectedPaintId,
      {
        onTelemetry: (snap) => {
          setTelemetry(snap);
        },
        onMissionResult: (res) => {
          setMissionResult(res);
          setPhase('mission_result');
          setSaveData((prev) => {
            const existing = prev.missionRecords[res.missionId];
            const bestStars = Math.max(existing?.stars ?? 0, res.stars);
            const completed = Boolean(existing?.completed || res.success);
            return {
              ...prev,
              credits: prev.credits + res.creditsEarned,
              missionRecords: {
                ...prev.missionRecords,
                [res.missionId]: {
                  completed,
                  stars: bestStars,
                  bestValue: existing?.bestValue ?? 0,
                },
              },
            };
          });
        },
        onDistanceDelta: (km, bestDrift, longestJump) => {
          setSaveData((prev) => ({
            ...prev,
            totalDistanceKm: prev.totalDistanceKm + km,
            bestDriftScore: Math.max(prev.bestDriftScore, bestDrift),
            longestJumpM: Math.max(prev.longestJumpM, longestJump),
          }));
        },
        onShortcut: (action) => {
          if (action === 'pause') {
            const curr = phaseRef.current;
            if (curr === 'playing') {
              setPhase('paused');
              engine.setPhase('paused');
            } else if (curr === 'paused' || curr === 'missions' || curr === 'garage') {
              setPhase('playing');
              engine.setPhase('playing');
            }
          } else if (action === 'missions') {
            setPhase('missions');
            engine.setPhase('missions');
          } else if (action === 'camera') {
            const nextCam = engine.cycleCameraMode();
            setCameraMode(nextCam);
          } else if (action === 'reset') {
            engine.resetCarToRoad();
          }
        },
      },
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Handlers
  const handleStartFreeRoam = useCallback(() => {
    updatePhase('playing');
  }, [updatePhase]);

  const handleStartMission = useCallback((missionId: string) => {
    setLastMissionId(missionId);
    setMissionResult(null);
    setPhase('playing');
    engineRef.current?.startMission(missionId);
  }, []);

  const handleAbortMission = useCallback(() => {
    engineRef.current?.abortMissionToFreeRoam();
  }, []);

  const handleCycleCamera = useCallback(() => {
    if (!engineRef.current) return;
    setCameraMode(engineRef.current.cycleCameraMode());
  }, []);

  const handleCycleTime = useCallback(() => {
    if (!engineRef.current) return;
    setTimeOfDay(engineRef.current.cycleTimeOfDay());
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.audio.setMuted(next);
      return next;
    });
  }, []);

  const handleTouchInput = useCallback((partial: Partial<InputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleSelectVehicle = useCallback(
    (vehicleId: string) => {
      setSaveData((prev) => ({ ...prev, selectedVehicleId: vehicleId }));
      engineRef.current?.setVehicleAndPaint(vehicleId, saveData.selectedPaintId);
    },
    [saveData.selectedPaintId],
  );

  const handleUnlockVehicle = useCallback(
    (vehicleId: string, price: number) => {
      setSaveData((prev) => {
        if (prev.credits < price || prev.unlockedVehicles.includes(vehicleId)) return prev;
        return {
          ...prev,
          credits: prev.credits - price,
          unlockedVehicles: [...prev.unlockedVehicles, vehicleId],
          selectedVehicleId: vehicleId,
        };
      });
      engineRef.current?.setVehicleAndPaint(vehicleId, saveData.selectedPaintId);
    },
    [saveData.selectedPaintId],
  );

  const handleSelectPaint = useCallback(
    (paintId: string) => {
      setSaveData((prev) => ({ ...prev, selectedPaintId: paintId }));
      engineRef.current?.setVehicleAndPaint(saveData.selectedVehicleId, paintId);
    },
    [saveData.selectedVehicleId],
  );

  const handleResetCar = useCallback(() => {
    engineRef.current?.resetCarToRoad();
    if (phaseRef.current === 'paused') {
      updatePhase('playing');
    }
  }, [updatePhase]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0f19]">
      {/* Isolated WebGL Viewport Container (React re-renders never touch this DOM node) */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleOverlay
          saveData={saveData}
          muted={muted}
          timeOfDay={timeOfDay}
          onStartFreeRoam={handleStartFreeRoam}
          onOpenMissions={() => updatePhase('missions')}
          onOpenGarage={() => updatePhase('garage')}
          onToggleMute={handleToggleMute}
          onCycleTime={handleCycleTime}
        />
      )}

      {/* Active Driving HUD + Android Multi-Touch Overlay */}
      {phase === 'playing' && (
        <>
          <GameHUD
            telemetry={telemetry}
            credits={saveData.credits}
            cameraMode={cameraMode}
            timeOfDay={timeOfDay}
            muted={muted}
            touchEnabled={touchEnabled}
            onCycleCamera={handleCycleCamera}
            onCycleTime={handleCycleTime}
            onToggleMute={handleToggleMute}
            onToggleTouch={() => setTouchEnabled((v) => !v)}
            onOpenMissions={() => updatePhase('missions')}
            onOpenGarage={() => updatePhase('garage')}
            onPause={() => updatePhase('paused')}
            onResetCar={handleResetCar}
            onStartNearbyBeacon={handleStartMission}
            onAbortMission={handleAbortMission}
          />

          {touchEnabled && (
            <AndroidTouchControls
              steerMode={steerMode}
              nitro={telemetry.nitro}
              onToggleSteerMode={() =>
                setSteerMode((m) => (m === 'buttons' ? 'wheel' : 'buttons'))
              }
              onInputChange={handleTouchInput}
            />
          )}
        </>
      )}

      {/* Live 3D Showcase Garage */}
      {phase === 'garage' && (
        <GarageModal
          saveData={saveData}
          onSelectVehicle={handleSelectVehicle}
          onUnlockVehicle={handleUnlockVehicle}
          onSelectPaint={handleSelectPaint}
          onCloseAndDrive={() =>
            updatePhase(previousPhase === 'title' ? 'playing' : 'playing')
          }
        />
      )}

      {/* Missions Directory Modal */}
      {phase === 'missions' && (
        <MissionSelectModal
          saveData={saveData}
          onStartMission={handleStartMission}
          onClose={() =>
            updatePhase(previousPhase === 'title' ? 'title' : 'playing')
          }
        />
      )}

      {/* Mission Result Modal */}
      {phase === 'mission_result' && missionResult && (
        <MissionResultModal
          result={missionResult}
          onRetry={() => {
            if (lastMissionId) handleStartMission(lastMissionId);
          }}
          onOpenMissions={() => updatePhase('missions')}
          onFreeRoam={() => updatePhase('playing')}
        />
      )}

      {/* Pause Overlay */}
      {phase === 'paused' && (
        <PauseModal
          saveData={saveData}
          hasActiveMission={Boolean(telemetry.activeMission)}
          cameraMode={cameraMode}
          timeOfDay={timeOfDay}
          muted={muted}
          touchEnabled={touchEnabled}
          onResume={() => updatePhase('playing')}
          onRestartMission={() => {
            if (lastMissionId) handleStartMission(lastMissionId);
          }}
          onOpenMissions={() => updatePhase('missions')}
          onOpenGarage={() => updatePhase('garage')}
          onResetCar={handleResetCar}
          onCycleCamera={handleCycleCamera}
          onCycleTime={handleCycleTime}
          onToggleMute={handleToggleMute}
          onToggleTouch={() => setTouchEnabled((v) => !v)}
          onExitToTitle={() => {
            engineRef.current?.abortMissionToFreeRoam();
            updatePhase('title');
          }}
        />
      )}
    </main>
  );
}
