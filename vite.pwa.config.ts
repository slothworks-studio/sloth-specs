import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { baseViteConfig } from './vite.base';

export default defineConfig({
  ...baseViteConfig,
  base: '/',
  plugins: [
    ...(baseViteConfig.plugins ?? []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        id: '/',
        name: 'Sloth Specs',
        short_name: 'Sloth Specs',
        description:
          'Offline local-first system architecture, traceable requirements, design system, and wireframe studio',
        start_url: '/',
        scope: '/',
        theme_color: '#0f172a',
        background_color: '#0b1120',
        display: 'standalone',
        launch_handler: {
          client_mode: ['focus-existing', 'auto'],
        },
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/downloads\//, /^\/schema\//],
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        globIgnores: ['downloads/**', 'schema/**'],
      },
    }),
  ],
  define: {
    __BUILD_TARGET__: JSON.stringify('pwa'),
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
  },
});
