// Vite config: React + Tailwind v4, three split into its own chunk.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'es2020',
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
});
