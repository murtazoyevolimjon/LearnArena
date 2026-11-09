import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  target: 'node20',
  outDir: 'dist',
  clean: true,
  // Workspace paketi TS manba sifatida beriladi, shuning uchun bundle ichiga qo'shamiz
  noExternal: ['@learnarena/shared'],
});
