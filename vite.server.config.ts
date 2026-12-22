import { defineConfig } from 'vite';

/** The multiplayer server as two files for Node: dist-server/main.js and the chunk worker beside it. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: true, target: 'node22', outDir: 'dist-server', sourcemap: true, minify: false,
    rollupOptions: { input: { main: 'server/main.ts', chunkWorker: 'server/chunkWorker.ts' }, output: { entryFileNames: '[name].js', chunkFileNames: '[name].js' } },
  },
});
