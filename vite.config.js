import { defineConfig } from 'vite';

// relative base so the same build works at https://azweezey.github.io/splat-viewer/
export default defineConfig({ base: './', build: { target: 'es2020', sourcemap: false } });
