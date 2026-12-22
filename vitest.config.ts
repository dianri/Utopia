import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Configuración aparte de vite.config.ts: los tests no necesitan la PWA ni los chunks de build.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    restoreMocks: false,
    // La app registra en consola cada movimiento; solo interesa si un test falla.
    silent: 'passed-only',
    testTimeout: 30_000,
  },
});
