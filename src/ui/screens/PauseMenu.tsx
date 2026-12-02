// Pause overlay: spring glass panel, staggered actions, quality preset switch, controls reference.
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import type { QualityPreset } from '../../engine/quality';
import { useSession } from '../../store/hud';
import { useSettings } from '../../store/settings';

const list: Variants = { show: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } };
const item: Variants = {
  hidden: { opacity: 0, x: -14 },
  show: { opacity: 1, x: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const QUALITIES: readonly QualityPreset[] = ['low', 'medium', 'high'];
const CONTROLS: ReadonlyArray<readonly [string, string]> = [
  ['W / ↑', 'Throttle'], ['S / ↓', 'Brake / reverse'], ['A D / ← →', 'Steer'], ['Space', 'Handbrake'],
  ['Shift', 'Boost'], ['C', 'Camera'], ['R', 'Reset car'], ['Esc', 'Pause'],
];

export function PauseMenu() {
  const paused = useSession((s) => s.paused);
  const setPaused = useSession((s) => s.setPaused);
  const requestReset = useSession((s) => s.requestReset);
  const quality = useSettings((s) => s.quality);
  const setQuality = useSettings((s) => s.setQuality);

  return (
    <AnimatePresence>
      {paused && (
        <motion.div
          key="pause"
          className="absolute inset-0 z-40 flex items-center bg-[#dde6f0]/30 pl-[6vw]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          <motion.div
            className="glass w-[340px] p-7"
            initial={{ x: -40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          >
            <div className="font-display text-lg tracking-[0.25em]">PAUSED</div>
            <motion.div className="mt-6 flex flex-col gap-2.5" variants={list} initial="hidden" animate="show">
              <motion.button variants={item} onClick={() => setPaused(false)} className="btn-glass rounded-[14px] bg-accent px-4 py-3 text-left text-sm font-semibold text-white accent-glow hover:!bg-[#2f78ff]">
                Resume
              </motion.button>
              <motion.button variants={item} onClick={requestReset} className="btn-glass rounded-[14px] bg-white/55 px-4 py-3 text-left text-sm font-semibold text-ink">
                Reset car
              </motion.button>
              <motion.div variants={item} className="mt-3">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink/50">Quality · AA on reload</div>
                <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-ink/5 p-1">
                  {QUALITIES.map((q) => (
                    <button
                      key={q}
                      onClick={() => setQuality(q)}
                      className={`btn-glass rounded-[11px] py-2 text-xs font-semibold capitalize ${quality === q ? 'bg-white text-accent shadow-sm' : 'text-ink/60'}`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </motion.div>
              <motion.div variants={item} className="mt-3">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink/50">Controls</div>
                <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                  {CONTROLS.map(([k, label]) => (
                    <div key={k} className="contents">
                      <span className="font-semibold text-ink">{k}</span>
                      <span className="text-ink/60">{label}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
