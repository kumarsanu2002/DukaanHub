import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

const proxy = {
  '/api': { target: 'http://localhost:4000', changeOrigin: true },
  '/socket.io': { target: 'http://localhost:4000', changeOrigin: true, ws: true },
  '/uploads': { target: 'http://localhost:4000', changeOrigin: true },
  '^/store/': { target: 'http://localhost:4000', changeOrigin: true },
  '/sitemap.xml': { target: 'http://localhost:4000', changeOrigin: true },
  '/robots.txt': { target: 'http://localhost:4000', changeOrigin: true },
};

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // The app shows its own "new version ready" bar and registers the worker
      // through useRegisterSW, so the plugin does not inject a second script.
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'sw-push.js'],
      manifest: {
        id: '/',
        name: 'DukaanHub – Your shop, online',
        short_name: 'DukaanHub',
        description:
          'Create your own online store, manage orders and receive direct UPI payments. No commission.',
        lang: 'en-IN',
        dir: 'ltr',
        theme_color: '#0f766e',
        background_color: '#ffffff',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        categories: ['shopping', 'business'],
        prefer_related_applications: false,
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Marketplace', short_name: 'Shop', url: '/marketplace', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'My orders', short_name: 'Orders', url: '/orders', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Shop dashboard', short_name: 'Dashboard', url: '/dashboard', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // The generated worker imports our push and notificationclick handlers.
        importScripts: ['sw-push.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Navigation requests get the cached app shell. The app shows an offline
        // bar and keeps open pages on screen. API and socket calls never use the cache.
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/socket\.io\//,
          /^\/uploads\//,
          /^\/store\//,
          /^\/sitemap\.xml$/,
          /^\/robots\.txt$/,
        ],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Never cache API responses: they can contain private data.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'dukaanhub-images',
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 7 },
            },
          },
        ],
      },
      // Keep the service worker out of development; test PWA behaviour on a production build.
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  server: {
    port: 3001,
    host: '0.0.0.0',
    strictPort: true,
    // Allow the preview proxy hosts used in the cloud workspace.
    allowedHosts: ['.agent37.app', '.freebuff.site'],
    proxy,
  },
  preview: {
    port: 3001,
    host: '0.0.0.0',
    strictPort: true,
    proxy,
  },
  build: {
    // Source maps are written for error tracking but not linked from the bundles.
    sourcemap: 'hidden',
    rollupOptions: {
      output: {
        // Long-lived vendor chunks stay cached when app code changes.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-router') || id.includes('@remix-run')) return 'router';
          if (id.includes('@tanstack')) return 'query';
          if (id.includes('socket.io') || id.includes('engine.io')) return 'realtime';
          if (id.includes('lucide-react')) return 'icons';
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
