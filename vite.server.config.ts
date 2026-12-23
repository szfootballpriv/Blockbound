import { defineConfig } from 'vite';

/** The multiplayer server for Node: dist-server/main.js and the chunk worker beside it. Nothing else is needed to run it, no node_modules either. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: true, target: 'node22', outDir: 'dist-server', sourcemap: true, minify: false,
    rollupOptions: { input: { main: 'server/main.ts', chunkWorker: 'server/chunkWorker.ts' }, output: { entryFileNames: '[name].js', chunkFileNames: '[name].js' } },
  },
});
