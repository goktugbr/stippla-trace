import { defineConfig } from 'vitest/config';
export default defineConfig({ base: './', clearScreen: false, server: { port: 5199, strictPort: true }, build: { target: 'es2022', chunkSizeWarningLimit: 3000 }, test: { include: ['tests/**/*.test.ts'] } });
