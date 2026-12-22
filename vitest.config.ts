import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Configuración aparte de vite.config.ts: los tests no necesitan la PWA ni los chunks de build.
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify('1.0.0'),
    __APP_COMMIT__: JSON.stringify('abc1234'),
    __APP_BUILT_AT__: JSON.stringify('2026-01-10T12:00:00Z'),
  },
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
