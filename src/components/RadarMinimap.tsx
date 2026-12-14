import { useEffect, useRef } from 'react';
import type { MinimapEntity } from '../game/types';
import { getWorldLayout } from '../game/worldData';

interface RadarMinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  entities: MinimapEntity[];
}

export function RadarMinimap({
  playerX,
  playerZ,
  playerHeading,
  entities,
}: RadarMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size * 0.5;
    const scale = (size * 0.44) / 460; // Fits 460m radius neatly

    ctx.clearRect(0, 0, size, size);

    // Circular radar background
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = 'rgba(9, 14, 24, 0.88)';
    ctx.fillRect(0, 0, size, size);

    // Eastern coastal water tint
    ctx.fillStyle = 'rgba(14, 116, 144, 0.35)';
    ctx.fillRect(half + 430 * scale, 0, size, size);

    const toX = (wx: number) => half + wx * scale;
    const toY = (wz: number) => half + wz * scale;

    // Cross-city boulevards
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(toX(0), toY(-370));
    ctx.lineTo(toX(0), toY(345));
    ctx.moveTo(toX(-380), toY(0));
    ctx.lineTo(toX(395), toY(0));
    ctx.stroke();

    // Grand Highway Loop
    const samples = getWorldLayout().highwaySamples;
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (let i = 0; i < samples.length; i += 3) {
      const sx = toX(samples[i].x);
      const sy = toY(samples[i].z);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.stroke();

    // Central plaza dot
    ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Entities (ramps, beacons, rivals, active waypoint)
    for (const ent of entities) {
      const ex = toX(ent.x);
      const ey = toY(ent.z);
      if (ent.kind === 'ramp') {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.65)';
        ctx.fillRect(ex - 2, ey - 2, 4, 4);
      } else if (ent.kind === 'beacon') {
        ctx.fillStyle = ent.color ?? '#0ea5e9';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'rival') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'waypoint') {
        ctx.strokeStyle = ent.color ?? '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, 6.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player Directional Arrow
    const px = toX(playerX);
    const py = toY(playerZ);
    ctx.save();
    ctx.translate(px, py);
    // In world coords +X right, +Z down on top-down map; heading=0 points +Z (down)
    ctx.rotate(-playerHeading + Math.PI);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.6, 5.2);
    ctx.lineTo(0, 2.6);
    ctx.lineTo(-4.6, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Crisp outer rim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }, [playerX, playerZ, playerHeading, entities]);

  return (
    <canvas
      ref={canvasRef}
      width={126}
      height={126}
      className="h-[96px] w-[96px] rounded-full sm:h-[126px] sm:w-[126px]"
      aria-label="Open world radar minimap"
    />
  );
}
