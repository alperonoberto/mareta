import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { build, version } from './scripts/version.mjs';

// `vite build --mode single` genera un único HTML autocontenido en dist-single/
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: build, __VERSION__: JSON.stringify(version) },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { target: 'es2022', outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1200 },
}));
