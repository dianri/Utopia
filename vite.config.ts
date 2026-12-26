import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import packageJson from './package.json';

function gitShortHash(): string {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromVercel) return fromVercel.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'dev';
  }
}

const commit = gitShortHash();
const builtAt = new Date().toISOString();

/** Publica /version.json, con el que la app sabe si hay una versión más nueva que la suya. */
function versionJsonPlugin(): Plugin {
  const body = JSON.stringify({ version: packageJson.version, commit, builtAt });
  return {
    name: 'utopia-version-json',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(body);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: body });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __APP_COMMIT__: JSON.stringify(commit),
    __APP_BUILT_AT__: JSON.stringify(builtAt),
  },
  plugins: [
    react(),
    versionJsonPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'radar.svg'],
      manifest: {
        name: 'Las Meriendas: Monster Hunt',
        short_name: 'MonsterHunt',
        description: 'Juego cooperativo táctico de geolocalización en tiempo real contra el Monstruo de Las Meriendas',
        theme_color: '#080c10',
        background_color: '#080c10',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: '/radar.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: '/radar.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}'],
        // version.json se consulta siempre al servidor: precargado, nunca avisaría de una versión nueva.
        // Los dibujos de un modo que puede estar cerrado no se descargan hasta entrar en él.
        globIgnores: ['**/node_modules/**/*', 'version.json', 'assets/modes/story/**', '**/vision_*'],
        navigateFallbackDenylist: [/^\/version\.json/],
        runtimeCaching: [
          {
            // Lo que dibuja la cara a partir del selfie: unos 10 MB que solo se descargan una vez
            urlPattern: /\/assets\/(vision_|modes\/story\/models\/)/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'story-face-cache',
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'openfreemap-tiles-cache',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 7 // 7 días
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          'maplibre': ['maplibre-gl'],
          'supabase': ['@supabase/supabase-js'],
          'vendor': ['react', 'react-dom', 'lucide-react', 'canvas-confetti']
        }
      }
    }
  }
});
