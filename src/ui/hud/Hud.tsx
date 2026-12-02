// In-game HUD: speed, gear, rpm bar, boost bar, surface chip, camera/fps chips, controls hint.
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useHud } from '../../store/hud';
import { IDLE_RPM, REDLINE_RPM } from '../../vehicle/physics';
import { BIOME_LABEL, SURFACE_LABEL } from '../../world/terrain';

const spring = { type: 'spring', stiffness: 240, damping: 26 } as const;

function RpmBar() {
  const rpm = useHud((s) => s.rpm);
  const t = Math.min(1, Math.max(0, (rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
  const red = t > 0.86;
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
      <div className="absolute inset-y-0 right-0 w-[14%] bg-brass/35" />
      <div
        className={`h-full rounded-full transition-[width] duration-100 ease-out ${red ? 'bg-brass' : 'bg-accent accent-glow'}`}
        style={{ width: `${t * 100}%` }}
      />
    </div>
  );
}

function BoostBar() {
  const boost = useHud((s) => s.boost);
  const active = useHud((s) => s.boostActive);
  const locked = useHud((s) => s.boostLocked);
  return (
    <div className="flex items-center gap-2">
      <span className={`text-[10px] font-semibold uppercase tracking-[0.2em] ${locked ? 'text-ink/35' : 'text-ink/60'}`}>Boost</span>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-out ${locked ? 'bg-ink/30' : 'bg-accent'} ${active ? 'accent-glow' : ''}`}
          style={{ width: `${boost * 100}%` }}
        />
      </div>
    </div>
  );
}

export function Hud() {
  const speed = useHud((s) => s.speedKmh);
  const gear = useHud((s) => s.gear);
  const surface = useHud((s) => s.surface);
  const biome = useHud((s) => s.biome);
  const fps = useHud((s) => s.fps);
  const camera = useHud((s) => s.camera);
  const [hint, setHint] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(() => setHint(false), 9000);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0">
      <motion.div className="absolute left-5 top-5 flex items-center gap-3" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
        <div className="glass glass-chip px-4 py-2 font-display text-[11px] tracking-[0.28em]">APEX HORIZON</div>
        <div className="glass glass-chip px-3 py-2 text-[11px] font-medium uppercase tracking-[0.18em] text-ink/70">{BIOME_LABEL[biome]}</div>
      </motion.div>

      <motion.div className="absolute right-5 top-5 flex gap-2" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.08 }}>
        <div className="glass glass-chip px-3 py-2 text-[11px] font-medium uppercase tracking-[0.16em] text-ink/70">Cam · {camera}</div>
        <div className="glass glass-chip px-3 py-2 text-[11px] font-medium tabular-nums text-ink/70">{fps} fps</div>
      </motion.div>

      <div className="absolute inset-x-0 bottom-8 flex justify-center">
        <motion.div className="glass flex items-center gap-6 px-7 py-4" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.12 }}>
          <div className="flex items-baseline gap-2">
            <span className="w-[3ch] text-right text-5xl font-semibold tabular-nums leading-none tracking-tight text-ink">{speed}</span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-ink/50">km/h</span>
          </div>
          <div className="grid h-12 w-12 place-items-center rounded-[14px] border border-white/80 bg-white/60 text-2xl font-bold text-accent">{gear}</div>
          <div className="flex w-48 flex-col gap-2.5">
            <RpmBar />
            <BoostBar />
          </div>
          <div className="glass-chip rounded-[14px] bg-ink/5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink/70">{SURFACE_LABEL[surface]}</div>
        </motion.div>
      </div>

      <motion.div
        className="glass glass-chip absolute bottom-8 left-5 px-4 py-3 text-[11px] leading-5 text-ink/70"
        initial={{ opacity: 0, x: -16 }}
        animate={{ opacity: hint ? 1 : 0, x: hint ? 0 : -16 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      >
        <div><b className="text-ink">WASD</b> drive · <b className="text-ink">Space</b> handbrake · <b className="text-ink">Shift</b> boost</div>
        <div><b className="text-ink">C</b> camera · <b className="text-ink">R</b> reset · <b className="text-ink">Esc</b> pause</div>
      </motion.div>
    </div>
  );
}
