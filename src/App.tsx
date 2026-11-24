// App shell: lazily boots the engine into a container, overlays HUD, pause and footer.
import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSession } from './store/hud';
import { Hud } from './ui/hud/Hud';
import { PauseMenu } from './ui/screens/PauseMenu';
import { Footer } from './ui/Footer';

interface GameHandle {
  start(): void;
  dispose(): void;
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const ready = useSession((s) => s.ready);

  useEffect(() => {
    let game: GameHandle | null = null;
    let cancelled = false;
    void import('./engine/game').then(({ Game }) => {
      if (cancelled || !host.current) return;
      game = new Game(host.current);
      game.start();
      useSession.setState({ ready: true });
    });
    return () => {
      cancelled = true;
      game?.dispose();
      useSession.setState({ ready: false });
    };
  }, []);

  return (
    <div className="fixed inset-0">
      <div ref={host} className="absolute inset-0" />
      {ready && <Hud />}
      <PauseMenu />
      <AnimatePresence>
        {!ready && (
          <motion.div
            key="boot"
            className="absolute inset-0 grid place-items-center"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.4, ease: 'easeOut' } }}
          >
            <div className="glass flex flex-col items-center gap-4 px-10 py-8">
              <div className="font-display text-xl tracking-[0.25em] text-ink">APEX HORIZON</div>
              <div className="h-1 w-56 overflow-hidden rounded-full bg-ink/10">
                <motion.div
                  className="h-full w-1/3 rounded-full bg-accent accent-glow"
                  animate={{ x: ['-100%', '300%'] }}
                  transition={{ repeat: Infinity, duration: 1.1, ease: 'easeInOut' }}
                />
              </div>
              <div className="text-xs text-ink/55">Generating terrain…</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Footer />
    </div>
  );
}
